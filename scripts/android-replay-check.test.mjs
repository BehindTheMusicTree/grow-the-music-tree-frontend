import assert from "node:assert/strict";
import { test } from "node:test";
import { carriedCheck, carries, decide, entriesFromCompare, publishCheck, routeCheck } from "./android-replay-check.mjs";
import { CHECKS, parseEnvelope } from "./android-replay-evidence.mjs";

const TILES = "missing-tiles";
const JANK = "pinch-jank";

const SHA = "b".repeat(40);
const envelope = (measuredAt, over = {}) => parseEnvelope(JSON.stringify({
  schemaVersion: 2, check: TILES, headSha: SHA, measuredAt, exitCode: 1, model: "Redmi Note 9 Pro", chromeMajor: 131,
  durationMs: 2400, gestures: 3, renderPasses: 36, gesturePasses: [12, 12, 12], total: 1188, peak: 380, lateTotal: 1188, gestureTotals: [396, 396, 396], beforeScale: 1, afterScale: 0.3, dataLossOccurred: false, ...over,
}));
const required = { required: true, reason: "packages/genre-tree-view/src/radial.ts can affect rendering" };
const exempt = { required: false, reason: "documentation only" };

test("a required PR waits for an Android replay", () => {
  const p = routeCheck(null, required, 12, SHA, TILES);
  assert.equal(p.name, CHECKS[TILES].name);
  assert.equal(p.head_sha, SHA);
  assert.equal(p.status, "queued");
  assert.equal(p.conclusion, undefined);
  assert.equal(p.external_id, "waiting");
  assert.match(p.output.summary, /pnpm android:pr 12/);
});
test("an exempt PR succeeds with its reason", () => {
  const p = routeCheck(null, exempt, 12, SHA, TILES);
  assert.equal(p.conclusion, "success");
  assert.equal(p.external_id, "exempt");
  assert.match(p.output.title, /Not required: documentation only/);
});
test("redelivery is idempotent and a measurement is never overwritten by the router", () => {
  assert.equal(routeCheck({ external_id: "waiting" }, required, 12, SHA, TILES), null);
  assert.equal(routeCheck({ external_id: "exempt" }, exempt, 12, SHA, TILES), null);
  assert.equal(routeCheck({ external_id: "measured:2026-12-05T10:00:00.000Z" }, required, 12, SHA, TILES), null);
  assert.equal(routeCheck({ external_id: "measured:2026-12-05T10:00:00.000Z" }, exempt, 12, SHA, TILES), null);
  assert.equal(routeCheck({ external_id: "exempt" }, required, 12, SHA, TILES).status, "queued");
  assert.equal(routeCheck({ external_id: "waiting" }, exempt, 12, SHA, TILES).conclusion, "success");
});
test("each check gets its own name and its own state", () => {
  const p = routeCheck(null, required, 12, SHA, JANK);
  assert.equal(p.name, "Android / pinch jank");
  assert.equal(routeCheck({ name: "Android / pinch jank", external_id: "waiting" }, required, 12, SHA, JANK), null);
});
test("an unknown check run from the same app is replaced", () => {
  assert.equal(routeCheck({ external_id: "" }, required, 12, SHA, TILES).status, "queued");
});
test("PR paths are sanitized before they reach the check output", () => {
  const p = routeCheck(null, { required: true, reason: "a`b\n# x](http://e) can affect rendering" }, 12, SHA, TILES);
  assert.doesNotMatch(p.output.summary, /[`\n]#|\]\(/);
});
test("publication records the measurement and its conclusion", () => {
  const p = publishCheck(null, envelope("2026-12-05T10:00:00.000Z"), "missing_tiles");
  assert.equal(p.name, CHECKS[TILES].name);
  assert.equal(p.status, "completed");
  assert.equal(p.conclusion, "failure");
  assert.equal(p.external_id, "measured:2026-12-05T10:00:00.000Z");
  assert.equal(publishCheck({ external_id: "waiting" }, envelope("2026-12-05T10:00:00.000Z", { exitCode: 0, total: 0, peak: 0 }), "passed").conclusion, "success");
});
test("a late or duplicate publication never replaces a newer measurement", () => {
  const existing = { external_id: "measured:2026-12-05T11:00:00.000Z" };
  assert.equal(publishCheck(existing, envelope("2026-12-05T10:00:00.000Z"), "missing_tiles"), null);
  assert.equal(publishCheck(existing, envelope("2026-12-05T11:00:00.000Z"), "missing_tiles"), null);
  assert.equal(publishCheck(existing, envelope("2026-12-05T12:00:00.000Z"), "missing_tiles").external_id, "measured:2026-12-05T12:00:00.000Z");
});
test("a jank measurement is published under its own check", () => {
  const e = parseEnvelope(JSON.stringify({
    schemaVersion: 2, check: JANK, headSha: SHA, measuredAt: "2026-12-15T10:00:00.000Z", exitCode: 1, model: "Redmi Note 9 Pro",
    chromeMajor: 131, durationMs: 2400, beforeScale: 1, afterScale: 0.3, dataLossOccurred: false,
    expectedGestures: 16, gestures: 16, frames: 400, dropped: 210, commits: 16, worstCommitMs: 133,
  }));
  const p = publishCheck(null, e, "jank");
  assert.equal(p.name, "Android / pinch jank");
  assert.equal(p.conclusion, "failure");
});
test("an invalid outcome is never published", () => {
  assert.throws(() => publishCheck(null, envelope("2026-12-05T10:00:00.000Z"), "invalid"));
});

test("compare files become name-status entries, with renames split and unknown statuses marked", () => {
  assert.deepEqual(
    entriesFromCompare([
      { status: "modified", filename: "a" },
      { status: "renamed", filename: "docs/b.md", previous_filename: "scripts/b.mjs" },
      { status: "removed", filename: "c" },
      { status: "mystery", filename: "d" },
    ]),
    [["M", "a"], ["D", "scripts/b.mjs"], ["A", "docs/b.md"], ["D", "c"], ["?", "d"]],
  );
});

const BEFORE = "a".repeat(40);
const measured = (conclusion) => ({
  external_id: "measured:2026-12-05T10:00:00.000Z", conclusion, completed_at: "2026-12-05T10:01:00Z", output: { title: "T", summary: "S" },
});

test("a measurement is carried to the new head with its result and its date", () => {
  for (const conclusion of ["success", "failure"]) {
    const p = carriedCheck(measured(conclusion), BEFORE, SHA, TILES);
    assert.equal(p.head_sha, SHA);
    assert.equal(p.conclusion, conclusion);
    assert.equal(p.external_id, "measured:2026-12-05T10:00:00.000Z");
    assert.match(p.output.summary, /^Carried over from a{12}/);
  }
});
test("only a measurement is carried", () => {
  assert.equal(carriedCheck(null, BEFORE, SHA, TILES), null);
  assert.equal(carriedCheck({ external_id: "waiting" }, BEFORE, SHA, TILES), null);
  assert.equal(carriedCheck({ external_id: "exempt", conclusion: "success" }, BEFORE, SHA, TILES), null);
});
test("nothing is carried across a force-push or a change the playground builds", () => {
  assert.equal(carries({ required: false, mergeBase: BEFORE }, BEFORE), true);
  assert.equal(carries({ required: false, mergeBase: "c".repeat(40) }, BEFORE), false);
  assert.equal(carries({ required: true, mergeBase: BEFORE }, BEFORE), false);
});

test("a comparison of 100 to 299 files is classified from its only page of files", async (t) => {
  process.env.GITHUB_REPOSITORY = "o/r";
  process.env.ANDROID_REPLAY_TOKEN = "t";
  t.after(() => {
    delete process.env.GITHUB_REPOSITORY;
    delete process.env.ANDROID_REPLAY_TOKEN;
  });
  const files = Array.from({ length: 150 }, (_, i) => ({ status: "modified", filename: `docs/${i}.md` }));
  const fetchMock = t.mock.method(globalThis, "fetch", async () => Response.json({ merge_base_commit: { sha: SHA }, files }));

  const decision = await decide("a".repeat(40), SHA);

  assert.equal(decision.required, false);
  assert.equal(decision.mergeBase, SHA);
  assert.equal(fetchMock.mock.callCount(), 1);
});
