import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { createHash, webcrypto } from "node:crypto";

const source = await readFile(new URL("../app/sw.js", import.meta.url), "utf8");
const SCOPE = "https://example.test/ASound/";
const prefix = `asound-shell-v2:${encodeURIComponent(SCOPE)}:`;
const hash = (text) => createHash("sha256").update(text).digest("hex");
const assets = (files) => Object.entries(files).map(([url, text]) => ({ url, sha256: hash(text) }));

class CacheStorage {
  data = new Map();
  deleted = [];
  async open(name) {
    if (!this.data.has(name)) this.data.set(name, new Map());
    const rows = this.data.get(name);
    return {
      keys: async () => [...rows.keys()].map(url => new Request(url)),
      match: async (key) => rows.get(String(key.url || key))?.clone(),
      put: async (key, response) => { rows.set(String(key.url || key), response.clone()); },
    };
  }
  async keys() { return [...this.data.keys()]; }
  async delete(name) { this.deleted.push(name); return this.data.delete(name); }
}

function worker(version, files, storage = new CacheStorage(), manifest = assets(files)) {
  const events = new Map();
  const env = {
    storage, files: { ...files }, fetched: [], skipped: 0, claimed: 0,
    windows: [{ id: "one", url: SCOPE }], registration: { scope: SCOPE },
  };
  const context = {
    URL, Request, Response, AbortController, AbortSignal, DOMException, MessageChannel, Date: class extends Date { static now() { return env.now ?? Date.now(); } },
    Uint8Array, crypto: webcrypto, caches: storage,
    setTimeout: (fn, ms) => setTimeout(fn, env.timeoutFor?.(ms) ?? ms), clearTimeout,
    fetch: async (request) => {
      const relative = String(request.url || request).slice(SCOPE.length);
      env.fetched.push(relative);
      if (env.interceptFetch) return env.interceptFetch(request);
      if (!(relative in env.files)) return new Response("missing", { status: 404 });
      return new Response(env.files[relative]);
    },
    self: {
      registration: env.registration,
      addEventListener: (name, fn) => events.set(name, fn),
      skipWaiting: async () => { env.skipped++; },
      clients: { claim: async () => { env.claimed++; }, matchAll: async () => env.windows },
    },
  };
  const script = source
    .replace(/const RELEASE = .*; \/\/ @asound-release/, `const RELEASE = ${JSON.stringify(version)};`)
    .replace(/const ASSETS = .*; \/\/ @asound-assets/, `const ASSETS = ${JSON.stringify(manifest)};`);
  vm.runInNewContext(script, context);
  env.dispatch = async (name, data = {}) => {
    let work;
    events.get(name)({ ...data, waitUntil: (promise) => { work = promise; }, respondWith: (promise) => { work = promise; } });
    return work;
  };
  env.message = async (type, from = env.windows[0]) => {
    let reply;
    await env.dispatch("message", { data: { type }, source: from, ports: [{ postMessage: (data) => { reply = data; } }] });
    return reply;
  };
  env.get = (path) => env.dispatch("fetch", { request: new Request(new URL(path, SCOPE)) });
  return env;
}

// Safari before 15.4 and Chromium before 100 have neither AbortSignal.throwIfAborted nor AbortSignal.reason.
async function withoutModernAbortSignal(run) {
  const proto = AbortSignal.prototype;
  const saved = ["throwIfAborted", "reason"].map((name) => [name, Object.getOwnPropertyDescriptor(proto, name)]);
  delete proto.throwIfAborted;
  Object.defineProperty(proto, "reason", { configurable: true, get: () => undefined });
  try { return await run(); } finally { for (const [name, descriptor] of saved) Object.defineProperty(proto, name, descriptor); }
}

test("a release installs atomically and pins offline resources without auto-activation", async () => {
  const w = worker("one", { "index.html": "page one", "js/main.js": "script one" });
  await w.dispatch("install");
  assert.equal(w.skipped, 0);
  assert.equal((await w.message("ASOUND_VERSION")).version, "one");
  w.files = { "index.html": "page two", "js/main.js": "script two" };
  w.fetched = [];
  assert.equal(await (await w.get("?web")).text(), "page one");
  assert.equal(await (await w.get("js/main.js?refresh=1")).text(), "script one");
  assert.deepEqual(w.fetched, []);
  assert.equal(await w.get("models/large.bin"), undefined);
  assert.equal(await w.get("api/health"), undefined);
});

