// Fixture handling for the physical Android baselines (#475, #516).
//
// The baselines `067dc249` (missing tiles) and `ac3cb0f` (pinch jank) predate #530, which added the `fixture=control`
// marker. Their playground imports `genre-tree.json`, the same data as today's `gesture-control.json`, and never
// exposes `data-pop-core-fixture`. Only these two pinned pairs may skip the marker check, and only while qualifying a
// phone on them. Remove a pair when its baseline is no longer validated.
export const LEGACY_FIXTURE_BASELINES = Object.freeze({
  "missing-tiles": "067dc249e6680f0b62c87aaa587efe157420e682",
  "pinch-jank": "ac3cb0f9333561c0510daea1bf2b054f734e09f1",
});
export const CONTROL_FIXTURE_PATH = "apps/genre-tree-view-playground/src/fixtures/gesture-control.json";
export const LEGACY_FIXTURE_PATH = "apps/playground/src/fixtures/genre-tree.json";

export const isLegacyBaseline = (check, sha) => Object.hasOwn(LEGACY_FIXTURE_BASELINES, check) && LEGACY_FIXTURE_BASELINES[check] === sha;

/** Environment for a spec run: the runner's own flags replace anything inherited, so a PR replay never qualifies. */
export function replayEnv(base, { check, sha, dist, evidence, qualifying }) {
  const env = { ...base, ANDROID_REPLAY_DIST: dist, ANDROID_REPLAY_EVIDENCE: evidence };
  delete env.ANDROID_REPLAY_QUALIFY;
  delete env.ANDROID_REPLAY_LEGACY_BASELINE;
  if (qualifying) {
    env.ANDROID_REPLAY_QUALIFY = "1";
    if (isLegacyBaseline(check, sha)) env.ANDROID_REPLAY_LEGACY_BASELINE = "1";
  }
  return env;
}

/** True when the spec must skip the fixture marker. Only valid together with qualification. */
export function legacyFixtureRequested(env) {
  const legacy = env.ANDROID_REPLAY_LEGACY_BASELINE;
  if (legacy === undefined) return false;
  if (legacy !== "1") throw new Error(`ANDROID_REPLAY_LEGACY_BASELINE must be "1" when set, got ${JSON.stringify(legacy)}`);
  if (env.ANDROID_REPLAY_QUALIFY !== "1") throw new Error("ANDROID_REPLAY_LEGACY_BASELINE is only valid while qualifying (ANDROID_REPLAY_QUALIFY=1)");
  return true;
}

/** Throws unless the legacy baseline serves the control fixture blob that develop serves. */
export function assertLegacyFixtureMatches(commit, legacyBlob, controlBlob) {
  if (legacyBlob !== controlBlob) throw new Error(`${commit.slice(0, 12)} serves a different fixture than develop (${LEGACY_FIXTURE_PATH} is not ${CONTROL_FIXTURE_PATH}); it cannot be qualified`);
}
