import { $, fill, h, icon } from "./util.js";
import { lessons } from "./beginner-course.js";
import { phrases, linesOf, stages, find, restore, visit, nextLesson, answer,
  savePhrase, dueKeys, shuffled } from "./beginner-progress.js";
import { createPlayer } from "./beginner-player.js";
import { initUpdates, onUpdateStatus, applyUpdate } from "./updates.js";

const KEY = "asound.beginner.v1";
const main = $("#main");
const state = restore(read());
const player = createPlayer(showAudio);
let stage = find(state.active).stage;
let practice = null;
let audioStatus = { mode: "idle" };
// If the first visit is still installing the offline shell, preloaded clips
// bypass the worker. Once the worker controls us, let it verify and save them.
const earlyClips = new Set();
async function saveEarlyClips() {
  if (!navigator.serviceWorker?.controller) return;
  for (const url of earlyClips) {
    try {
      const res = await fetch(url);
      if (res.ok) earlyClips.delete(url);
    } catch { return; }
  }
}
navigator.serviceWorker?.addEventListener("controllerchange", saveEarlyClips);
window.addEventListener("online", saveEarlyClips);

function read() {
  try { return JSON.parse(localStorage.getItem(KEY)); }
  catch { return null; }
}
function write(key, value) {
  try { localStorage.setItem(key, value); }
  catch { $("#storage").hidden = false; }
}
function save() {
  write(KEY, JSON.stringify(state));
  countDue();
}
function countDue() {
  const n = dueKeys(state).length;
  $("#due").hidden = n === 0;
  $("#due").textContent = n || "";
}
function button(label, cls, click, attrs) {
  return h("button", { type: "button", class: cls, onclick: click, ...attrs }, label);
}
function next(label, click) {
  return button([label, icon("back")], "primary next", click);
}
function back(label, click) {
  return button([icon("back"), label], "back", click);
}
function star(key, onChange) {
  const el = button("", "star", () => {
    savePhrase(state, key);
    save();
    paint();
    onChange?.();
  });
  function paint() {
    const marked = !!state.cards[key]?.saved;
    el.setAttribute("aria-pressed", String(marked));
    fill(el, h("span", { "aria-hidden": "true" }, marked ? "★" : "☆"), marked ? "已收藏" : "收藏");
  }
  paint();
  return el;
}

function showAudio(data) {
  audioStatus = data;
  const { mode, message, recorded } = data;
  const recording = mode === "requesting" || mode === "recording";
  const playing = { normal: "听一遍", slow: "慢慢听", replay: "听录音" };
  for (const [name, label] of Object.entries(playing)) {
    const btn = $("#" + name);
    if (!btn) continue;
    btn.disabled = recording;
    if (name === "replay") btn.hidden = !recorded || recording;
    const active = mode === name;
    btn.setAttribute("aria-pressed", String(active));
    fill(btn, icon(active ? "stop" : name === "slow" ? "wave" : "speaker"), active ? "停止" : label);
  }
  const mic = $("#record");
  if (mic) {
    mic.setAttribute("aria-pressed", String(recording));
    fill(mic, icon(recording ? "stop" : "mic"), mode === "recording" ? "停止录音"
      : mode === "requesting" ? "取消" : recorded ? "重录" : "录下跟读");
  }
  const status = $("#audio-status");
  if (status) {
    status.textContent = message || "";
    if (message && mode === "idle") status.scrollIntoView({ block: "nearest" });
  }
}
function controls(recordable = false) {
  return [
    h("div", { class: "pair" },
      button("听一遍", "primary", () => player.play(), { id: "normal" }),
      button("慢慢听", "soft", () => player.play(true), { id: "slow" })),
    recordable && player.canRecord && h("div", { class: "mic" },
      button("录下跟读", "", () => player.record(), { id: "record", title: "录音只在本页回放，换句即清除" }),
      button("听录音", "", () => player.replay(), { id: "replay", hidden: true })),
    h("p", { id: "audio-status", role: "status" }),
  ];
}
function english(line) {
  return h("h2", { lang: "en", class: line.en.length > 22 ? "long" : "" }, line.en);
}
function scene(lesson) {
  const chapter = stages.indexOf(lesson.stage) + 1;
  return h("div", { class: "scene chapter-" + chapter },
    h("div", {}, h("span", {}, "第 " + (lessons.indexOf(lesson) + 1) + " 课 · " + lesson.stage),
      h("h1", {}, lesson.title)));
}
function meter(label, i, n) {
  return h("div", { class: "meter" },
    h("strong", {}, label), h("div", { class: "track", "aria-hidden": "true" },
      Array.from({ length: n }, (_, j) => h("i", { class: j <= i ? "on" : "" }))), (i + 1) + " / " + n);
}
function studyView(lesson) {
  const step = state.steps[lesson.id];
  const lines = linesOf(lesson);
  const n = lines.length;
  if (step === 2 * n) return summary(lesson, lines);
  const i = step % n;
  const line = lines[i];
  const change = delta => advance(lesson, step + delta);
  if (step >= n) return question(line, i, n, () => change(1), false);
  prepare(line, lines);
  return [
    scene(lesson),
    h("section", { class: "card study" },
      h("div", { class: "row" }, meter("跟着读", i, n), star(line.key)),
      english(line), h("p", { class: "zh" }, line.zh),
      h("p", { class: "tip" }, line.tip),
      controls(true)),
    h("div", { class: "actions" },
      i > 0 ? back("上一句", () => change(-1)) : h("p", { class: "start" }, "先听，再跟着说"),
      next(i === n - 1 ? "选一选" : "下一句", () => change(1))),
  ];
}