test("lessons work offline and media probes never replace a full cached recording with a fragment", async () => {
  const first = "beginner-audio/greetings-1.mp3", other = "beginner-audio/thanks-1.mp3";
  const files = { "index.html": "full site", "learn.html": "lessons", [first]: "hello", [other]: "thank you" };
  const manifest = assets(files).map(asset => asset.url === other ? { ...asset, lazy: true } : asset);
  const w = worker("beginner", files, new CacheStorage(), manifest);
  const range = (path, value) => w.dispatch("fetch", {
    request: new Request(new URL(path, SCOPE), { headers: { Range: value } }),
  });
  await w.dispatch("install");
  assert.equal(w.fetched.includes(other), false);
  w.interceptFetch = request => {
    assert.equal(request.headers.has("Range"), false);
    return new Response(files[other]);
  };
  const probe = await range(other, "bytes=0-1");
  assert.equal(probe.status, 206);
  assert.equal(probe.headers.get("Content-Range"), "bytes 0-1/9");
  assert.equal(probe.headers.get("Content-Length"), "2");
  assert.equal(probe.headers.get("Content-Type"), "audio/mpeg");
  assert.equal(await probe.text(), "th");
  w.interceptFetch = () => { throw Error("offline"); };
  w.fetched.length = 0;
  assert.equal(await (await w.get("learn.html?from=home")).text(), "lessons");
  assert.equal(await (await range(first, "bytes=1-")).text(), "ello");
  assert.equal(await (await range(other, "bytes=-3")).text(), "you");
  assert.equal(await (await range(other, "bytes=6-99")).text(), "you");
  const beyond = await range(other, "bytes=20-");
  assert.equal(beyond.status, 416);
  assert.equal(beyond.headers.get("Content-Range"), "bytes */9");
  assert.equal((await range(first, "bytes=2-1")).status, 416);
  assert.equal(await (await w.get(first)).text(), files[first]);
  assert.equal(await (await w.get(other)).text(), files[other]);
  assert.deepEqual(w.fetched, []);
});

test("storage full: a verified lesson can play without claiming it was saved offline", async () => {
  const clip = "beginner-audio/thanks-1.mp3", runtime = "vendor/runtime.wasm";
  const files = { "index.html": "full site", [clip]: "thank you", [runtime]: "runtime" };
  const manifest = assets(files).map(asset => asset.url === "index.html" ? asset : { ...asset, lazy: true });
  const w = worker("full", files, new CacheStorage(), manifest);
  await w.dispatch("install");
  const cache = await w.storage.open(prefix + "full");
  cache.put = async () => { throw new DOMException("storage full", "QuotaExceededError"); };
  w.storage.open = async () => cache;
  assert.equal(await (await w.get(clip)).text(), "thank you");
  assert.equal(await cache.match(SCOPE + clip), undefined);
  const part = await w.dispatch("fetch", {
    request: new Request(new URL(clip, SCOPE), { headers: { Range: "bytes=1-3" } }),
  });
  assert.equal(part.status, 206);
  assert.equal(await part.text(), "han");
  assert.equal((await w.get(runtime)).status, 503);
  w.files[clip] = "tampered";
  assert.equal((await w.get(clip)).status, 503);
  delete w.files[clip];
  assert.equal((await w.get(clip)).status, 503);
});

test("a slow first install fetches several shell files together and never publishes an incomplete snapshot", async () => {
  const files = { "index.html": "page", "learn.html": "course", "styles.css": "css", "main.js": "js", "late.js": "more" };
  const w = worker("slow", files);
  let pending = 0, peak = 0;
  w.interceptFetch = async request => {
    pending++;
    peak = Math.max(peak, pending);
    const path = request.url.slice(SCOPE.length);
    await new Promise(resolve => setTimeout(resolve, path === "learn.html" ? 1 : 20));
    pending--;
    return new Response(path === "learn.html" ? "invalid" : files[path]);
  };
  await assert.rejects(w.dispatch("install"), /could not be verified/);
  assert.ok(peak > 1 && peak <= 4);
  assert.equal(pending, 0);
  assert.equal(w.storage.data.has(prefix + "slow"), false);
});

const voiceRuntime = "kokoro/ort-cpu/ort-wasm-simd-threaded.wasm";
function mirrored(files, mirrors = ["https://cdn.test/voice"]) {
  return assets(files).map(asset => asset.url === "index.html" ? asset : { ...asset, lazy: true,
    size: Buffer.byteLength(files[asset.url]),
    mirrors: mirrors.map(base => `${base}/assets/${asset.sha256}/${asset.url}`) });
}

test("verified mirrors keep same-origin cache keys and strip remote response URLs", async () => {
  const files = { "index.html": "page", [voiceRuntime]: "runtime" };
  const manifest = mirrored(files), w = worker("one", files, new CacheStorage(), manifest);
  await w.dispatch("install");
  const seen = [];
  w.interceptFetch = request => {
    seen.push({ url: request.url, mode: request.mode, credentials: request.credentials });
    const response = new Response("runtime", { headers: { "Content-Type": "application/wasm", "X-Remote": "not copied" } });
    Object.defineProperty(response, "url", { value: request.url });
    return response;
  };
  const response = await w.get(voiceRuntime);
  assert.equal(await response.text(), "runtime");
  assert.equal(response.url, "", "the mirrored URL must not become a module's base URL");
  assert.equal(response.headers.get("X-Remote"), null);
  assert.deepEqual(seen, [{ url: manifest[1].mirrors[0], mode: "cors", credentials: "omit" }]);
  w.interceptFetch = () => { throw new Error("offline"); };
  assert.equal(await (await w.get(voiceRuntime)).text(), "runtime");
  assert.ok(w.storage.data.get(prefix + "one").has(SCOPE + voiceRuntime));
  assert.equal(w.storage.data.get(prefix + "one").has(manifest[1].mirrors[0]), false);
});

