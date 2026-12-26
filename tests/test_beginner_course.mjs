import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { lessons } from "../app/js/beginner-course.js";
import { phrases } from "../app/js/beginner-progress.js";

test("starter course uses unique, stable lesson keys and short, speakable lines", () => {
  assert.equal(lessons[0].id, "greetings");
  assert.equal(lessons[0].lines[0].en, "Hello.");
  assert.ok(lessons.length >= 24);
  const ids = new Set();
  const sentences = new Set();
  const stages = new Set();
  let previousStage;
  for (const lesson of lessons) {
    const { id, title, scene, stage, lines } = lesson;
    assert.match(id, /^[a-z]+(?:-[a-z]+)*$/);
    assert.ok(!ids.has(id), "progress keys must not collide: " + id);
    ids.add(id);
    for (const label of [title, scene, stage]) assert.match(label, /\p{Script=Han}/u, id);
    if (stage !== previousStage) {
      assert.ok(!stages.has(stage), "keep each stage together: " + stage);
      stages.add(stage);
      previousStage = stage;
    }
    assert.equal(lines.length, 3, id);
    for (const { en, zh, tip } of lines) {
      assert.match(en, /^[A-Z][A-Za-z', ]*[.?!]$/, id);
      assert.ok(!sentences.has(en), "duplicate sentence: " + en);
      sentences.add(en);
      assert.ok(en.split(/\s+/).length <= (stage === lessons[0].stage ? 5 : 9), en);
      assert.match(zh, /\p{Script=Han}/u, en);
      assert.match(tip, /\p{Script=Han}/u, en);
      assert.notEqual(tip, zh, "the hint should add context: " + en);
    }
  }
  assert.ok(stages.size >= 4);
});

test("every listening question has one unambiguous answer and three distinct Chinese choices", () => {
  const positions = [0, 0, 0];
  const lines = lessons.flatMap(lesson => lesson.lines);
  for (const { en, zh, choices } of lines) {
    assert.equal(choices.length, 3, en);
    const normalized = choices.map(c => c.replace(/[\s\p{P}]/gu, ""));
    assert.equal(new Set(normalized).size, 3, en);
    for (const c of choices) {
      assert.match(c, /\p{Script=Han}/u, en);
      assert.equal(c, c.trim(), en);
      assert.ok(c.length <= 20, "keep the options readable at phone widths: " + c);
    }
    assert.equal(choices.filter(c => c === zh).length, 1, en);
    positions[choices.indexOf(zh)]++;
  }
  assert.ok(positions.every(count => count >= lines.length / 5), "vary correct answer positions");
});

test("every sentence has matching normal and slow MP3s, with no stale files", () => {
  const audio = new URL("../app/beginner-audio/", import.meta.url);
  const expected = [];
  for (const lesson of lessons) {
    lesson.lines.forEach((line, i) => {
      const key = lesson.id + "-" + (i + 1);
      const { url, slowUrl } = phrases.get(key);
      assert.equal(url, "beginner-audio/" + key + ".mp3");
      assert.equal(slowUrl, "beginner-audio/" + key + "-slow.mp3");
      for (const filename of [key + ".mp3", key + "-slow.mp3"]) expected.push({ filename, text: line.en });
    });
  }
  assert.deepEqual(readdirSync(audio).filter(name => name.endsWith(".mp3")).sort(),
    expected.map(clip => clip.filename).sort());
  for (const { filename, text } of expected) {
    const bytes = readFileSync(new URL(filename, audio));
    if (filename.endsWith("-slow.mp3")) {
      const normal = readFileSync(new URL(filename.replace("-slow.mp3", ".mp3"), audio));
      assert.ok(!bytes.equals(normal), "slow clip must be a separate reading: " + filename);
    }
    assert.ok(bytes.length > 1024 && bytes.length <= 100_000, "unexpected clip size: " + filename);
    const hasId3 = bytes.toString("ascii", 0, 3) === "ID3";
    const hasMpegFrame = bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
    assert.ok(hasId3 || hasMpegFrame, "invalid MP3 header: " + filename);
    // The recording tool embeds the full English sentence as the track title.
    assert.ok(bytes.includes(text), "regenerate audio after changing the sentence: " + filename);
  }
});
