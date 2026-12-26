import { lessons } from "./beginner-course.js";

// The saved cursor is independent of review, so a detour never loses a lesson.
export const phrases = new Map();
for (const lesson of lessons) {
  lesson.lines.forEach((line, index) => {
    const key = lesson.id + "-" + (index + 1);
    const base = "beginner-audio/" + key;
    phrases.set(key, { ...line, key, lesson, index, url: base + ".mp3", slowUrl: base + "-slow.mp3" });
  });
}
export const linesOf = lesson => lesson.lines.map((_, i) => phrases.get(lesson.id + "-" + (i + 1)));
export const stages = [...new Set(lessons.map(item => item.stage))];
export const find = id => lessons.find(item => item.id === id);
export function today(date = new Date()) {
  // Count calendar dates instead of 24-hour periods, including across DST.
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
}
const gaps = [1, 3, 7, 14, 30];

export function restore(raw) {
  const active = find(raw?.active) || lessons[0];
  const bounded = (n, max) => Number.isInteger(n) && n >= 0 && n <= max ? n : 0;
  const state = { active: active.id, large: raw?.large === true, steps: {}, done: [], cards: {} };
  for (const lesson of lessons) {
    const completed = Array.isArray(raw?.done) && raw.done.includes(lesson.id);
    if (completed) state.done.push(lesson.id);
    state.steps[lesson.id] = bounded(raw?.steps?.[lesson.id], lesson.lines.length * 2 - (completed ? 0 : 1));
  }
  for (const key of phrases.keys()) {
    const card = raw?.cards?.[key];
    if (!card || typeof card !== "object") continue;
    state.cards[key] = {
      saved: card.saved === true, retry: card.retry === true,
      level: bounded(card.level, gaps.length),
      due: Number.isSafeInteger(card.due) && card.due >= 0 ? card.due : null,
    };
  }
  return state;
}

export function visit(state, lesson, step) {
  state.active = lesson.id;
  state.steps[lesson.id] = step;
  if (step === lesson.lines.length * 2 && !state.done.includes(lesson.id)) state.done.push(lesson.id);
}

export function nextLesson(state) {
  const current = lessons.indexOf(find(state.active));
  return [...lessons.slice(current + 1), ...lessons.slice(0, current + 1)]
    .find(lesson => !state.done.includes(lesson.id));
}

export function savePhrase(state, key) {
  const card = state.cards[key] ||= {};
  card.saved = !card.saved;
  return card.saved;
}

export function answer(state, key, correct, review = false, day = today()) {
  const card = state.cards[key] ||= {};
  if (!correct) {
    Object.assign(card, { retry: true, level: 0, due: day });
    return;
  }
  // Seeing a hint and retrying immediately is not a separate successful review.
  if (card.retry && !review) return;
  if (card.due != null && card.due > day) return;
  card.retry = false;
  card.level = Math.min(gaps.length, (card.level || 0) + 1);
  card.due = day + gaps[card.level - 1];
}

export function dueKeys(state, day = today()) {
  return Object.keys(state.cards).filter(key => {
    const card = state.cards[key];
    return card.retry || (card.due != null && card.due <= day);
  }).sort((a, b) => {
    const x = state.cards[a], y = state.cards[b];
    return Number(!!y.retry) - Number(!!x.retry) || x.due - y.due;
  });
}

export function shuffled(options) {
  const choices = options.slice();
  for (let i = choices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [choices[i], choices[j]] = [choices[j], choices[i]];
  }
  return choices;
}