test("bad MIME, opaque responses and hash mismatches fall back through mirrors to the original URL", async () => {
  const files = { "index.html": "page", "kokoro/neural-tts.js": "export const ok = true;" };
  const manifest = mirrored(files, ["https://one.test", "https://two.test", "https://three.test"]);
  const w = worker("one", files, new CacheStorage(), manifest);
  await w.dispatch("install"); const seen = [];
  w.interceptFetch = request => {
    seen.push(request.url);
    const response = new Response(seen.length === 3 ? "x".repeat(files["kokoro/neural-tts.js"].length) : files["kokoro/neural-tts.js"], {
      headers: { "Content-Type": seen.length === 1 ? "text/html" : "application/javascript" } });
    if (seen.length === 2) Object.defineProperty(response, "type", { value: "opaque" });
    return response;
  };
  const response = await w.get("kokoro/neural-tts.js");
  assert.equal(await response.text(), files["kokoro/neural-tts.js"]);
  assert.equal(response.headers.get("Content-Type"), "text/javascript");
  assert.deepEqual(seen, [...manifest[1].mirrors, SCOPE + "kokoro/neural-tts.js"]);
});

test("mirror connection and body stalls abort that source and allow the next source", async () => {
  for (const kind of ["connection", "body", "total"]) {
    const files = { "index.html": "page", [voiceRuntime]: "runtime" };
    const manifest = mirrored(files, ["https://stalled.test", "https://good.test"]);
    const w = worker(kind, files, new CacheStorage(), manifest);
    await w.dispatch("install");
    w.timeoutFor = ms => ms === (kind === "connection" ? 10000 : kind === "total" ? 180000 : 20000) ? 15 : 1000;
    let stalledSignal; const seen = [];
    w.interceptFetch = request => {
      seen.push(request.url);
      if (seen.length > 1) return new Response("runtime", { headers: { "Content-Type": "application/wasm" } });
      stalledSignal = request.signal;
      if (kind === "connection") return new Promise((_resolve, reject) => request.signal.addEventListener("abort", () => reject(request.signal.reason), { once: true }));
      return new Response(new ReadableStream({ start(controller) {
        controller.enqueue(new Uint8Array([1]));
        request.signal.addEventListener("abort", () => controller.error(request.signal.reason), { once: true });
      } }), { headers: { "Content-Type": "application/wasm" } });
    };
    assert.equal(await (await w.get(voiceRuntime)).text(), "runtime", kind);
    assert.equal(stalledSignal.aborted, true, kind);
    assert.deepEqual(seen, manifest[1].mirrors, kind);
  }
});

test("oversized bodies are cancelled immediately and truncated bodies cannot enter the cache", async () => {
  const files = { "index.html": "page", [voiceRuntime]: "runtime" };
  const manifest = mirrored(files, ["https://oversized.test", "https://truncated.test"]);
  const w = worker("one", files, new CacheStorage(), manifest); await w.dispatch("install");
  let cancelled = false, signal; const seen = [];
  w.interceptFetch = request => {
    seen.push(request.url);
    if (seen.length === 1) {
      signal = request.signal;
      return new Response(new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(8)); },
        cancel() { cancelled = true; } }), { headers: { "Content-Type": "application/wasm" } });
    }
    return new Response(seen.length === 2 ? "short" : "runtime", { headers: { "Content-Type": "application/wasm" } });
  };
  assert.equal(await (await w.get(voiceRuntime)).text(), "runtime");
  assert.equal(cancelled, true); assert.equal(signal.aborted, true);
  assert.deepEqual(seen, [...manifest[1].mirrors, SCOPE + voiceRuntime]);
});

test("the final site is allowed to make steady progress beyond the mirror total deadline", async () => {
  const files = { "index.html": "page", [voiceRuntime]: "runtime" };
  const w = worker("one", files, new CacheStorage(), mirrored(files)); await w.dispatch("install");
  w.timeoutFor = ms => ms === 180000 ? 5 : 100;
  w.interceptFetch = request => {
    if (!request.url.startsWith(SCOPE)) return new Response("bad", { headers: { "Content-Type": "text/plain" } });
    return new Response(new ReadableStream({ start(controller) {
      controller.enqueue(new TextEncoder().encode("run"));
      setTimeout(() => { controller.enqueue(new TextEncoder().encode("time")); controller.close(); }, 25);
    } }), { headers: { "Content-Type": "application/wasm" } });
  };
  assert.equal(await (await w.get(voiceRuntime)).text(), "runtime");
});

