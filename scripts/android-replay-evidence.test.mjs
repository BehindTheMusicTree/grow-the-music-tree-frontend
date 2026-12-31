import assert from "node:assert/strict";
import { test } from "node:test";
import { CHECKS, VALIDATED, MAX_COMMIT_MS, outcomeOf, parseEnvelope, report, validatedModels } from "./android-replay-evidence.mjs";
import { summarizeTileBatch } from "./android-replay-tiles.mjs";

const SHA = "a".repeat(40);
const common = {
  schemaVersion: 2, headSha: SHA, measuredAt: "2026-12-05T10:00:00.000Z", exitCode: 0,
  model: "Redmi Note 9 Pro", chromeMajor: 131, durationMs: 2400,
  beforeScale: 1, afterScale: 0.3, dataLossOccurred: false,
};
const tiles = { ...common, check: "missing-tiles", gestures: 3, renderPasses: 36, gesturePasses: [12, 12, 12], total: 0, peak: 0, lateTotal: 0, gestureTotals: [0, 0, 0] };
const red = { ...tiles, exitCode: 1, total: 1188, peak: 380, lateTotal: 1188, gestureTotals: [396, 396, 396] };
const jank = {
  ...common, check: "pinch-jank", expectedGestures: 16, gestures: 16, frames: 400, dropped: 40,
  commits: 16, worstCommitMs: 4,
};
const slow = { ...jank, exitCode: 1, worstCommitMs: 133, dropped: 210 };
const env = (over = {}) => parseEnvelope(JSON.stringify({ ...tiles, ...over }));
const jankEnv = (over = {}) => parseEnvelope(JSON.stringify({ ...jank, ...over }));

