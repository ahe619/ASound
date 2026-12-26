// Build with Node 22+, esbuild and linkedom (see docs/BEGINNER_PORTABLE.md).
// Only the builder needs those dependencies. The output runs directly from file://.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { phrases } from "../app/js/beginner-progress.js";

const require = createRequire(import.meta.url);
const { build } = require("esbuild");
const { parseHTML } = require("linkedom");
const app = fileURLToPath(new URL("../app/", import.meta.url));
const output = resolve(process.argv[2] || "");
const target = relative(app, output);
if (extname(output).toLowerCase() !== ".html" || !(isAbsolute(target) || target.startsWith(".." + sep))) {
  throw new Error("Usage: node tools/build_beginner_portable.mjs <output.html> (outside app/)");
}

const { document } = parseHTML(readFileSync(resolve(app, "learn.html"), "utf8"));
const data = (src, type) => "data:" + type + ";base64," + readFileSync(resolve(app, src)).toString("base64");
const one = selector => {
  const elements = document.querySelectorAll(selector);
  if (elements.length !== 1) throw new Error("Expected exactly one " + selector);
  return elements[0];
};
const element = (tag, text) => {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
};

// Keep the first MP3 available even if JavaScript is disabled. The app reuses
// this data URL before the loading card is replaced, so each clip is stored once.
const audio = one("audio[src]");
const first = audio.getAttribute("src");
audio.setAttribute("src", data(first, "audio/mpeg"));
const clips = Array.from(phrases.values(), ({ key, url, slowUrl }) =>
  [key, url === first ? null : data(url, "audio/mpeg"), data(slowUrl, "audio/mpeg")]);
if (clips.filter(([, src]) => !src).length !== 1) throw new Error("The introductory audio is not a course clip");

const offline = {
  name: "asound-portable",
  setup(builder) {
    // The portable entry imports the clip table before the UI's initial render.
    builder.onResolve({ filter: /^(asound:clips|\.\/updates\.js)$/ }, ({ path }) => ({ path, namespace: "portable" }));
    builder.onLoad({ filter: /.*/, namespace: "portable" }, ({ path }) => ({
      resolveDir: app,
      contents: path === "asound:clips"
        ? `import { phrases } from "./js/beginner-progress.js";
           const first = document.querySelector("audio[src]").getAttribute("src");
           for (const [key, url, slowUrl] of ${JSON.stringify(clips)}) {
             Object.assign(phrases.get(key), { url: url || first, slowUrl });
           }`
        : "export function initUpdates() {} export function onUpdateStatus() {} export function applyUpdate() {}",
    }));
  },
};

async function bundle(options) {
  const result = await build({
    absWorkingDir: app, write: false, bundle: true, minify: true, charset: "utf8",
    target: "safari14", loader: { ".webp": "dataurl" }, ...options,
  });
  if (result.outputFiles.length !== 1) throw new Error("Unbundled resources");
  return result.outputFiles[0].text;
}
const [css, theme, ui] = await Promise.all([
  bundle({ entryPoints: ["css/beginner.css"] }),
  bundle({ entryPoints: ["js/theme.js"] }),
  bundle({
    stdin: { contents: 'import "asound:clips"; import "./js/beginner.js";', resolveDir: app },
    define: { "navigator.serviceWorker": "undefined" }, plugins: [offline],
  }),
]);

const policy = document.createElement("meta");
policy.setAttribute("http-equiv", "Content-Security-Policy");
policy.setAttribute("content", "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; media-src data: blob:; base-uri 'none'; form-action 'none'");
one("meta[charset]").after(policy);
for (const el of document.querySelectorAll('link[rel="manifest"],link[rel="modulepreload"]')) el.remove();
one('link[rel="icon"]').setAttribute("href", data("img/logo.svg", "image/svg+xml"));
one('link[rel="apple-touch-icon"]').setAttribute("href", data("img/apple-touch-icon.png", "image/png"));
one('img[src="img/logo.svg"]').setAttribute("src", data("img/logo.svg", "image/svg+xml"));
one('link[href="css/beginner.css"]').replaceWith(element("style", css));
one('script[src="js/theme.js"]').replaceWith(element("script", theme));
one('script[src="js/beginner.js"]').remove();
document.body.append(element("script", ui));
one('a[href="learn.html"]').setAttribute("href", "");
const full = one("#full");
full.setAttribute("href", "https://soundoa.cn/#vocab");
full.textContent = "在线完整版";
for (const el of document.querySelectorAll("[src],link[href]")) {
  if (!(el.getAttribute("src") || el.getAttribute("href"))?.startsWith("data:")) {
    throw new Error("External dependency " + el.outerHTML);
  }
}
const html = document.toString();
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, html);
console.log(`${output} — ${clips.length} sentences, ${clips.length * 2} clips, ${Buffer.byteLength(html)} bytes`);