test("cancelling a mirrored runtime stops the body and every fallback, preserving client isolation and retry", async () => {
  const files = { "index.html": "page", [voiceRuntime]: "runtime" };
  const w = worker("one", files, new CacheStorage(), mirrored(files, ["https://one.test", "https://two.test"]));
  await w.dispatch("install"); let networkSignal; const seen = [];
  w.interceptFetch = request => {
    seen.push(request.url); networkSignal = request.signal;
    return new Response(new ReadableStream({ start(controller) {
      controller.enqueue(new Uint8Array([1]));
      request.signal.addEventListener("abort", () => controller.error(request.signal.reason), { once: true });
    } }), { headers: { "Content-Type": "application/wasm" } });
  };
  const id = "mirror-runtime-cancel-0001";
  const get = requestId => w.dispatch("fetch", { clientId: "one", request: new Request(SCOPE + voiceRuntime, { headers: { "X-ASound-Runtime-Request": requestId } }) });
  const cancel = (requestId, clientId = "one") => w.dispatch("message", { data: { type: "ASOUND_CANCEL_RUNTIME", requestId }, source: { id: clientId, url: SCOPE }, ports: [] });
  const pending = get(id);
  while (!networkSignal) await new Promise(resolve => setImmediate(resolve));
  await cancel(id, "two"); assert.equal(networkSignal.aborted, false);
  await cancel(id); assert.equal((await pending).status, 503);
  assert.equal(networkSignal.aborted, true); assert.equal(seen.length, 1);
  assert.equal(await (await w.storage.open(prefix + "one")).match(SCOPE + voiceRuntime), undefined);
  const early = "mirror-runtime-early-0002";
  await cancel(early); assert.equal((await get(early)).status, 503); assert.equal(seen.length, 1);
  w.interceptFetch = request => { seen.push(request.url); return new Response("runtime", { headers: { "Content-Type": "application/wasm" } }); };
  assert.equal(await (await get("mirror-runtime-retry-0003")).text(), "runtime");
  assert.equal(seen.length, 2);
});

test("a changed previously-used voice asset can be installed from its verified mirror", async () => {
  const oldFiles = { "index.html": "page", "audio/voices/af_heart.wav": "old audio" };
  const old = worker("old", oldFiles); await old.dispatch("install");
  const files = { ...oldFiles, "audio/voices/af_heart.wav": "new audio" };
  const next = worker("new", files, old.storage, mirrored(files));
  next.interceptFetch = request => {
    assert.ok(request.url.startsWith("https://cdn.test/"));
    return new Response("new audio", { headers: { "Content-Type": "audio/wav" } });
  };
  await next.dispatch("install");
  next.interceptFetch = () => { throw new Error("offline"); };
  assert.equal(await (await next.get("audio/voices/af_heart.wav")).text(), "new audio");
});

test("mirrors cannot be attached to arbitrary scripts or escape the pinned HTTPS hash path", async () => {
  const files = { "index.html": "page", [voiceRuntime]: "runtime" };
  const good = mirrored(files);
  for (const change of [
    asset => ({ ...asset, url: "js/main.js" }),
    asset => ({ ...asset, lazy: false }),
    asset => ({ ...asset, size: undefined }),
    asset => ({ ...asset, size: -1 }),
    asset => ({ ...asset, mirrors: [asset.mirrors[0].replace("https:", "http:")] }),
    asset => ({ ...asset, mirrors: [asset.mirrors[0] + "?replace=true"] }),
    asset => ({ ...asset, mirrors: [asset.mirrors[0].replace(asset.sha256, "0".repeat(64))] }),
    asset => ({ ...asset, mirrors: Array.from({ length: 4 }, (_, i) => asset.mirrors[0].replace("cdn.test", `cdn${i}.test`)) }),
  ]) await assert.rejects(worker("bad", files, new CacheStorage(), [good[0], change(good[1])]).dispatch("install"), /Invalid release manifest/);
});

test("a bad download cannot destroy the working release or model cache", async () => {
  const old = worker("one", { "index.html": "old", "js/main.js": "old script" });
  await old.dispatch("install");
  await (await old.storage.open("asound-models-v1")).put("model", new Response("AI weights"));
  const next = worker("two", { "index.html": "new", "js/main.js": "new script" }, old.storage);
  next.files["js/main.js"] = "CDN is still serving the old script";
  await assert.rejects(next.dispatch("install"), /could not be verified/);
  assert.equal(old.storage.data.has(prefix + "two"), false);
  assert.equal(await (await old.get("index.html")).text(), "old");
  assert.equal(await (await (await old.storage.open("asound-models-v1")).match("model")).text(), "AI weights");
  assert.equal(next.skipped, 0);
});