function question(line, i, n, done, review) {
  prepare(line);
  const result = h("p", { class: "feedback", role: "status" });
  const onward = next(i + 1 < n ? "下一题" : review ? "完成复习" : "完成本课", done);
  onward.hidden = true;
  const options = h("div", { class: "options" });
  let solved = false;
  const previous = review ? back("返回复习", () => go("#review")) : button("看提示", "back", () => {
    if (solved) return;
    answer(state, line.key, false);
    save();
    result.textContent = line.zh + "  " + line.tip;
    result.scrollIntoView({ block: "nearest" });
  });
  for (const value of shuffled(line.choices)) {
    const option = button(value, "", () => {
      if (solved || option.disabled) return;
      const correct = value === line.zh;
      answer(state, line.key, correct, review);
      save();
      option.disabled = true;
      if (!correct) {
        option.className = "miss";
        fill(option, icon("close"), value);
        result.textContent = "再试一次。小提示：" + line.tip;
        result.scrollIntoView({ block: "nearest" });
        return;
      }
      solved = true;
      if (!review) previous.hidden = true;
      for (const btn of options.children) btn.disabled = true;
      fill(option, icon("check"), value);
      option.className = "right";
      result.textContent = "答对了！" + (state.cards[line.key].retry ? "这句已放进复习。" : "");
      onward.hidden = false;
      onward.focus({ preventScroll: true });
      onward.scrollIntoView({ block: "nearest" });
    });
    options.append(option);
  }
  return [
    h("section", { class: "card quiz" },
      meter(review ? "复习" : "选一选", i, n),
      h("h1", {}, "这句话是什么意思？"), english(line), controls(),
      options, result),
    h("div", { class: "actions" }, previous, onward),
  ];
}

function summary(lesson, lines) {
  const following = nextLesson(state);
  const index = lessons.indexOf(lesson) + 1;
  return [
    scene(lesson),
    h("section", { class: "card finish" },
      h("h2", {}, icon("check"), following ? "第 " + index + " 课学完了！" : "全部课程学完了！"),
      h("p", {}, "已学完 " + state.done.length + " / " + lessons.length + " 课。" + ($("#storage").hidden ? "进度已保存在这里。" : "")),
      lines.map(line => h("div", { class: "recap" },
        button([icon("speaker"), h("span", {}, h("b", { lang: "en" }, line.en), h("small", {}, line.zh))],
          "", () => { prepare(line); player.play(); }), star(line.key))),
      h("p", { id: "audio-status", role: "status" })),
    h("div", { class: "actions" },
      back("再学一遍", () => advance(lesson, 0)),
      following ? next("下一课", () => advance(following, state.steps[following.id]))
        : next("去复习", () => go("#review"))),
  ];
}

function catalog() {
  return [
    h("section", { class: "card catalog" },
      h("div", { class: "row" }, h("h1", {}, "生活英语"), h("span", {}, "已学 " + state.done.length + " / " + lessons.length + " 课")),
      h("div", { class: "chapters" }, stages.map(s =>
        button(s, "", () => { stage = s; render(); }, { "aria-pressed": String(s === stage) }))),
      lessons.filter(lesson => lesson.stage === stage).map(lesson => {
        const step = state.steps[lesson.id];
        const completed = step === 2 * lesson.lines.length;
        return button([
          h("span", { class: "number" }, String(lessons.indexOf(lesson) + 1).padStart(2, "0")),
          h("span", {}, h("b", {}, lesson.title), h("small", {}, lesson.scene)),
          h("span", { class: "flag" }, completed ? [icon("check"), "学过"] : step ? "继续" : icon("back")),
        ], "lesson", () => advance(lesson, completed ? 0 : step));
      })),
  ];
}

