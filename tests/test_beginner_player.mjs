import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../app/js/beginner-player.js", import.meta.url), "utf8")
  .replace("export function createPlayer", "function createPlayer");
const flush = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};

function fixture({ secure = true, voices = [{ lang: "en-US" }], userAgent = "" } = {}) {
  const audio = [], speech = [], requests = [], grants = [], recorders = [], statuses = [];
  const urls = new Map(), timers = new Map();
  let serial = 0;
  class Audio {
    play() { audio.push(this); this.result = deferred(); return this.result.promise; }
    pause() { this.paused = true; }
    removeAttribute() {}
    load() {}
  }
  class MediaRecorder {
    constructor(stream) { this.stream = stream; recorders.push(this); }
    start() { this.state = "recording"; }
    stop() { this.state = "inactive"; }
    finish() {
      this.ondataavailable?.({ data: new Blob(["only in memory"], { type: "audio/mp4" }) });
      this.onstop?.();
    }
  }
  const ctx = vm.createContext({
    Audio, Blob, AbortController, MediaRecorder, isSecureContext: secure,
    SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
    speechSynthesis: { getVoices: () => voices, speak: u => speech.push(u), cancel() {} },
    navigator: { userAgent, mediaDevices: { getUserMedia() {
      const grant = deferred();
      grants.push(grant);
      return grant.promise;
    } } },
    URL: {
      createObjectURL(blob) { const id = "blob:" + (++serial); urls.set(id, blob); return id; },
      revokeObjectURL(id) { urls.delete(id); },
    },
    fetch(src, options) {
      requests.push({ src, ...options });
      return Promise.resolve({ ok: true, blob: async () => new Blob(["example"]) });
    },
    setTimeout(fn, ms) { timers.set(++serial, { fn, ms }); return serial; },
    clearTimeout(id) { timers.delete(id); },
  });
  vm.runInContext("globalThis.window = globalThis;", ctx);
  vm.runInContext(source, ctx);
  const player = ctx.createPlayer(status => statuses.push(status));
  function fire(ms) {
    const match = [...timers].find(([, value]) => value.ms === ms);
    assert.ok(match, "expected timer " + ms);
    timers.delete(match[0]);
    match[1].fn();
  }
  function grant() {
    const track = { stopped: false, stop() { this.stopped = true; } };
    grants.at(-1).resolve({ getTracks: () => [track] });
    return track;
  }
  return { player, audio, speech, requests, grants, grant, recorders, urls, timers, fire,
    status: () => statuses.at(-1) };
}

test("first tap plays immediately and repeat taps can use the prefetched offline clip", async () => {
  const f = fixture(), p = f.player;
  p.prepare("1.mp3", "Hello.", ["2.mp3", "3.mp3", "4.mp3"]);
  p.play();
  assert.equal(f.audio[0].src, "1.mp3");
  assert.equal(p.busy, true);
  assert.equal(f.status().mode, "normal");
  assert.deepEqual(f.requests.map(r => r.src), ["1.mp3", "2.mp3", "3.mp3"]);
  await flush();
  p.play(true);
  assert.ok(f.audio[0].paused);
  assert.match(f.audio[1].src, /^blob:/);
  assert.equal(f.urls.get(f.audio[1].src).type, "audio/mpeg");
  assert.equal(f.audio[1].playbackRate, 0.75);
  f.audio[0].result.reject(new Error("interrupted"));
  await flush();
  assert.equal(f.status().mode, "slow");
  assert.equal(f.speech.length, 0);
  p.play(true);
  assert.equal(p.busy, false);
  assert.equal(f.urls.size, 0);
  p.prepare("2.mp3", "Good morning.", ["3.mp3"]);
  assert.equal(f.requests.length, 3);
  p.reset();
  assert.ok(f.requests.every(r => r.signal.aborted));
  assert.equal(f.timers.size, 0);
});

test("WebKit plays the slow take directly without changing media speed", async () => {
  const f = fixture({ userAgent: "iPhone AppleWebKit/605.1.15 Mobile Safari/604.1" });
  f.player.prepare("hello.mp3", "Hello.", [], "hello-slow.mp3");
  await flush();
  f.player.play(true);
  assert.equal(f.audio[0].src, "hello-slow.mp3");
  assert.equal(f.audio[0].playbackRate ?? 1, 1);
  f.player.play();
  assert.equal(f.audio[1].src, "hello.mp3");
  assert.ok(f.audio[0].paused);
  f.player.reset();
});