test("unchanged assets are reused from verified snapshots", async () => {
  const old = worker("one", { "index.html": "old", "runtime.wasm": "large unchanging runtime" });
  await old.dispatch("install");
  const next = worker("two", { "index.html": "new", "runtime.wasm": "large unchanging runtime" }, old.storage);
  await next.dispatch("install");
  assert.deepEqual(next.fetched, ["index.html"]);
  assert.equal(await (await next.get("runtime.wasm")).text(), "large unchanging runtime");
  assert.equal(next.skipped, 0);
});

test("on-demand assets are fetched on first use, verified, and kept for the next release", async () => {
  const files = { "index.html": "page", "vendor/runtime.wasm": "big runtime" };
  const manifest = assets(files).map((a) => (a.url.startsWith("vendor/") ? { ...a, lazy: true } : a));
  const old = worker("one", files, new CacheStorage(), manifest);
  await old.dispatch("install");
  assert.deepEqual(old.fetched, ["index.html"]);
  old.files["vendor/runtime.wasm"] = "tampered runtime";
  assert.equal((await old.get("vendor/runtime.wasm")).status, 503);
  old.files["vendor/runtime.wasm"] = "big runtime";
  assert.equal(await (await old.get("vendor/runtime.wasm")).text(), "big runtime");
  const next = worker("two", { ...files, "index.html": "page two" }, old.storage,
    assets({ ...files, "index.html": "page two" }).map((a) => (a.url.startsWith("vendor/") ? { ...a, lazy: true } : a)));
  await next.dispatch("install");
  assert.deepEqual(next.fetched, ["index.html"]);
  next.fetched = [];
  assert.equal(await (await next.get("vendor/runtime.wasm")).text(), "big runtime");
  assert.deepEqual(next.fetched, []);
});

test("an on-demand asset cached by the old release after the update was installed still works offline", async () => {
  const files = { "index.html": "page", "vendor/runtime.wasm": "big runtime" };
  const lazy = (f) => assets(f).map((a) => (a.url.startsWith("vendor/") ? { ...a, lazy: true } : a));
  const old = worker("one", files, new CacheStorage(), lazy(files));
  await old.dispatch("install");
  const next = worker("two", { ...files, "index.html": "page two" }, old.storage, lazy({ ...files, "index.html": "page two" }));
  await next.dispatch("install");
  assert.equal(await (await old.get("vendor/runtime.wasm")).text(), "big runtime"); // first use, still on the old release
  next.files = {}; // offline
  next.fetched = [];
  assert.equal(await (await next.get("vendor/runtime.wasm")).text(), "big runtime");
  assert.deepEqual(next.fetched, []);
});

test("an on-demand asset this device used is fetched at install when the update changes it", async () => {
  const lazy = (f) => assets(f).map((a) => (a.url.startsWith("vendor/") ? { ...a, lazy: true } : a));
  const files = { "index.html": "page", "vendor/runtime.js": "runtime one", "vendor/unused.wasm": "unused one" };
  const old = worker("one", files, new CacheStorage(), lazy(files));
  await old.dispatch("install");
  await old.dispatch("activate");
  assert.equal(await (await old.get("vendor/runtime.js")).text(), "runtime one"); // used online
  const changed = { "index.html": "page two", "vendor/runtime.js": "runtime two", "vendor/unused.wasm": "unused two" };
  const next = worker("two", changed, old.storage, lazy(changed));
  await next.dispatch("install");
  assert.deepEqual(next.fetched, ["index.html", "vendor/runtime.js"], "a file never used stays on demand");
  await next.dispatch("activate");
  next.files = {}; // the first launch of the update is offline
  next.fetched = [];
  assert.equal(await (await next.get("vendor/runtime.js")).text(), "runtime two");
  assert.deepEqual(next.fetched, []);
});

test("a release that cached every file keeps a changed runtime offline after the update makes it on demand", async () => {
  const files = { "index.html": "page", "kokoro/neural-tts.js": "tts one" };
  const old = worker("one", files);
  await old.dispatch("install");
  await old.dispatch("activate");
  const changed = { "index.html": "page two", "kokoro/neural-tts.js": "tts two" };
  const next = worker("two", changed, old.storage, assets(changed).map((a) => (a.url.startsWith("kokoro/") ? { ...a, lazy: true } : a)));
  await next.dispatch("install");
  await next.dispatch("activate");
  next.files = {};
  assert.equal(await (await next.get("kokoro/neural-tts.js")).text(), "tts two");
});