test("a clean measurement on a validated phone passes", () => {
  assert.equal(outcomeOf(env()).outcome, "passed");
  assert.equal(outcomeOf(jankEnv()).outcome, "passed");
});
test("a valid measurement with missing tiles fails", () => {
  assert.equal(outcomeOf(parseEnvelope(JSON.stringify(red))).outcome, "missing_tiles");
});
test("a valid measurement with blocked commits is jank", () => {
  assert.equal(outcomeOf(parseEnvelope(JSON.stringify(slow))).outcome, "jank");
});
test("nothing turns into a pass without a complete, real measurement", () => {
  for (const over of [
    { exitCode: 1 },                 // command failed although counts are zero
    { renderPasses: 0 },             // no render passes in the trace
    { dataLossOccurred: true },      // truncated trace
    { afterScale: 0.9 },             // the wheel did not zoom out
    { model: "Pixel 8" },            // phone not validated for this check
    { total: 1 },                    // inconsistent counts
    { gestures: 2 },                 // incomplete batch
    { gesturePasses: [24, 12, 0] },  // a gesture without render passes
    { renderPasses: 35 },            // pass counts disagree
  ]) assert.equal(outcomeOf(env(over)).outcome, "invalid", JSON.stringify(over));
});
test("missing tiles need a failed command and consistent counts", () => {
  assert.equal(outcomeOf(env({ ...red, exitCode: 0 })).outcome, "invalid");
  assert.equal(outcomeOf(env({ ...red, total: 10, peak: 380 })).outcome, "invalid");
  assert.equal(outcomeOf(env({ ...red, renderPasses: 0, gesturePasses: [0, 0, 0] })).outcome, "invalid");
  assert.equal(outcomeOf(env({ ...red, gesturePasses: [24, 12, 0] })).outcome, "invalid");
});
test("one first-pass tile fails, as does any other count", () => {
  const one = { total: 1, peak: 1, gestureTotals: [0, 1, 0] };
  assert.equal(outcomeOf(env({ ...one, exitCode: 1 })).outcome, "missing_tiles");
  assert.equal(outcomeOf(env(one)).outcome, "invalid");
  for (const over of [
    { ...one, lateTotal: 1 },                                      // after the first pass
    { total: 2, peak: 2, gestureTotals: [2, 0, 0] },               // larger peak
    { total: 2, peak: 1, gestureTotals: [1, 1, 0] },               // recurrence
  ]) assert.equal(outcomeOf(env({ ...over, exitCode: 1 })).outcome, "missing_tiles", JSON.stringify(over));
});
test("the batch the spec writes is evidence the publisher accepts", () => {
  assert.equal(outcomeOf(env(summarizeTileBatch([[0, 0], [0], [0, 0]]))).outcome, "passed");
  assert.equal(outcomeOf(env({ ...summarizeTileBatch([[1, 0], [0], [0, 0]]), exitCode: 1 })).outcome, "missing_tiles");
  assert.equal(outcomeOf(env({ ...summarizeTileBatch([[1, 0], [1], []]), exitCode: 1 })).outcome, "invalid");
});
test("pinch jank needs every gesture, frame reports and a real zoom-out", () => {
  for (const over of [
    { gestures: 15 },
    { frames: 160 },
    { dropped: 401 },
    { commits: 0 },
    { afterScale: 0.7 },
  ]) assert.equal(outcomeOf(jankEnv(over)).outcome, "invalid", JSON.stringify(over));
});
test("blocked commits need a failed command, and a failed command with fast commits is invalid", () => {
  assert.equal(outcomeOf(jankEnv({ ...slow, exitCode: 0 })).outcome, "invalid");
  assert.equal(outcomeOf(jankEnv({ exitCode: 1 })).outcome, "invalid");
  assert.equal(outcomeOf(jankEnv({ exitCode: 0, worstCommitMs: MAX_COMMIT_MS - 1 })).outcome, "passed");
  assert.equal(outcomeOf(jankEnv({ exitCode: 0, worstCommitMs: MAX_COMMIT_MS })).outcome, "invalid");
});
test("the envelope rejects unknown, missing or ill-typed fields", () => {
  assert.throws(() => parseEnvelope("{not json"));
  assert.throws(() => parseEnvelope(JSON.stringify({ ...tiles, serial: "abc123" })), /unexpected field serial/);
  assert.throws(() => parseEnvelope(JSON.stringify({ ...tiles, worstCommitMs: 4 })), /unexpected field worstCommitMs/);
  assert.throws(() => parseEnvelope(JSON.stringify({ ...jank, peak: 0 })), /unexpected field peak/);
  assert.throws(() => parseEnvelope(JSON.stringify({ ...tiles, check: "unknown" })), /unknown check/);
  assert.throws(() => parseEnvelope(JSON.stringify({ ...tiles, check: "constructor" })), /unknown check/);
  const { peak: _peak, ...noPeak } = tiles;
  assert.throws(() => parseEnvelope(JSON.stringify(noPeak)), /peak/);
  assert.throws(() => env({ headSha: "abc" }), /headSha/);
  assert.throws(() => env({ schemaVersion: 1 }), /schemaVersion/);
  assert.throws(() => env({ total: -1 }), /total/);
  assert.throws(() => env({ total: 1.5 }), /total/);
  assert.throws(() => env({ gestureTotals: [0, 0] }), /gestureTotals/);
  assert.throws(() => env({ gesturePasses: [12, 24] }), /gesturePasses/);
  assert.throws(() => env({ gestureTotals: [0, 0, "serial"] }), /gestureTotals/);
  assert.throws(() => jankEnv({ worstCommitMs: -1 }), /worstCommitMs/);
  assert.throws(() => jankEnv({ expectedGestures: 0, gestures: 0 }), /expectedGestures/);
  assert.throws(() => env({ measuredAt: "yesterday" }), /measuredAt/);
  assert.throws(() => env({ model: "x".repeat(65) }), /model/);
  assert.throws(() => env({ model: "Redmi\n# injected" }), /model/);
  assert.throws(() => parseEnvelope("x".repeat(4097)), /too large/);
});
test("the report only quotes whitelisted values", () => {
  const r = report(parseEnvelope(JSON.stringify(red)), "missing_tiles");
  assert.equal(r.conclusion, "failure");
  assert.match(r.title, /380/);
  assert.match(r.summary, /396, 396, 396/);
  assert.equal(report(env(), "passed").conclusion, "success");
  assert.throws(() => report(env(), "invalid"));
  const j = report(parseEnvelope(JSON.stringify(slow)), "jank");
  assert.equal(j.conclusion, "failure");
  assert.match(j.title, /133 ms/);
  assert.equal(report(jankEnv(), "passed").title, "No pinch jank on Redmi Note 9 Pro");
  assert.throws(() => report(jankEnv(), "missing_tiles"));
});
test("a phone that is not validated is measured only when qualifying", () => {
  const pixel = env({ ...red, model: "Pixel 8" });
  assert.equal(outcomeOf(pixel).outcome, "invalid");
  assert.equal(outcomeOf(pixel, { qualifying: true }).outcome, "missing_tiles");
  assert.equal(outcomeOf(env({ model: "Pixel 8" }), { qualifying: true }).outcome, "passed");
  assert.equal(outcomeOf(env({ model: "Pixel 8", renderPasses: 0 }), { qualifying: true }).outcome, "invalid");
});
test("validation is per check", () => {
  assert.ok(validatedModels("missing-tiles").has("Redmi Note 9 Pro"));
  assert.ok(validatedModels("pinch-jank").has("Redmi Note 9 Pro"));
  assert.equal(validatedModels("pinch-jank").has("Pixel 8"), false);
  assert.equal(outcomeOf(jankEnv({ model: "Pixel 8" })).outcome, "invalid");
});
test("the validated list names its baselines and the Redmi", () => {
  for (const [check, baseline] of Object.entries(VALIDATED.baselines)) {
    assert.ok(Object.hasOwn(CHECKS, check), check);
    assert.match(baseline.commit, /^[0-9a-f]{40}$/);
    assert.ok(baseline.runs >= 1);
  }
  const redmi = VALIDATED.devices.find((d) => d.model === "Redmi Note 9 Pro");
  assert.ok(redmi);
  for (const [check, entry] of Object.entries(redmi.checks)) {
    assert.ok(Object.hasOwn(CHECKS, check), check);
    assert.equal(entry.baseline.length, VALIDATED.baselines[check].runs, check);
  }
  assert.ok(redmi.checks["missing-tiles"].baseline.every((peak) => peak > 0));
  assert.ok(redmi.checks["pinch-jank"].baseline.every((ms) => ms >= MAX_COMMIT_MS));
});