test("a stalled or rejected clip may fall back only once and only before playback", async () => {
  const f = fixture(), p = f.player;
  p.prepare("1.mp3", "Hello.");
  p.play();
  const error = f.audio[0].onerror;
  f.fire(4000);
  error();
  f.audio[0].result.reject(new Error("late play rejection"));
  await flush();
  assert.deepEqual(f.speech.map(u => u.text), ["Hello."]);
  const staleEnd = f.speech[0].onend;
  p.prepare("2.mp3", "Good morning.");
  p.play();
  staleEnd();
  assert.equal(f.status().mode, "normal");
  f.audio[1].onplaying();
  f.audio[1].onerror();
  assert.equal(f.speech.length, 1);
  assert.equal(f.status().mode, "idle");
  assert.match(f.status().message, /再点/);
});

test("no English system voice gives a retry hint instead of using an unrelated voice", () => {
  const f = fixture({ voices: [{ lang: "zh-CN" }] });
  f.player.prepare("1.mp3", "Hello.");
  f.player.play();
  f.audio[0].onerror();
  assert.equal(f.speech.length, 0);
  assert.equal(f.player.busy, false);
  assert.match(f.status().message, /再点/);
});

test("a failed cached clip can be retried from the URL on the next tap", async () => {
  const f = fixture(), p = f.player;
  p.prepare("1.mp3", "Hello.");
  await flush();
  p.play();
  assert.match(f.audio[0].src, /^blob:/);
  f.audio[0].onerror();
  f.speech[0].onerror();
  p.play();
  assert.equal(f.audio[1].src, "1.mp3");
  assert.equal(f.urls.size, 0);
  f.audio[1].onended();
  assert.equal(p.busy, false);
});

test("permission cancellation and timeout both release a late microphone grant", async () => {
  const f = fixture(), p = f.player;
  p.prepare("1.mp3", "Hello.");
  for (const cancel of [() => p.record(), () => f.fire(15000), () => p.reset()]) {
    const pending = p.record();
    assert.equal(f.status().mode, "requesting");
    cancel();
    assert.equal(p.busy, false);
    const track = f.grant();
    await pending;
    assert.ok(track.stopped);
    assert.equal(f.recorders.length, 0);
  }
  const unavailable = fixture({ secure: false });
  assert.equal(unavailable.player.canRecord, false);
  await unavailable.player.record();
  assert.equal(unavailable.grants.length, 0);
});

test("recording stops automatically, supports private replay and is discarded on sentence change", async () => {
  const f = fixture(), p = f.player;
  p.prepare("1.mp3", "Hello.");
  const request = p.record();
  const track = f.grant();
  await request;
  assert.equal(f.status().mode, "recording");
  f.fire(12000);
  assert.ok(track.stopped, "stop the microphone even before MediaRecorder delivers its last data");
  f.recorders[0].finish();
  assert.ok(f.status().recorded);
  p.prepare("1.mp3", "Hello.");
  p.replay();
  assert.equal(f.status().mode, "replay");
  assert.equal(f.urls.get(f.audio[0].src).type, "audio/mp4");
  f.audio[0].onerror();
  assert.equal(f.speech.length, 0, "never speak the example instead of the learner");
  p.replay();
  p.stop();
  assert.equal(f.status().recorded, true);
  assert.equal(f.requests.length, 1, "no network events for recording or replay");
  p.prepare("2.mp3", "Good morning.");
  assert.equal(f.status().recorded, false);
  assert.equal(f.urls.size, 0);
  p.replay();
  assert.equal(f.audio.length, 2);
});

test("an old recorder cannot overwrite a later sentence even after manual stop", async () => {
  const f = fixture(), p = f.player;
  p.prepare("1.mp3", "Hello.");
  const request = p.record();
  const track = f.grant();
  await request;
  const stale = f.recorders[0].onstop;
  p.record();
  assert.ok(track.stopped);
  p.prepare("2.mp3", "Good morning.");
  p.play();
  stale();
  assert.equal(f.status().mode, "normal");
  assert.equal(f.status().recorded, false);
  p.reset();
  assert.equal(f.player.busy, false);
  assert.equal(f.timers.size, 0);
});
