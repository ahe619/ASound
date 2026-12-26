// Build first, then run this smoke test against the standalone HTML. No server.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");

(async () => {
  const file = resolve(process.argv[2]);
  const html = readFileSync(file, "utf8");
  const { phrases } = await import("../app/js/beginner-progress.js");
  const { lessons } = await import("../app/js/beginner-course.js");
  const embedded = new Set(html.match(/data:audio\/mpeg;base64,[a-z0-9+/=]+/gi));
  assert.equal(embedded.size, phrases.size * 2);
  const dataUrl = path => "data:audio/mpeg;base64," + readFileSync(resolve(__dirname, "../app", path)).toString("base64");
  for (const { url, slowUrl } of phrases.values()) {
    assert.ok(embedded.has(dataUrl(url)), url);
    assert.ok(embedded.has(dataUrl(slowUrl)), slowUrl);
  }
  assert.equal(html.split("data:image/webp;base64,").length - 1, 4);
  assert.ok(!html.includes("serviceWorker"));
  const browser = await chromium.launch({
    executablePath: process.env.ASOUND_BROWSER || (process.platform === "win32"
      ? "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" : undefined),
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--mute-audio"],
  });
  try {
    const context = await browser.newContext({ offline: true, viewport: { width: 375, height: 812 }, locale: "zh-CN" });
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", request => {
      if (!request.isNavigationRequest() && !/^(data|blob):/.test(request.url())) errors.push(request.url());
    });
    await page.addInitScript(() => {
      window.requests = [];
      window.fetch = async src => { window.requests.push(String(src)); throw Error("Unexpected fetch"); };
      document.addEventListener("securitypolicyviolation", event => window.requests.push(event.blockedURI));
      window.plays = [];
      const original = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        this.addEventListener("playing", () => window.plays.push({ src: this.src, rate: this.playbackRate, duration: this.duration }), { once: true });
        return original.call(this);
      };
    });
    await page.goto(pathToFileURL(file).href);
    await page.locator("#normal").waitFor();
    assert.equal(await page.locator("#full").getAttribute("href"), "https://soundoa.cn/#vocab");
    assert.equal(await page.locator("#full").innerText(), "在线完整版");
    assert.ok(await page.locator(".brand img").evaluate(img => img.naturalWidth > 0));
    async function play(id, expected) {
      const index = await page.evaluate(() => window.plays.length);
      await page.click("#" + id);
      await page.waitForFunction(i => window.plays.length > i, index);
      const { src, rate, duration } = await page.evaluate(() => window.plays.at(-1));
      assert.equal(rate, 1);
      if (id === "replay") assert.match(src, /^blob:/);
      else assert.ok(src === dataUrl(expected), "wrong audio for " + expected);
      await page.locator("#" + id + '[aria-pressed="false"]').waitFor();
      return duration;
    }
    const first = phrases.get("greetings-1");
    const normal = await play("normal", first.url);
    const slow = await play("slow", first.slowUrl);
    assert.ok(slow > 1.15 * normal, "slow playback must use the longer recording");
    await page.click("#record");
    await page.waitForFunction(() => document.querySelector("#record").textContent.includes("停止录音"));
    await page.waitForTimeout(600);
    await page.click("#record");
    await play("replay");
    await page.click("#large");
    await page.click("#theme-toggle");
    await page.click(".star");
    await page.click(".actions .next");
    assert.deepEqual(await page.evaluate(() => window.requests), []);
    await page.reload();
    await page.locator("#normal").waitFor();
    assert.equal(await page.locator("main [lang=en]").innerText(), lessons[0].lines[1].en);
    assert.equal(await page.locator("#large").getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator("#theme-toggle").getAttribute("data-theme-mode"), "light");
    await page.click(".actions .next");
    await page.click(".actions .next");
    for (const line of lessons[0].lines) {
      await page.getByRole("button", { name: line.zh, exact: true }).click();
      await page.click(".actions .next");
    }
    await page.locator(".finish").waitFor();
    await page.click('nav a[href="#review"]');
    assert.equal(await page.locator(".recap b").first().innerText(), lessons[0].lines[0].en);
    await page.click('nav a[href="#courses"]');
    await page.locator(".chapters button").last().click();
    await page.locator("button.lesson").last().click();
    assert.equal(await page.locator("main [lang=en]").innerText(), lessons.at(-1).lines[0].en);
    const last = phrases.get(lessons.at(-1).id + "-1");
    await play("normal", last.url);
    await play("slow", last.slowUrl);
    assert.deepEqual(errors, []);
    assert.deepEqual(await page.evaluate(() => window.requests), []);
    console.log(`PASS: ${embedded.size} MP3s, 4 WebPs, offline playback, slow audio, simulated mic and replay, preferences, quiz, progress, saved items, navigation, no requests.`);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
