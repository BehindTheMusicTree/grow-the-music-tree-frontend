// Validate the sanitized result of a physical Android replay and derive its outcome (#475, #516).
//
// Each physical check (`CHECKS`) has its own spec, its own whitelisted fields, its own outcome rules and its own
// validated baseline. The envelope is whitelisted field by field: the raw Playwright attachment holds the phone's
// serial number and build fingerprint, which must never reach GitHub. The outcome is recomputed here from the
// counts and the command's exit code, never taken from the reporter, so a crash, a truncated trace or a replay
// that did not zoom out can never become a pass.
import { readFileSync } from "node:fs";
import { TILE_GESTURES, withinTileBudget } from "./android-replay-tiles.mjs";

export const VALIDATED = JSON.parse(readFileSync(new URL("../browser/android/physical/validated-devices.json", import.meta.url), "utf8"));
// Matches the zoom-out assertion of browser/android/physical/pinch-missing-tiles.spec.ts.
export const MIN_ZOOM_OUT = 0.4;
// Matches the zoom-out assertion of browser/android/physical/pinch-jank.spec.ts.
export const MIN_JANK_ZOOM_OUT = 0.6;
// Matches MAX_COMMIT_MS of browser/android/physical/pinch-jank.spec.ts.
export const MAX_COMMIT_MS = 50;
const MAX_BYTES = 4096;

const int = (v) => Number.isSafeInteger(v) && v >= 0;
const perGesture = (v) => Array.isArray(v) && v.length === TILE_GESTURES && v.every(int);
const positive = (v) => typeof v === "number" && Number.isFinite(v) && v > 0;
const millis = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 600_000;

