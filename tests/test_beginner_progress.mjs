import test from "node:test";
import assert from "node:assert/strict";
import { lessons } from "../app/js/beginner-course.js";
import { today, restore, visit, nextLesson, savePhrase, answer, dueKeys, linesOf } from "../app/js/beginner-progress.js";

const [one, two] = lessons;
const [a,b,c] = linesOf(one).map(line => line.key);
test("malformed or old saves cannot hide lessons or inject stray text", () => {
  for (const raw of [null, 23, "", {}, {active: "constructor", steps:{greetings:6}, done:["fake"], cards:{extra:{retry:true}}}]) {
    const state = restore(raw);
    assert.equal(state.active, one.id);
    assert.equal(state.steps[one.id], 0);
    assert.deepEqual(dueKeys(state), []);
    assert.deepEqual(state.done, []);
  }
});
test("resume each lesson independently and fill gaps after finishing the last lesson", () => {
  const state = restore();
  visit(state, one, 4);
  visit(state, two, 2);
  const restored = restore(JSON.parse(JSON.stringify(state)));
  assert.equal(restored.active, two.id);
  assert.equal(restored.steps[one.id], 4);
  for (const lesson of lessons.slice(1)) visit(restored, lesson, 6);
  assert.equal(nextLesson(restored), one);
  visit(restored, one, 6);
  visit(restored, one, 6);
  assert.equal(restored.done.length, lessons.length);
  assert.equal(nextLesson(restored), undefined);
});
test("saved and due sentences are independent and missed items come first", () => {
  const s = restore();
  savePhrase(s, c);
  answer(s, a, true, false, 10);
  answer(s, b, false, false, 11);
  answer(s, b, true, false, 11);
  assert.deepEqual(dueKeys(s, 11), [b, a]);
  assert.deepEqual(dueKeys(restore(s), 11), [b, a]);
  savePhrase(s, b);
  answer(s, b, true, true, 11);
  assert.deepEqual(dueKeys(s, 11), [a]);
  assert.equal(s.cards[b].saved, true);
  assert.equal(savePhrase(s, b), false);
  assert.deepEqual(dueKeys(s, 12), [a,b]);
});
test("repeated taps never extend the interval and a lapse restarts the schedule", () => {
  const state = restore();
  let day = 900;
  for (const gap of [1,3,7,14,30,30]) {
    answer(state, a, true, true, day);
    answer(state, a, true, true, day);
    day += gap;
    assert.deepEqual(dueKeys(state, day - 1), []);
    assert.deepEqual(dueKeys(state, day), [a]);
  }
  answer(state, a, false, true, day);
  answer(state, a, true, true, day);
  assert.deepEqual(dueKeys(state, day + 1), [a]);
  assert.equal(today(new Date(2026, 0, 1, 0)) - today(new Date(2025, 11, 31, 23, 59)), 1);
});