function reviewView() {
  const due = dueKeys(state);
  const saved = Object.keys(state.cards).filter(key => state.cards[key].saved);
  const learned = Object.keys(state.cards).filter(key => state.cards[key].due != null);
  function begin(keys) {
    practice = { keys: keys.slice(0, 3), index: 0 };
    go("#practice");
  }
  const recent = learned.slice(-3).reverse();
  return h("section", { class: "card review" },
    h("h1", {}, "今天的复习"),
    due.length ? [
      h("p", {}, "有 " + due.length + " 句可以复习。先从没记牢的开始。"),
      next("复习 " + Math.min(due.length, 3) + " 句", () => begin(due)),
    ] : recent.length ? [
      h("p", {}, "今天没有待复习的句子。也可以再练一遍最近学过的。"),
      next("练练最近学的", () => begin(recent)),
    ] : [
      h("p", {}, "每课结束后，没记牢的句子会放在这里。明天再来，还能温习今天学的句子。"),
      next("去学英语", () => go("#study")),
    ],
    h("h2", {}, "我的收藏"),
    saved.length ? [
      button("随机练 " + Math.min(3, saved.length) + " 句", "soft", () => begin(shuffled(saved))),
      saved.map(key => {
        const line = phrases.get(key);
        return h("div", { class: "recap" },
          button([icon("speaker"), h("span", {}, h("b", { lang: "en" }, line.en), h("small", {}, line.zh))],
            "", () => { prepare(line); player.play(); }),
          star(key, () => render(false)));
      }),
    ] : h("p", {}, "学英语时，点一下星星，就能把喜欢的句子放到这里。"),
    h("p", { id: "audio-status", role: "status" }));
}
function practiceView() {
  const { keys, index } = practice;
  if (index === keys.length) {
    const more = dueKeys(state).length;
    return h("section", { class: "card finish" },
      h("h1", {}, icon("check"), "复习了 " + keys.length + " 句！"),
      h("p", {}, more ? "还有 " + more + " 句，想继续就再练一组。" : "今天的复习完成了，下次再来温习。"),
      more ? next("继续复习", () => { practice = { keys: dueKeys(state).slice(0, 3), index: 0 }; render(); })
        : next("去学英语", () => go("#study")),
      back("返回复习", () => go("#review")));
  }
  return question(phrases.get(keys[index]), index, keys.length, () => {
    practice.index++;
    render();
  }, true);
}
function prepare(line, group = []) {
  const others = group.filter(other => other !== line).flatMap(other => [other.url, other.slowUrl]);
  if (!line.url.startsWith("data:") && navigator.serviceWorker && !navigator.serviceWorker.controller && line.lesson !== lessons[0]) {
    for (const url of [line.url, line.slowUrl, ...others]) earlyClips.add(url);
  }
  player.prepare(line.url, line.en, others, line.slowUrl);
}
function advance(lesson, step) {
  visit(state, lesson, step);
  stage = lesson.stage;
  save();
  go("#study");
}
function go(hash) {
  // One history entry per screen, not per tap or quiz answer.
  if (location.hash === "#practice" && hash === "#review" && history.state?.fromReview) {
    history.back();
    return;
  }
  if ((location.hash || "#study") !== hash) {
    const method = location.hash === "#practice" ? "replaceState" : "pushState";
    history[method]({ fromReview: location.hash === "#review" }, "", hash);
  }
  render();
}
function render(focus = true) {
  let route = location.hash || "#study";
  if (route === "#practice" && !practice) {
    route = "#review";
    history.replaceState(null, "", route);
  }
  player.stop();
  if (route !== "#study" && route !== "#practice") player.reset();
  const active = route === "#practice" ? "#review" : route;
  for (const a of document.querySelectorAll("nav a")) {
    if (a.hash === active) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  countDue();
  const content = route === "#courses" ? catalog() : route === "#review" ? reviewView()
    : route === "#practice" ? practiceView() : studyView(find(state.active));
  fill(main, content);
  showAudio(audioStatus);
  if (focus) {
    main.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}
function fontSize() {
  document.documentElement.classList.toggle("large", state.large);
  $("#large").setAttribute("aria-pressed", String(state.large));
  $("#large").textContent = state.large ? "标准字" : "大字";
}
$("#large").addEventListener("click", () => {
  state.large = !state.large;
  fontSize();
  save();
});
$("#full").addEventListener("click", () => write("asound.home.v1", "full"));
for (const link of document.querySelectorAll("nav a")) {
  link.addEventListener("click", event => {
    event.preventDefault();
    if (link.hash === "#courses" && location.hash !== link.hash) stage = find(state.active).stage;
    go(link.hash);
  });
}
window.addEventListener("popstate", () => render());
window.addEventListener("pagehide", () => player.reset());
window.addEventListener("pageshow", event => {
  if (event.persisted) {
    Object.assign(state, restore(read() || state));
    fontSize();
    render(false);
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) player.stop();
  else countDue();
});
fontSize();
render(false);
write("asound.home.v1", "beginner");
onUpdateStatus(({ state: status, reason }) => {
  const blocked = status === "blocked";
  const note = blocked ? (reason === "practice" ? "请先停止播放和录音。" : "请先关掉其他 ASound 页面。") : "";
  fill($("#update"), note, (blocked || status === "available") && button("更新到新版", "soft", applyUpdate));
});
initUpdates({ canApply: () => !player.busy });