const COMMON = {
  schemaVersion: (v) => v === 2,
  check: (v) => typeof v === "string" && Object.hasOwn(CHECKS, v),
  headSha: (v) => typeof v === "string" && /^[0-9a-f]{40}$/.test(v),
  measuredAt: (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(v) && !Number.isNaN(Date.parse(v)),
  exitCode: (v) => Number.isSafeInteger(v),
  model: (v) => typeof v === "string" && /^[A-Za-z0-9 ._-]{1,64}$/.test(v),
  chromeMajor: (v) => int(v) && v > 0 && v < 10_000,
  durationMs: (v) => positive(v) && v < 600_000,
  beforeScale: positive,
  afterScale: positive,
  dataLossOccurred: (v) => typeof v === "boolean",
};

const invalid = (reason) => ({ outcome: "invalid", reason });
const percent = (e) => (e.frames === 0 ? 0 : Math.round((e.dropped / e.frames) * 100));

export const CHECKS = {
  "missing-tiles": {
    name: "Android / missing tiles",
    spec: "browser/android/physical/pinch-missing-tiles.spec.ts",
    issue: 475,
    failure: "missing_tiles",
    fields: {
      gestures: int,
      renderPasses: int,
      total: int,
      peak: int,
      lateTotal: int,
      gesturePasses: perGesture,
      gestureTotals: perGesture,
    },
    baselineValue: (e) => e.peak,
    describe: (e) => `total ${e.total}, peak ${e.peak}, after the first pass ${e.lateTotal}`,
    outcome(e) {
      if (!(e.afterScale < e.beforeScale * MIN_ZOOM_OUT)) return invalid("the replay did not zoom out");
      if (e.gestures !== TILE_GESTURES) return invalid("incomplete batch of gestures");
      if (e.gesturePasses.includes(0)) return invalid("no render passes in a trace");
      const sumOf = (counts) => counts.reduce((sum, count) => sum + count, 0);
      if (sumOf(e.gesturePasses) !== e.renderPasses) return invalid("inconsistent render pass counts");
      if (e.peak > e.total || e.lateTotal > e.total || sumOf(e.gestureTotals) !== e.total || (e.peak === 0) !== (e.total === 0)) return invalid("inconsistent tile counts");
      if (withinTileBudget(e)) return e.exitCode === 0 ? { outcome: "passed", reason: e.total === 0 ? "no missing tiles" : "one tolerated first-pass tile" } : invalid(`command failed (exit ${e.exitCode})`);
      return e.exitCode !== 0 ? { outcome: "missing_tiles", reason: "missing tiles" } : invalid("missing tiles but the command succeeded");
    },
    report(e, outcome) {
      const summary = [
        `Gestures: ${e.gestures}; render passes: ${e.renderPasses}; missing tiles: total ${e.total}, peak ${e.peak}`,
        `Per gesture: ${e.gestureTotals.join(", ")}; after the first pass: ${e.lateTotal}`,
      ].join("\n\n");
      return outcome === "passed"
        ? { conclusion: "success", title: e.total === 0 ? `No missing tiles on ${e.model}` : `One tolerated first-pass tile on ${e.model}`, summary }
        : { conclusion: "failure", title: `Missing tiles on ${e.model} (peak ${e.peak})`, summary };
    },
  },
  "pinch-jank": {
    name: "Android / pinch jank",
    spec: "browser/android/physical/pinch-jank.spec.ts",
    issue: 465,
    failure: "jank",
    fields: {
      expectedGestures: (v) => int(v) && v > 0,
      gestures: int,
      frames: int,
      dropped: int,
      commits: int,
      worstCommitMs: millis,
    },
    baselineValue: (e) => e.worstCommitMs,
    describe: (e) => `worst commit ${Math.round(e.worstCommitMs)} ms, dropped ${e.dropped} of ${e.frames} frames`,
    outcome(e) {
      if (e.gestures !== e.expectedGestures) return invalid("not every recorded gesture reached the page");
      if (!(e.afterScale < e.beforeScale * MIN_JANK_ZOOM_OUT)) return invalid("the replay did not zoom out");
      if (e.frames <= e.expectedGestures * 10) return invalid("no frame reports during the gestures");
      if (e.dropped > e.frames) return invalid("inconsistent frame counts");
      if (e.commits === 0) return invalid("no commits during the gestures");
      if (e.worstCommitMs < MAX_COMMIT_MS) return e.exitCode === 0 ? { outcome: "passed", reason: "no blocked commit" } : invalid(`command failed (exit ${e.exitCode})`);
      return e.exitCode !== 0 ? { outcome: "jank", reason: "blocked commits" } : invalid("blocked commits but the command succeeded");
    },
    report(e, outcome) {
      const summary = [
        `Gestures: ${e.gestures} of ${e.expectedGestures}; frames: ${e.frames}, dropped ${e.dropped} (${percent(e)} %, reported only)`,
        `Commits: ${e.commits}, worst ${Math.round(e.worstCommitMs)} ms (limit ${MAX_COMMIT_MS} ms)`,
      ].join("\n\n");
      return outcome === "passed"
        ? { conclusion: "success", title: `No pinch jank on ${e.model}`, summary }
        : { conclusion: "failure", title: `Pinch jank on ${e.model} (worst commit ${Math.round(e.worstCommitMs)} ms)`, summary };
    },
  },
};

/** Validated phones for one check; `qualifying` callers ignore this list. */
export function validatedModels(check) {
  return new Set(VALIDATED.devices.filter((device) => device.checks?.[check]).map((device) => device.model));
}

/** Parse and whitelist an envelope; throws on any unexpected, missing or ill-typed field. */
export function parseEnvelope(text) {
  if (typeof text !== "string" || Buffer.byteLength(text) > MAX_BYTES) throw new Error("evidence missing or too large");
  const raw = JSON.parse(text);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("evidence must be an object");
  if (!(typeof raw.check === "string" && Object.hasOwn(CHECKS, raw.check))) throw new Error(`unknown check ${String(raw.check)}`);
  const fields = { ...COMMON, ...CHECKS[raw.check].fields };
  for (const key of Object.keys(raw)) if (!(key in fields)) throw new Error(`unexpected field ${key}`);
  const envelope = {};
  for (const [key, valid] of Object.entries(fields)) {
    if (!valid(raw[key])) throw new Error(`invalid or missing ${key}`);
    envelope[key] = raw[key];
  }
  return envelope;
}

/** `qualifying` measures a phone that is not validated yet, on the baseline only; it is never published. */
export function outcomeOf(e, { qualifying = false } = {}) {
  if (!qualifying && !validatedModels(e.check).has(e.model)) return invalid(`${e.model} is not a validated phone for ${CHECKS[e.check].name}`);
  if (e.dataLossOccurred) return invalid("incomplete trace");
  return CHECKS[e.check].outcome(e);
}

/** Check-run conclusion and text for a publishable outcome, built from whitelisted values only. */
export function report(e, outcome) {
  const check = CHECKS[e.check];
  if (outcome !== "passed" && outcome !== check.failure) throw new Error(`outcome ${outcome} is not publishable`);
  const head = [
    `Commit: \`${e.headSha}\``,
    `Measured: ${e.measuredAt} on ${e.model}, Chrome ${e.chromeMajor}`,
  ];
  const tail = `Scale ${e.beforeScale.toFixed(3)} → ${e.afterScale.toFixed(3)} in ${Math.round(e.durationMs)} ms`;
  const result = check.report(e, outcome);
  return { ...result, summary: [...head, result.summary, tail].join("\n\n") };
}
