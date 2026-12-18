import { writeFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { expect, test } from "@playwright/test";
import { POST_TRACE_MS, replay, traceStream, withPhoneTab, type StreamedTraceEvent } from "./phone";
import { pinchJank } from "./recorded-pinch-jank";

// Phone pinch jank (#465, #516): before #468, each settle re-created the stage layer, so every following pinch
// waited on long commits (up to ~1 s) and Chrome dropped about half of its frames on a Redmi Note 9 Pro. Desktop
// Chromium rasters fast enough to hide it (browser/pinch-jank.spec.ts asserts on the cause), so this replays real
// fingers on the phone and asserts on what the user sees: dropped frames and blocked commits while fingers move.
const CATEGORIES = ["benchmark", "blink.user_timing", "cc", "viz", "toplevel", "disabled-by-default-devtools.timeline.frame"];
const COMMIT = "ProxyMain::BeginMainFrame::commit";
const PRESENTED = ["STATE_PRESENTED_ALL", "STATE_PRESENTED_PARTIAL", "STATE_DROPPED"];
// Matches MAX_COMMIT_MS of scripts/android-replay-evidence.mjs: the verdict of `pnpm android:pr` (#516). Baseline
// commits block for 126 to 133 ms on the Redmi Note 9 Pro; main stays at 3 to 5 ms. Dropped frames are reported only.
const MAX_COMMIT_MS = 50;

interface FrameReporter { state?: string }

interface JankMetrics {
  gestures: number;
  frames: number;
  dropped: number;
  droppedRatio: number;
  commits: number;
  worstCommitMs: number;
  perGesture: { durationMs: number; frames: number; dropped: number; worstCommitMs: number }[];
}

/** Frame states and commit times inside the gesture windows marked by the page's touch listener. */
function jankMetrics(events: StreamedTraceEvent[]): JankMetrics {
  const marks = events.filter((event) => event.name === "gesture:start" || event.name === "gesture:end").sort((a, b) => a.ts - b.ts);
  if (marks.length === 0) throw new Error("No gesture marks in the trace");
  const pid = marks[0].pid;
  const windows: [number, number][] = [];
  for (let i = 0; i < marks.length - 1; i++) {
    if (marks[i].name === "gesture:start" && marks[i + 1].name === "gesture:end") windows.push([marks[i].ts, marks[i + 1].ts]);
  }
  const perGesture = windows.map(([start, end]) => {
    const inside = (event: StreamedTraceEvent) => event.pid === pid && event.ts >= start && event.ts <= end;
    const states = events
      .filter((event) => event.name === "PipelineReporter" && event.ph === "b" && inside(event))
      .map((event) => (event.args?.frame_reporter as FrameReporter | undefined)?.state)
      .filter((state): state is string => state !== undefined && PRESENTED.includes(state));
    const commits = events.filter((event) => event.name === COMMIT && event.ph === "X" && inside(event));
    return {
      durationMs: (end - start) / 1e3,
      frames: states.length,
      dropped: states.filter((state) => state === "STATE_DROPPED").length,
      commits: commits.length,
      worstCommitMs: Math.max(0, ...commits.map((event) => (event.dur ?? 0) / 1e3)),
    };
  });
  const frames = perGesture.reduce((sum, gesture) => sum + gesture.frames, 0);
  const dropped = perGesture.reduce((sum, gesture) => sum + gesture.dropped, 0);
  return {
    gestures: windows.length,
    frames,
    dropped,
    droppedRatio: frames ? dropped / frames : 0,
    commits: perGesture.reduce((sum, gesture) => sum + gesture.commits, 0),
    worstCommitMs: Math.max(0, ...perGesture.map((gesture) => gesture.worstCommitMs)),
    perGesture: perGesture.map(({ durationMs, frames, dropped, worstCommitMs }) => ({ durationMs, frames, dropped, worstCommitMs })),
  };
}

test("recorded Android pinches keep their frames and commits", async () => {
  test.setTimeout(180_000);
  const info = test.info();
  const startScale = Number(pinchJank.view.split(",")[2]);
  await withPhoneTab(pinchJank, "pinch-jank", async ({ serial, fingerprint, model, browser, page, cdp, state, phase, remainingMs }) => {
    const before = await phase("readiness", async () => {
      await expect.poll(async () => Math.abs((await state()).scale - startScale)).toBeLessThan(0.005);
      await page.evaluate(() => {
        for (const type of ["touchstart", "touchend", "touchcancel"]) {
          window.addEventListener(type, (event) => {
            const { touches, changedTouches } = event as TouchEvent;
            if (type === "touchstart" && touches.length === changedTouches.length) performance.mark("gesture:start");
            if (type !== "touchstart" && touches.length === 0) performance.mark("gesture:end");
          }, { capture: true, passive: true });
        }
      });
      // Let the initial compositing and raster work settle before starting the capture.
      await delay(1500);
      const settled = await state();
      expect(Math.abs(settled.width - pinchJank.wheel.width)).toBeLessThan(2);
      expect(Math.abs(settled.height - pinchJank.wheel.height)).toBeLessThan(2);
      return settled;
    }, 15_000);

    let elapsed = 0;
    const { dataLossOccurred, events } = await phase("trace", () => traceStream(
      cdp,
      CATEGORIES,
      (event) => event.name === "PipelineReporter" || event.name === COMMIT || event.name.startsWith("gesture:"),
      async () => {
        elapsed = await replay(cdp, pinchJank, { x: before.left - pinchJank.wheel.left, y: before.top - pinchJank.wheel.top });
        // The last touchEnd reaches a busy main thread late: wait for it before closing the trace.
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0))));
      },
    ), remainingMs());
    const after = await phase("after", () => state(), POST_TRACE_MS);
    const metrics = jankMetrics(events);
    const expectedGestures = pinchJank.events.filter(([, type]) => type === "touchEnd").length;
    // Sanitized evidence for `pnpm android:pr` (scripts/android-replay-evidence.mjs): no serial or fingerprint.
    if (process.env.ANDROID_REPLAY_EVIDENCE) {
      writeFileSync(process.env.ANDROID_REPLAY_EVIDENCE, JSON.stringify({
        schemaVersion: 2, check: "pinch-jank", model, chromeMajor: Number.parseInt(browser.version(), 10), durationMs: elapsed,
        beforeScale: before.scale, afterScale: after.scale, dataLossOccurred, expectedGestures,
        gestures: metrics.gestures, frames: metrics.frames, dropped: metrics.dropped, commits: metrics.commits, worstCommitMs: metrics.worstCommitMs,
      }));
    }
    await info.attach("pinch-jank", {
      contentType: "application/json",
      body: JSON.stringify({ serial, fingerprint, chrome: browser.version(), before, after, elapsed, dataLossOccurred, ...metrics }, null, 2),
    });
    expect(dataLossOccurred, "Trace must be complete").toBe(false);
    expect(metrics.gestures, "Invalid replay: every recorded gesture must reach the page").toBe(expectedGestures);
    expect(after.scale, "Invalid replay: the wheel did not zoom out").toBeLessThan(before.scale * 0.6);
    expect(metrics.frames, "Trace must contain frame reports during the gestures").toBeGreaterThan(expectedGestures * 10);
    expect(metrics.worstCommitMs, "Commit blocked during a pinch").toBeLessThan(MAX_COMMIT_MS);
  });
});
