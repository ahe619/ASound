import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const read = path => readFileSync(new URL("../app/" + path, import.meta.url), "utf8");
const script = name => read("js/" + name + ".js").replace(/^import .*;\r?\n/gm, "").replace(/^export /gm, "");
const locale = path => JSON.parse(read(path));
const ok = path => ({ ok: true, json: async () => locale(path) });
const noop = () => {};

function app(fetch = ok) {
  const requests = [];
  const root = {
    setAttribute: noop, removeAttribute: noop,
    replaceChildren(...kids) { this.kids = kids; }, append(...kids) { this.kids.push(...kids); },
  };
  const context = vm.createContext({
    AbortController, setTimeout, clearTimeout, console: { error: noop },
    fetch: async (path, options) => { requests.push(path); return fetch(path, options); },
    window: { addEventListener: noop }, state: { tab: "mode" },
    document: { body: root, documentElement: {}, querySelectorAll: () => [],
      head: { append: link => link.onload() }, createElement: () => ({}) },
    registerTab: noop, registerTabCleanup: noop, stopSpeaking: noop, handsFree: { stop: noop },
    $: () => root, h: (tag, props, ...kids) => ({ tag, props, kids }), icon: noop,
  });
  vm.runInContext(script("i18n"), context);
  vm.runInContext(script("modes"), context);
  return { context, requests, root };
}

test("Chinese boots with just one locale, and both languages show complete practice cards before opening a mode", async () => {
  const { context, requests } = app();
  context.initModes();
  for (const lang of ["zh", "en"]) {
    await context.setLanguage(lang);
    for (const id of ["phone", "retell", "ladder"]) {
      const strings = locale(`locales/feat/${id}.json`)[lang];
      for (const key of [id + ".title", id + ".pitch"]) assert.equal(context.t(key), strings[key]);
    }
    if (lang === "zh") assert.deepEqual(requests, ["locales/zh.json"]);
  }
  assert.deepEqual(requests, ["locales/zh.json", "locales/en.json"]);
});

test("a stalled Chinese response body is aborted and replaced with English without overwriting preferences", async () => {
  let abort;
  const { context, requests } = app((path, { signal }) => {
    if (path.endsWith("/en.json")) return ok(path);
    return { ok: true, json: () => new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason));
      abort();
    }) };
  });
  context.setTimeout = fn => { abort = fn; };
  await context.setLanguage("zh");
  assert.deepEqual(requests, ["locales/zh.json", "locales/en.json"]);
  assert.equal(context.t("chat.retry"), "Try again");
  assert.equal(context.document.documentElement.lang, "zh-CN");
});

test("partial translations retain English fallback, and a late response never replaces a newer choice", async () => {
  let release;
  const { context } = app(path => path.endsWith("/zh.json") ? new Promise(resolve => {
    release = () => resolve(ok(path));
  }) : ok(path));
  const late = context.setLanguage("zh");
  await context.setLanguage("fr");
  release();
  await late;
  assert.equal(context.document.documentElement.lang, "fr");
  assert.equal(context.t("chat.retry"), locale("locales/fr.json")["chat.retry"]);
  assert.equal(context.t("lookup.loadError"), locale("locales/en.json")["lookup.loadError"]);
});

test("all interface downloads failing leaves a visible reload action", async () => {
  const { context, root } = app(() => ({ ok: false }));
  let reloaded = false;
  Object.assign(context, {
    location: { search: "", reload: () => { reloaded = true; } }, navigator: { userAgent: "" },
    URLSearchParams, prefs: { uiLang: "zh" }, initLayout: noop,
  });
  await vm.runInContext(script("main"), context);
  const [alert, button] = root.kids[0].kids[0].kids;
  assert.equal(alert.props.role, "alert");
  assert.equal(button.kids[0], "重新加载");
  button.props.onclick();
  assert.equal(reloaded, true);
});

test("a failed mode download can be retried in place, and only its own dictionary is requested once successful", async () => {
  let attempts = 0, mounted = 0;
  const { context, root, requests } = app(path =>
    path.includes("/feat/") && ++attempts === 1 ? { ok: false } : ok(path));
  context.initModes();
  await context.setLanguage("zh");
  const mode = { id: "phone", load: async () => ({ mount: () => { mounted++; } }) };
  await context.renderMode(mode);
  assert.equal(mounted, 0);
  const retry = root.kids.at(-1);
  assert.equal(retry.kids[0], "重试");
  await retry.props.onclick();
  assert.equal(mounted, 1);
  assert.equal(context.t("phone.card.title"), "你的信息");
  await context.renderMode(mode);
  assert.equal(mounted, 2);
  assert.deepEqual(requests, ["locales/zh.json", "locales/feat/phone.json", "locales/feat/phone.json"]);
});
