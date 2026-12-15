import test from "node:test";
import assert from "node:assert/strict";
import "../extension/skip-rules.js";

const { classifySkip } = globalThis.SkipSenpaiRules;

test("English buttons work by their text alone", () => {
  assert.equal(classifySkip("Skip Intro", false, null), "intro");
  assert.equal(classifySkip("SKIP RECAP", false, null), "recap");
  assert.equal(classifySkip("Skip Credits", false, null), "credits");
  assert.equal(classifySkip("Skip Ending", false, null), "credits");
  assert.equal(classifySkip("Skip OP", false, null), "intro");
});

test("other languages work through Crunchyroll's skip icon", () => {
  const cases = {
    "Intro überspringen": "intro",
    "Rückblick überspringen": "recap",
    "Abspann überspringen": "credits",
    "Passer le générique": "intro",
    "Passer le générique de fin": "credits",
    "Passer le résumé": "recap",
    "Saltar introducción": "intro",
    "Saltar resumen": "recap",
    "Pular abertura": "intro",
    "Pular créditos": "credits",
    "Пропустить вступление": "intro",
    "Пропустить титры": "credits",
  };
  for (const [label, kind] of Object.entries(cases)) {
    assert.equal(classifySkip(label, true, 0.5), kind, label);
    assert.equal(classifySkip(label, false, 0.5), null, `${label} without the icon`);
  }
});

test("an unknown language falls back to the position in the video", () => {
  assert.equal(classifySkip("تخطي", true, 0.05), "intro");
  assert.equal(classifySkip("تخطي", true, 0.95), "credits");
  assert.equal(classifySkip("تخطي", true, null), null);
});

test("unrelated controls are left alone", () => {
  assert.equal(classifySkip("Skip forward 10 seconds", false, 0.1), null);
  assert.equal(classifySkip("Skip to main content", false, 0.1), null);
  assert.equal(classifySkip("Introduction", false, 0.1), null);
  assert.equal(classifySkip("Skip Preview", true, 0.99), "preview");
  assert.equal(classifySkip("Skip intro " + "x".repeat(80), false, 0.1), null);
});
