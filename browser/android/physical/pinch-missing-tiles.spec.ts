import { writeFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { expect, test } from "@playwright/test";
import { POST_TRACE_MS, replay, withPhoneTab } from "./phone";
import { pinch } from "./recorded-pinch";

interface TraceEvent {
  name: string;
  pid: number;
  ts: number;
  args?: { "missing tiles"?: number };
}

test("a recorded Android zoom-out paints without missing tiles", async () => {
  const info = test.info();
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

    const events: TraceEvent[] = [];
    cdp.on("Tracing.dataCollected", ({ value }: { value: TraceEvent[] }) => {
      for (const event of value) {
        if (event.name === "LayerTreeHostImpl::CalculateRenderPasses" || event.name.startsWith("replay:")) events.push(event);
      }
    });
    const complete = new Promise<{ dataLossOccurred: boolean }>((resolve) => cdp.once("Tracing.tracingComplete", resolve));
    let elapsed = 0;
    // Every CDP call of the capture sits inside the phase: a stalled connection then fails by name, and cleanup never awaits it.
    const dataLossOccurred = await phase("trace", async () => {
      await cdp.send("Tracing.start", { categories: "-*,benchmark,blink.user_timing", transferMode: "ReportEvents" });
      try {
        await page.evaluate(() => performance.mark("replay:start"));
        elapsed = await replay(cdp, pinch, { x: before.left - pinch.wheel.left, y: before.top - pinch.wheel.top });
        await page.evaluate(() => performance.mark("replay:end"));
      } finally {
        await cdp.send("Tracing.end");
      }
      return (await complete).dataLossOccurred;
    }, remainingMs());
    const after = await phase("after", () => state(), POST_TRACE_MS);
    const start = events.find((event) => event.name === "replay:start");
    const end = events.find((event) => event.name === "replay:end");
    if (!start || !end || start.pid !== end.pid || start.ts >= end.ts) throw new Error("Missing or inconsistent renderer trace markers");
    const passes = events.filter((event) => event.pid === start.pid && event.ts >= start.ts && event.ts <= end.ts && Number.isFinite(event.args?.["missing tiles"]));
    const missing = passes.map((event) => event.args!["missing tiles"]!);
    const total = missing.reduce((sum, count) => sum + count, 0);
    const peak = Math.max(0, ...missing);
    await info.attach("pinch-tile-counts", {
      contentType: "application/json",
      body: JSON.stringify({ serial, fingerprint, chrome: browser.version(), before, after, elapsed, dataLossOccurred, missing, total, peak }, null, 2),
    });
    // Sanitized evidence for `pnpm android:pr` (scripts/android-replay-evidence.mjs): no serial or fingerprint.
    if (process.env.ANDROID_REPLAY_EVIDENCE) {
      writeFileSync(process.env.ANDROID_REPLAY_EVIDENCE, JSON.stringify({
        schemaVersion: 2, check: "missing-tiles", model, chromeMajor: Number.parseInt(browser.version(), 10), durationMs: elapsed,
        renderPasses: missing.length, total, peak, beforeScale: before.scale, afterScale: after.scale, dataLossOccurred,
      }));
    }
    expect(dataLossOccurred, "Trace must be complete").toBe(false);
    expect(after.scale, "Invalid replay: the wheel did not zoom out").toBeLessThan(before.scale * 0.4);
    expect(missing.length, "Trace must contain render passes with tile counts").toBeGreaterThan(0);
    expect(peak, `Missing tiles during the pinch (${total} across ${missing.filter(Boolean).length} render passes)`).toBe(0);
  });
});
