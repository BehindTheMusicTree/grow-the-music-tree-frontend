import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LEGACY_FIXTURE_BASELINES, assertLegacyFixtureMatches, isLegacyBaseline, legacyFixtureRequested, replayEnv } from "./android-replay-fixture.mjs";

const validated = JSON.parse(readFileSync(new URL("../browser/android/physical/validated-devices.json", import.meta.url), "utf8"));
const base = { PATH: "/bin" };
const paths = { dist: "/abs/dist", evidence: "/abs/evidence.json" };

test("pinned legacy pairs are the validated baselines", () => {
  for (const [check, commit] of Object.entries(LEGACY_FIXTURE_BASELINES)) assert.equal(validated.baselines[check].commit, commit);
});

test("a PR replay drops inherited qualification flags", () => {
  const env = replayEnv({ ...base, ANDROID_REPLAY_QUALIFY: "1", ANDROID_REPLAY_LEGACY_BASELINE: "1" }, { check: "missing-tiles", sha: "a".repeat(40), ...paths, qualifying: false });
  assert.equal(env.ANDROID_REPLAY_QUALIFY, undefined);
  assert.equal(env.ANDROID_REPLAY_LEGACY_BASELINE, undefined);
  assert.equal(env.ANDROID_REPLAY_DIST, "/abs/dist");
});

test("qualifying a legacy baseline sets both flags", () => {
  const env = replayEnv(base, { check: "pinch-jank", sha: LEGACY_FIXTURE_BASELINES["pinch-jank"], ...paths, qualifying: true });
  assert.equal(env.ANDROID_REPLAY_QUALIFY, "1");
  assert.equal(env.ANDROID_REPLAY_LEGACY_BASELINE, "1");
});

test("qualifying a modern or mismatched commit never sets the legacy flag", () => {
  const modern = replayEnv(base, { check: "missing-tiles", sha: "b".repeat(40), ...paths, qualifying: true });
  assert.equal(modern.ANDROID_REPLAY_QUALIFY, "1");
  assert.equal(modern.ANDROID_REPLAY_LEGACY_BASELINE, undefined);
  const swapped = replayEnv(base, { check: "missing-tiles", sha: LEGACY_FIXTURE_BASELINES["pinch-jank"], ...paths, qualifying: true });
  assert.equal(swapped.ANDROID_REPLAY_LEGACY_BASELINE, undefined);
  assert.equal(isLegacyBaseline("missing-tiles", LEGACY_FIXTURE_BASELINES["pinch-jank"]), false);
});

test("the spec accepts the legacy flag only while qualifying", () => {
  assert.equal(legacyFixtureRequested({}), false);
  assert.equal(legacyFixtureRequested({ ANDROID_REPLAY_QUALIFY: "1", ANDROID_REPLAY_LEGACY_BASELINE: "1" }), true);
  assert.throws(() => legacyFixtureRequested({ ANDROID_REPLAY_LEGACY_BASELINE: "1" }), /only valid while qualifying/);
  assert.throws(() => legacyFixtureRequested({ ANDROID_REPLAY_QUALIFY: "1", ANDROID_REPLAY_LEGACY_BASELINE: "yes" }), /must be "1"/);
});

test("a legacy baseline whose fixture differs from main is rejected", () => {
  assert.doesNotThrow(() => assertLegacyFixtureMatches("c".repeat(40), "abc", "abc"));
  assert.throws(() => assertLegacyFixtureMatches("c".repeat(40), "abc", "def"), /serves a different fixture than develop/);
});
