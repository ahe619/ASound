// Extra practice modes (app/js/feat-*.js). Each exports meta {id, where: "talk" | "accent", icon} and
// mount(root, {onExit}) returns a cleanup function; its text keys are "<id>.*".
import { state } from "./state.js";
import { $, h, icon } from "./util.js";
import { t, addStrings, loadLocale } from "./i18n.js";
import { navigate, goBack, currentRoute, registerTab, registerTabCleanup } from "./nav.js";
import { stopSpeaking } from "./speech.js";
import { handsFree } from "./mic.js";

const MODES = [
  { id: "retell", where: "talk", icon: "wave", load: () => import("./feat-retell.js") },
  { id: "phone", where: "talk", icon: "mic", load: () => import("./feat-phone.js") },
  { id: "ladder", where: "accent", icon: "speaker", load: () => import("./feat-ladder.js") },
];

let version = 0;
let dispose = null;
const styles = new Map();
const practiceStrings = new Map();
let initialized = false;

// Only the cards need text at startup. Keep them in sync with the feature files
// (test_startup_resilience) without making any practice download block navigation.
export function initModes() {
  if (initialized) return;
  initialized = true;
  addStrings("zh", {
    "retell.title": "缩时复述",
    "retell.pitch": "同一段内容讲三遍，每遍时间更短，越讲越流利。",
    "phone.title": "电话实战",
    "phone.pitch": "留学生最怕的电话：拼名字、报号码、说日期，线路还不太清楚。",
    "ladder.title": "弱读阶梯",
    "ladder.pitch": "一次拆解一条规则，听懂美国人的快语速：wanna、gonna、lemme、whaddaya。",
  });
  addStrings("en", {
    "retell.title": "Shrinking Retell",
    "retell.pitch": "Say the same thing three times with less time each round, until it flows.",
    "phone.title": "Phone Line",
    "phone.pitch": "The calls you dread: spell your name, read out numbers and dates over a crackly line.",
    "ladder.title": "Reduction Ladder",
    "ladder.pitch": "Decode fast American speech one rule at a time: wanna, gonna, lemme, whaddaya.",
  });
  registerTabCleanup("mode", disposeMode);
  registerTab("mode", route => {
    const mode = MODES.find(m => m.id === route.mode);
    if (mode) renderMode(mode);
  });
  // Stop recording on exit without moving browser history during pagehide.
  window.addEventListener("pagehide", () => { if (state.tab === "mode") disposeMode(); });
  window.addEventListener("pageshow", event => {
    if (event.persisted && state.tab === "mode") {
      const mode = MODES.find(m => m.id === currentRoute().mode);
      if (mode) renderMode(mode);
    }
  });
}

function loadPracticeStrings(id) {
  if (!practiceStrings.has(id)) {
    practiceStrings.set(id, loadLocale(`feat/${id}`).then(strings => {
      if (!strings.en || !strings.zh) throw new Error(`missing practice strings: ${id}`);
      for (const [lang, dict] of Object.entries(strings)) addStrings(lang, dict);
    }).catch(error => {
      practiceStrings.delete(id);
      throw error;
    }));
  }
  return practiceStrings.get(id);
}

function loadStyle(id) {
  if (!styles.has(id)) {
    styles.set(id, new Promise((resolve, reject) => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = `css/feat/${id}.css`;
      link.onload = resolve;
      link.onerror = () => {
        link.remove();
        styles.delete(id);
        reject(new Error(`missing practice styles: ${id}`));
      };
      document.head.append(link);
    }));
  }
  return styles.get(id);
}

// Cards for the modes that belong on a tab ("talk" or "accent").
export function modeCards(where) {
  const list = MODES.filter((m) => m.where === where);
  if (!list.length) return null;
  return h("section", { class: "stack-sm" },
    h("h2", { class: "sec" }, t("modes.title")),
    h("div", { class: "mode-grid" }, list.map((m) => h("button", { type: "button", class: "mode-card", onclick: () => openMode(m) },
      h("span", { class: "mode-icon" }, icon(m.icon)),
      h("span", { class: "mode-text" }, h("strong", null, t(`${m.id}.title`)), h("span", { class: "hint-line" }, t(`${m.id}.pitch`)))))));
}

function openMode(m) {
  navigate({ tab: "mode", mode: m.id, from: m.where });
}

async function renderMode(m) {
  disposeMode();
  handsFree.stop();
  const mine = version;
  const root = $("#mode");
  root.replaceChildren(h("button", { type: "button", class: "btn quiet back", onclick: closeMode }, icon("back"), t("models.back")),
    h("h1", { class: "title" }, t(`${m.id}.title`)));
  root.setAttribute("aria-busy", "true");
  $("#view-mode").scrollTop = 0;
  try {
    const [mod] = await Promise.all([m.load(), loadStyle(m.id), loadPracticeStrings(m.id)]);
    if (mine !== version || state.tab !== "mode") return;
    dispose = mod.mount(root, { onExit: closeMode });
  } catch (e) {
    if (mine !== version || state.tab !== "mode") return;
    console.error(e);
    root.append(h("p", { class: "banner", role: "alert" }, t("modes.failed")),
      h("button", { type: "button", class: "btn", onclick: () => renderMode(m) }, t("chat.retry")));
  } finally {
    if (mine === version) root.removeAttribute("aria-busy");
  }
}

function disposeMode() {
  version++;
  const cleanup = dispose;
  dispose = null;
  if (typeof cleanup === "function") cleanup();
  stopSpeaking();
  if (window.ASoundMic && window.ASoundMic.cancel) window.ASoundMic.cancel();
  const root = $("#mode");
  if (root) { root.replaceChildren(); root.removeAttribute("aria-busy"); }
}

function closeMode() {
  goBack({ tab: currentRoute().from === "accent" ? "accent" : "talk" });
}
