import { writeFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { expect, test } from "@playwright/test";
import { summarizeTileBatch, TILE_GESTURES, withinTileBudget } from "../../../scripts/android-replay-tiles.mjs";
import { POST_TRACE_MS, replay, traceStream, withPhoneTab } from "./phone";
import { pinch } from "./recorded-pinch";

const GESTURE_TIMEOUT_MS = 60_000;

/** Replays the pinch once in a fresh tab and returns the missing tiles of each render pass. */
async function measureGesture(gesture: number) {
  const info = test.info();
  let measured;
  await withPhoneTab(pinch, "missing-tiles", async ({ serial, fingerprint, model, browser, page, cdp, state, phase, remainingMs }) => {
    const before = await phase("readiness", async () => {
      await expect.poll(async () => Math.abs((await state()).scale - pinch.stage.scale)).toBeLessThan(0.005);
      // Let the initial compositing and raster work settle before starting the capture.
      await delay(1500);
      const settled = await state();
      expect(Math.abs(settled.width - pinch.wheel.width)).toBeLessThan(2);
      expect(Math.abs(settled.height - pinch.wheel.height)).toBeLessThan(2);
      expect(Math.hypot(settled.x - pinch.stage.x, settled.y - pinch.stage.y)).toBeLessThan(12);
      return settled;
    }, 15_000);

    let elapsed = 0;
    const { dataLossOccurred, events } = await phase("trace", () => traceStream(
      cdp,
      ["benchmark", "blink.user_timing"],
      (event) => event.name === "LayerTreeHostImpl::CalculateRenderPasses" || event.name.startsWith("replay:"),
      async () => {
        await page.evaluate(() => performance.mark("replay:start"));
        elapsed = await replay(cdp, pinch, { x: before.left - pinch.wheel.left, y: before.top - pinch.wheel.top });
        await page.evaluate(() => performance.mark("replay:end"));
      },
    ), remainingMs());
    const after = await phase("after", () => state(), POST_TRACE_MS);
    const start = events.find((event) => event.name === "replay:start");
    const end = events.find((event) => event.name === "replay:end");
    if (!start || !end || start.pid !== end.pid || start.ts >= end.ts) throw new Error("Missing or inconsistent renderer trace markers");
    const missing = events
      .filter((event) => event.pid === start.pid && event.ts >= start.ts && event.ts <= end.ts)
      .sort((a, b) => a.ts - b.ts)
      .map((event) => event.args?.["missing tiles"])
      .filter((count): count is number => typeof count === "number" && Number.isFinite(count));
    measured = { serial, fingerprint, model, chrome: browser.version(), before, after, elapsed, dataLossOccurred, missing };
    await info.attach(`pinch-tile-counts-${gesture}`, { contentType: "application/json", body: JSON.stringify(measured, null, 2) });
    // Printed so that an interrupted batch still shows what its completed gestures measured.
    console.info(`Gesture ${gesture}/${TILE_GESTURES}: missing tiles per render pass ${missing.join(",")}`);
  }, GESTURE_TIMEOUT_MS);
  return measured!;
}

test("a recorded Android zoom-out paints without missing tiles", async () => {
  test.setTimeout(TILE_GESTURES * GESTURE_TIMEOUT_MS);
  const gestures: Awaited<ReturnType<typeof measureGesture>>[] = [];
  for (let gesture = 1; gesture <= TILE_GESTURES; gesture++) gestures.push(await measureGesture(gesture));

  const batch = summarizeTileBatch(gestures.map((gesture) => gesture.missing));
  const zoom = (gesture: (typeof gestures)[number]) => gesture.after.scale / gesture.before.scale;
  const weakest = gestures.reduce((worst, gesture) => (zoom(gesture) > zoom(worst) ? gesture : worst));
  const dataLossOccurred = gestures.some((gesture) => gesture.dataLossOccurred);
  // Sanitized evidence for `pnpm android:pr` (scripts/android-replay-evidence.mjs): no serial or fingerprint.
  if (process.env.ANDROID_REPLAY_EVIDENCE) {
    writeFileSync(process.env.ANDROID_REPLAY_EVIDENCE, JSON.stringify({
      schemaVersion: 2, check: "missing-tiles", model: weakest.model, chromeMajor: Number.parseInt(weakest.chrome, 10),
      durationMs: weakest.elapsed, ...batch, beforeScale: weakest.before.scale, afterScale: weakest.after.scale, dataLossOccurred,
    }));
  }
  expect(dataLossOccurred, "Trace must be complete").toBe(false);
  expect(weakest.after.scale, "Invalid replay: the wheel did not zoom out").toBeLessThan(weakest.before.scale * 0.4);
  expect(gestures.every((gesture) => gesture.missing.length > 0), "Every trace must contain render passes with tile counts").toBe(true);
  expect(withinTileBudget(batch), `Missing tiles during the pinches (per gesture: ${batch.gestureTotals.join(", ")}; after the first pass: ${batch.lateTotal})`).toBe(true);
});