test("activation keeps an on-demand asset that only a deleted release had cached", async () => {
  const files = { "index.html": "page", "vendor/runtime.wasm": "big runtime" };
  const lazy = (f) => assets(f).map((a) => (a.url.startsWith("vendor/") ? { ...a, lazy: true } : a));
  const tick = () => new Promise((resolve) => setTimeout(resolve, 5)); // distinct install times
  const one = worker("one", files, new CacheStorage(), lazy(files));
  await one.dispatch("install");
  await one.dispatch("activate");
  await tick();
  const two = worker("two", { ...files, "index.html": "page two" }, one.storage, lazy({ ...files, "index.html": "page two" }));
  await two.dispatch("install"); // waits, and is then replaced by three before it ever runs
  await tick();
  const three = worker("three", { ...files, "index.html": "page three" }, one.storage, lazy({ ...files, "index.html": "page three" }));
  await three.dispatch("install");
  assert.equal(await (await one.get("vendor/runtime.wasm")).text(), "big runtime"); // first use, still on release one
  await three.dispatch("activate");
  assert.deepEqual(one.storage.deleted, [prefix + "one"]);
  three.files = {};
  three.fetched = [];
  assert.equal(await (await three.get("vendor/runtime.wasm")).text(), "big runtime");
  assert.deepEqual(three.fetched, []);
});

test("an explicit runtime cancellation aborts its owned network request without publishing an incomplete entry", async () => {
  const files = { "index.html": "page", "vendor/runtime.wasm": "runtime" };
  const w = worker("one", files, new CacheStorage(), assets(files).map(a => a.url.startsWith("vendor/") ? { ...a, lazy: true } : a));
  await w.dispatch("install");
  let networkSignal;
  w.interceptFetch = request => {
    networkSignal = request.signal;
    return new Promise((_resolve, reject) => request.signal.addEventListener("abort", () => reject(request.signal.reason), { once: true }));
  };
  const id = "runtime-request-0001";
  const pending = w.dispatch("fetch", { clientId: "one", request: new Request(new URL("vendor/runtime.wasm", SCOPE), { headers: { "X-ASound-Runtime-Request": id } }) });
  while (!networkSignal) await new Promise(resolve => setImmediate(resolve));
  await w.dispatch("message", { data: { type: "ASOUND_CANCEL_RUNTIME", requestId: id }, source: { id: "two", url: SCOPE }, ports: [] });
  assert.equal(networkSignal.aborted, false, "a different client cannot cancel the request with the same ID");
  await w.dispatch("message", { data: { type: "ASOUND_CANCEL_RUNTIME", requestId: id }, source: w.windows[0], ports: [] });
  assert.equal(networkSignal.aborted, true);
  assert.equal((await pending).status, 503);
  assert.equal(await (await w.storage.open(prefix + "one")).match(SCOPE + "vendor/runtime.wasm"), undefined);
});

test("early runtime cancellations are client-scoped, bounded, and expire before a later retry", async () => {
  const files = { "index.html": "page", "vendor/runtime.wasm": "runtime" };
  const w = worker("one", files, new CacheStorage(), assets(files).map(a => a.url.startsWith("vendor/") ? { ...a, lazy: true } : a));
  await w.dispatch("install"); w.fetched.length = 0;
  const cancel = (id, source = w.windows[0]) => w.dispatch("message", { data: { type: "ASOUND_CANCEL_RUNTIME", requestId: id }, source, ports: [] });
  const get = (id, clientId = "one") => w.dispatch("fetch", { clientId, request: new Request(new URL("vendor/runtime.wasm", SCOPE), { headers: { "X-ASound-Runtime-Request": id } }) });
  const id = "early-runtime-request";
  await cancel(id);
  assert.equal((await get(id)).status, 503);
  assert.deepEqual(w.fetched, [], "cancel-before-fetch must never start a network request");
  assert.equal(await (await get(id, "two")).text(), "runtime", "another client with the same ID is unaffected");
  w.storage.data.get(prefix + "one").delete(SCOPE + "vendor/runtime.wasm");
  w.now = Date.now() + 61000;
  assert.equal(await (await get(id)).text(), "runtime", "expired records must not block later requests");
  w.storage.data.get(prefix + "one").delete(SCOPE + "vendor/runtime.wasm");
  const first = "bounded-runtime-000";
  await cancel(first);
  for (let i = 1; i <= 128; i++) await cancel(`bounded-runtime-${String(i).padStart(3, "0")}`);
  assert.equal(await (await get(first)).text(), "runtime", "oldest tombstone is evicted at the capacity bound");
});

test("older engines without AbortSignal.throwIfAborted still get every file, on-demand runtimes and cancellation", () => withoutModernAbortSignal(async () => {
  const files = { "index.html": "page", "js/main.js": "script", "repair.html": "repair", "vendor/runtime.wasm": "runtime" };
  const w = worker("one", files, new CacheStorage(), assets(files).map(a => a.url.startsWith("vendor/") ? { ...a, lazy: true } : a));
  await w.dispatch("install");
  for (const [path, text] of [["", "page"], ["index.html", "page"], ["js/main.js", "script"], ["repair.html", "repair"], ["vendor/runtime.wasm", "runtime"]]) {
    const response = await w.get(path);
    assert.equal(response.status, 200, `${path || "scope root"} must not become the offline 503`);
    assert.equal(await response.text(), text);
  }
  w.storage.data.get(prefix + "one").delete(SCOPE + "vendor/runtime.wasm"); w.fetched.length = 0;
  const id = "legacy-runtime-request-0001";
  await w.dispatch("message", { data: { type: "ASOUND_CANCEL_RUNTIME", requestId: id }, source: w.windows[0], ports: [] });
  const cancelled = await w.dispatch("fetch", { clientId: "one", request: new Request(new URL("vendor/runtime.wasm", SCOPE), { headers: { "X-ASound-Runtime-Request": id } }) });
  assert.equal(cancelled.status, 503);
  assert.deepEqual(w.fetched, [], "a cancelled runtime request never reaches the network");
}));

