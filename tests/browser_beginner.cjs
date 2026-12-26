// Browser-level tests for the same static files visitors receive. No accounts, models or cloud services.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { chromium, webkit } = require("playwright");
const root = path.resolve(__dirname, "../app");
const site = "https://starter.test/";
const types = { ".webmanifest": "application/manifest+json", ".html": "text/html", ".js": "text/javascript",
  ".css": "text/css", ".json": "application/json", ".webp": "image/webp", ".svg": "image/svg+xml",
  ".mp3": "audio/mpeg", ".woff2": "font/woff2" };

(async () => {
  const engine = process.env.ASOUND_TEST_ENGINE === "webkit" ? webkit : chromium;
  const browser = await engine.launch({ headless: true, executablePath: engine === webkit ? undefined :
    process.env.ASOUND_BROWSER || (process.platform === "win32" ? "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" : undefined) });
  const server = http.createServer((req,res) => {
    const file = path.resolve(root, new URL(req.url, site).pathname.slice(1) || "index.html");
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      return res.writeHead(404).end();
    }
    const size = fs.statSync(file).size;
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
    const start = range ? +range[1] : 0;
    const end = range && range[2] ? Math.min(+range[2], size-1) : size-1;
    if (range) res.setHeader("Content-Range", "bytes " + start + "-" + end + "/" + size);
    res.writeHead(range ? 206 : 200, { "Content-Type":types[path.extname(file)] || "application/octet-stream",
      "Accept-Ranges":"bytes", "Content-Length":end - start + 1 });
    fs.createReadStream(file, {start, end}).pipe(res);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const local = "http://127.0.0.1:" + server.address().port + "/";
  try {
    const options = { viewport:{width:390,height:844}, hasTouch:true, locale:"zh-CN", isMobile:true, serviceWorkers:"block" };
    const context = await browser.newContext(options);
    const failures = [], urls = [];
    await context.route(site + "**", async route => {
      const req = route.request();
      if (!req.url().startsWith(site) || req.method() !== "GET") {
        failures.push(req.url());
        return route.abort();
      }
      const name = new URL(req.url()).pathname.slice(1) || "index.html";
      const file = path.resolve(root, name);
      if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        return route.fulfill({status:404, body:"{}"});
      }
      await route.fulfill({path:file, contentType:types[path.extname(file)] || "application/octet-stream"});
    });
    const p = await context.newPage();
    p.on("request", req => {
      if (req.url().startsWith("blob:")) return;
      if (![site,local].includes(new URL(req.url()).origin + "/") || req.method() !== "GET") failures.push(req.url());
      urls.push(new URL(req.url()).pathname.slice(1));
    });
    if (process.env.ASOUND_DEBUG) {
      p.on("console", message => console.log(message.text()));
      p.on("pageerror", error => console.log(error.message));
    }
    p.setDefaultTimeout(engine === webkit ? 30000 : 10000);
    p.on("pageerror", e => failures.push(p.url() + " " + e.message + " " + e.stack));
    await p.addInitScript(() => {
      // Keep real HTMLMediaElement playback and capture the actual browser events.
      const nativePlay = HTMLMediaElement.prototype.play;
      window.played = [];
      HTMLMediaElement.prototype.play = function() {
        let start;
        this.addEventListener("playing", () => { start = performance.now(); }, {once:true});
        this.addEventListener("ended", () => window.played.push({
          rate: this.playbackRate, elapsed: performance.now() - start,
        }), {once:true});
        return nativePlay.call(this);
      };
    });
    const tap = s => p.locator(s).first().tap();
    const screen = async () => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const check = async (selector, value) => assert.equal(await p.locator(selector).first().innerText(), value);
    const choose = async text => {
      await p.getByRole("button", { name:text, exact:true }).tap();
      await p.locator(".options .right").waitFor();
      await tap(".actions .next");
    };
    await p.goto(site, {waitUntil:"commit"}).catch(e => { if (!/interrupted|cancelled|ABORTED/i.test(e.message)) throw e; });
    await p.waitForURL(site + "learn.html", {waitUntil:"domcontentloaded"});
    await check("h2","Hello.");
    await p.waitForLoadState("networkidle");
    // WebKit on Windows uses a native media process outside the browser's
    // intercepted requests. Exercise the real range server for both engines.
    await p.goto(local + "learn.html");
    await tap("#normal");
    await p.waitForFunction(() => window.played.length === 1);
    await tap("#slow");
    await p.waitForFunction(() => window.played.length === 2);
    const played = await p.evaluate(() => window.played);
    assert.deepEqual(played.map(p => p.rate),[1,1]);
    assert.ok(played[0].elapsed > 450 && played[1].elapsed > 650, JSON.stringify(played));
    await tap(".star");
    await tap("#large");
    await tap(".next");
    await p.reload();
    await check("h2","Good morning.");
    await check("#large","标准字");
    await tap(".next");
    await tap(".next");
    await tap(".options button:not(:has-text('你好。'))");
    await p.locator(".miss").waitFor();
    await choose("你好。");
    await choose("早上好。");
    await choose("晚上好。");
    await p.locator(".finish").waitFor();
    await tap(".next");
    await check("h2","Thank you.");
    await tap('[href="#review"]');
    await check("#due","1");
    await tap(".review .next");
    await p.goBack();
    await p.locator(".review").waitFor();
    await tap(".review .next");
    await choose("你好。");
    await p.locator(".finish").waitFor();
    assert.ok(await p.locator("#due").isHidden());
    await tap('[href="#study"]');
    await check("h2","Thank you.");
    await tap('[href="#courses"]');
    await tap(".chapters button:last-child");
    await tap(".lesson:last-child");
    await tap("#theme-toggle");
    await tap("#theme-toggle");
    assert.equal(await p.locator("html").getAttribute("data-resolved-theme"),"dark");
    for (const width of [320,375,768,1280]) {
      await p.setViewportSize({width,height:width<400 ? 660 : 900});
      await screen();
    }
    await tap(".next");
    await tap(".next");
    await tap(".next");
    await screen();
    assert.equal(urls.some(s => /^(models|voice-models|vendor|kokoro|dictionary|vocabulary)\//.test(s)),false);
    const starterRequests = new Set(urls).size;
    await tap("#full");
    await p.locator("#tab-vocab[aria-selected=true]").waitFor();
    await p.waitForLoadState("networkidle");
    await p.locator(".beginner-entry").waitFor();
    await tap(".beginner-entry");
    await p.locator(".quiz").waitFor();
    await p.waitForLoadState("networkidle");
    await p.goto(site+"learn.html");
    await p.waitForLoadState("networkidle");
    await tap("#full");
    await p.locator("#tab-vocab[aria-selected=true]").waitFor();
    await p.waitForLoadState("networkidle");
    await p.goto(site);
    await p.locator(".beginner-entry").waitFor();
    await p.waitForLoadState("networkidle");
    assert.equal(p.url().split("#")[0],site);
    await p.goto(site+"learn.html");
    await p.waitForLoadState("networkidle");
    await p.goto(site + "#talk");
    await p.locator("#tab-talk[aria-selected=true]").waitFor();
    await p.waitForLoadState("networkidle");
    await p.goto(site+"learn.html");
    await p.waitForLoadState("networkidle");
    await p.evaluate(() => { localStorage.clear(); localStorage.setItem("asound.wordstudy.v1","{}"); });
    await p.goto(site);
    await p.locator("#tab-vocab[aria-selected=true]").waitFor();
    await p.waitForLoadState("networkidle");
    await p.addInitScript(() => Object.defineProperty(window, "localStorage", { get() { throw Error("disabled"); } }));
    await p.goto(site+"learn.html");
    await tap(".next");
    await check("h2","Good morning.");
    assert.ok(await p.locator("#storage").isVisible());
    // Walk the entire curriculum through its UI, including the last lesson
    // and the completion route. Never write the app's storage to skip a step.
    await p.setViewportSize({width:320,height:568});
    await tap("#large");
    const completed = await p.evaluate(async () => {
      const { lessons } = await import("./js/beginner-course.js");
      const get = sel => document.querySelector(sel);
      const click = sel => {
        const btn = get(sel);
        if (!btn || btn.hidden || btn.disabled) throw Error("No action " + sel);
        btn.click();
      };
      const verify = line => {
        if (get("h2").textContent !== line.en || document.documentElement.scrollWidth > innerWidth) {
          throw Error("Wrong text or layout " + line.en);
        }
      };
      click(".actions .back");
      for (const [i, lesson] of lessons.entries()) {
        for (const line of lesson.lines) {
          verify(line);
          click(".actions .next");
        }
        for (const line of lesson.lines) {
          verify(line);
          const correct = Array.from(document.querySelectorAll(".options button")).find(btn => btn.textContent === line.zh);
          correct.click();
          click(".actions .next");
        }
        if (!get(".finish")) throw Error("Missing summary " + i);
        if (i + 1 < lessons.length) click(".actions .next");
      }
      return get(".finish h2").textContent;
    });
    assert.equal(completed, "全部课程学完了！");
    assert.deepEqual(failures,[]);
    console.log(JSON.stringify({engine:engine.name(),starterRequests,played,quiz:true,wrongAnswerReview:true,
      savedProgress:true,back:true,night:true,largeText:true,storageBlocked:true,modelRequests:0,failures}));
  } finally { server.close(); await browser.close(); }
})().catch(error => { console.error(error); process.exitCode=1; });