test("older engines verify mirrored runtimes and recover them from the previous release", () => withoutModernAbortSignal(async () => {
  const files = { "index.html": "page", [voiceRuntime]: "runtime" };
  const manifest = mirrored(files, ["https://one.test", "https://two.test"]), storage = new CacheStorage();
  const one = worker("one", files, storage, manifest), two = worker("two", files, storage, manifest);
  await one.dispatch("install"); await two.dispatch("install");
  const seen = [];
  one.interceptFetch = request => { seen.push(request.url); return request.url.startsWith("https://one.test")
    ? new Response("bad", { status: 500 }) : new Response("runtime", { headers: { "Content-Type": "application/wasm" } }); };
  const response = await one.get(voiceRuntime);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "runtime");
  assert.deepEqual(seen, manifest[1].mirrors, "a failing mirror falls through to the next one");
  two.interceptFetch = () => { throw new Error("offline"); };
  const recovered = await two.get(voiceRuntime);
  assert.equal(recovered.status, 200, "the previous release's verified copy is used");
  assert.equal(await recovered.text(), "runtime");
}));

test("no AbortSignal.throwIfAborted call is left in the worker", () => {
  assert.doesNotMatch(source, /\.throwIfAborted\s*\(/);
});

const activeWorker = (version) => ({ postMessage(message, ports) {
  assert.equal(message.type, "ASOUND_VERSION");
  ports[0].postMessage({ version }); ports[0].close();
} });

test("without throwIfAborted, a fixed release replaces an active 0.3.2-0.3.6 release at once; others still wait", () => withoutModernAbortSignal(async () => {
  const install = async (previous, { active = true } = {}) => {
    const storage = new CacheStorage();
    if (previous) await (await storage.open(prefix + previous.version)).put(SCOPE + "__asound_release__", Response.json({ installed: 1, ...previous }));
    const w = worker("0.3.7-fixed", { "index.html": "page" }, storage);
    if (active) w.registration.active = activeWorker(previous?.version || "");
    await w.dispatch("install");
    return w.skipped;
  };
  assert.equal(await install({ version: "0.3.5-862cb8bf6c4f" }), 1, "a device stuck on the live release recovers on its next visit");
  assert.equal(await install({ version: "0.3.2-0123456789ab" }), 1);
  assert.equal(await install({ version: "0.3.6-0123456789ab" }), 1);
  assert.equal(await install({ version: "0.3.6-0123456789ab", abortSafe: true }), 0, "a fixed release keeps the explicit update flow");
  assert.equal(await install({ version: "0.3.1-0123456789ab" }), 0, "a working older release keeps the explicit update flow");
  assert.equal(await install({ version: "0.3.5-862cb8bf6c4f" }, { active: false }), 0, "nothing to replace on a first install");
  assert.equal(await install(null), 0);
}));

test("a bad waiting release never forces a working active release to hand over its open tabs", () => withoutModernAbortSignal(async () => {
  const storage = new CacheStorage(), marker = SCOPE + "__asound_release__";
  await (await storage.open(prefix + "0.3.1-working")).put(marker, Response.json({ version: "0.3.1-working", installed: 1 }));
  await (await storage.open(prefix + "0.3.5-waiting")).put(marker, Response.json({ version: "0.3.5-waiting", installed: 2 }));
  const w = worker("0.3.7-fixed", { "index.html": "fixed" }, storage);
  w.registration.active = activeWorker("0.3.1-working");
  w.windows.push({ id: "two", url: SCOPE + "#accent" });
  await w.dispatch("install");
  assert.equal(w.skipped, 0, "the latest cache belongs to a waiting worker, not the working active worker");
  assert.equal((await w.message("ASOUND_APPLY_UPDATE")).reason, "tabs");
  assert.equal(w.skipped, 0, "the explicit multi-tab protection must remain effective");
  w.windows.pop();
  assert.equal((await w.message("ASOUND_APPLY_UPDATE")).ok, true);
  assert.equal(w.skipped, 1, "the normal single-window update still applies");
}));

test("recovery follows the active marker even when a newer safe waiting snapshot exists", () => withoutModernAbortSignal(async () => {
  const storage = new CacheStorage(), marker = SCOPE + "__asound_release__";
  await (await storage.open(prefix + "0.3.5-broken")).put(marker, Response.json({ version: "0.3.5-broken", installed: 1 }));
  await (await storage.open(prefix + "0.3.6-waiting")).put(marker, Response.json({ version: "0.3.6-waiting", installed: 2, abortSafe: true }));
  const w = worker("0.3.7-fixed", { "index.html": "fixed" }, storage);
  w.registration.active = activeWorker("0.3.5-broken");
  w.windows.push({ id: "two", url: SCOPE });
  await w.dispatch("install");
  assert.equal(w.skipped, 1, "an actual broken active release can be recovered for both blocked tabs");
}));

test("uncertain active identity, timeout, or an active-worker change never triggers forced activation", () => withoutModernAbortSignal(async () => {
  for (const kind of ["timeout", "send-error", "invalid-reply", "missing-marker", "wrong-cache-name", "active-changed"]) {
    const storage = new CacheStorage(), marker = SCOPE + "__asound_release__";
    if (kind !== "missing-marker") await (await storage.open(prefix + (kind === "wrong-cache-name" ? "other-version" : "0.3.5-old")))
      .put(marker, Response.json({ version: "0.3.5-old", installed: 1 }));
    const w = worker("0.3.7-fixed", { "index.html": "fixed" }, storage);
    w.timeoutFor = ms => ms === 3000 ? 10 : ms;
    w.registration.active = { postMessage(_message, ports) {
      if (kind === "send-error") throw new Error("active worker is unavailable");
      if (kind === "timeout") { ports[0].close(); return; }
      if (kind === "active-changed") w.registration.active = activeWorker("0.3.6-working");
      ports[0].postMessage({ version: kind === "invalid-reply" ? {} : "0.3.5-old" }); ports[0].close();
    } };
    await w.dispatch("install");
    assert.equal(w.skipped, 0, kind);
    assert.ok(await (await storage.open(prefix + "0.3.7-fixed")).match(marker), "a conservative decision does not discard the verified waiting release");
  }
}));

test("engines with throwIfAborted keep the explicit update flow, and new snapshots are marked abort-safe", async () => {
  const storage = new CacheStorage();
  await (await storage.open(prefix + "0.3.5-old")).put(SCOPE + "__asound_release__", Response.json({ version: "0.3.5-old", installed: 1 }));
  const w = worker("0.3.7-fixed", { "index.html": "page" }, storage);
  w.registration.active = {};
  await w.dispatch("install");
  assert.equal(w.skipped, 0);
  assert.equal((await (await (await storage.open(prefix + "0.3.7-fixed")).match(SCOPE + "__asound_release__")).json()).abortSafe, true);
});

test("activation requires one requesting app window and ignores other projects", async () => {
  const w = worker("two", { "index.html": "new" });
  await w.dispatch("install");
  w.windows.push({ id: "two", url: SCOPE + "?web" });
  assert.equal((await w.message("ASOUND_APPLY_UPDATE")).reason, "tabs");
  assert.equal(w.skipped, 0);
  w.windows.pop();
  w.windows.push({ id: "other", url: "https://example.test/OtherApp/" });
  assert.equal((await w.message("ASOUND_APPLY_UPDATE")).ok, true);
  assert.equal(w.skipped, 1);
  assert.equal((await w.message("ASOUND_APPLY_UPDATE", { id: "other", url: "https://evil.test/" })).reason, "source");
  assert.equal(w.skipped, 1);
});

test("cleanup retains the preceding complete release and every unrelated cache", async () => {
  const storage = new CacheStorage();
  const marker = SCOPE + "__asound_release__";
  for (const [version, installed] of [["ancient", 1], ["previous", 2]]) {
    await (await storage.open(prefix + version)).put(marker, new Response(JSON.stringify({ installed })));
  }
  for (const name of ["asound-models-v1", "asound-shell-legacy", "asound-shell-v2:another-scope:old"]) await storage.open(name);
  const w = worker("new", { "index.html": "new" }, storage);
  await w.dispatch("install");
  await w.dispatch("activate");
  assert.deepEqual(storage.deleted, [prefix + "ancient"]);
  assert.equal(storage.data.has(prefix + "previous"), true);
  assert.equal(w.claimed, 1);
});

test("an evicted old asset cannot be replaced with new-release bytes", async () => {
  const w = worker("one", { "index.html": "old page" });
  await w.dispatch("install");
  w.storage.data.get(prefix + "one").delete(SCOPE + "index.html");
  w.files["index.html"] = "new page";
  assert.equal((await w.get("index.html")).status, 503);
  w.files["index.html"] = "old page";
  assert.equal(await (await w.get("index.html")).text(), "old page");
});

test("source-tree workers and escaped release manifests do not install", async () => {
  await assert.rejects(worker("development", {}).dispatch("install"), /Build the web release/);
  const w = worker("bad", {}, new CacheStorage(), [{ url: "../another.js", sha256: hash("bad") }]);
  await assert.rejects(w.dispatch("install"), /Invalid release manifest/);
});
