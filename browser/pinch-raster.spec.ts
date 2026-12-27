import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { openControl } from "./control-fixture";

import { background, frame, matrix, touch, viewportSelector } from "./gesture-geometry";

interface TraceEvent {
  name: string;
  ph: string;
  ts: number;
  dur?: number;
  id?: string;
  id2?: { local?: string };
  args?: { data?: { message?: string; event_type?: string }; event_latency?: { event_type?: string } };
}

/** Latencies (ms) of the TOUCH_MOVED EventLatency slices that began between start and end. */
function touchMoveLatencies(events: TraceEvent[], start: number, end: number): number[] {
  const open = new Map<string, TraceEvent>();
  const latencies: number[] = [];
  for (const event of events.filter((e) => e.name === "EventLatency").sort((a, b) => a.ts - b.ts)) {
    const key = event.id2?.local ?? event.id ?? "";
    const type = event.args?.event_latency?.event_type ?? event.args?.data?.event_type ?? "";
    if (event.ph === "b" && event.ts >= start && event.ts <= end && type === "TOUCH_MOVED") open.set(key, event);
    else if (event.ph === "e" && open.has(key)) {
      latencies.push((event.ts - open.get(key)!.ts) / 1000);
      open.delete(key);
    }
  }
  return latencies;
}

const categories = "devtools.timeline,disabled-by-default-devtools.timeline,cc,gpu,input,benchmark,viz";

async function readTrace(cdp: CDPSession): Promise<TraceEvent[]> {
  const complete = new Promise<{ stream?: string }>((resolve) => cdp.once("Tracing.tracingComplete", resolve as never));
  await cdp.send("Tracing.end");
  const { stream } = await complete;
  if (!stream) throw new Error("Tracing returned no stream");
  let json = "";
  for (;;) {
    const chunk = await cdp.send("IO.read", { handle: stream });
    json += chunk.base64Encoded ? Buffer.from(chunk.data, "base64").toString() : chunk.data;
    if (chunk.eof) break;
  }
  const parsed = JSON.parse(json) as { traceEvents?: TraceEvent[] } | TraceEvent[];
  return Array.isArray(parsed) ? parsed : (parsed.traceEvents ?? []);
}

/**
 * Traces a two-finger gesture (finger 2 spreading away from a still finger 1, or both moving together),
 * counts raster work while the fingers move and reads the stage scale before release.
 */
async function traceTwoFingerGesture(page: Page, cdp: CDPSession, spread: boolean) {
  // background() favors the viewport's left edge, so only finger 2 travels (rightward) to stay on screen.
  // The pinch stays near 3x: past 4x its raster scale, Chrome re-rasters a will-change layer once on
  // purpose (rather than show it that blurry), which is not the per-scale-change re-raster under test.
  const point = await background(page);
  await cdp.send("Tracing.start", { categories, transferMode: "ReturnAsStream" });
  await page.waitForTimeout(200);
  await touch(cdp, "touchStart", [{ x: point.x - 20, y: point.y, id: 1 }, { x: point.x + 20, y: point.y, id: 2 }]);
  await page.evaluate(() => console.timeStamp("gtv-gesture-start"));
  for (let step = 1; step <= 30; step++) {
    const first = point.x - 20 + (spread ? 0 : step * 3), second = point.x + 20 + step * 3;
    await touch(cdp, "touchMove", [{ x: first, y: point.y, id: 1 }, { x: second, y: point.y, id: 2 }]);
    await frame(page);
  }
  await page.evaluate(() => console.timeStamp("gtv-gesture-end"));
  const held = await matrix(page);
  await touch(cdp, "touchEnd", []);
  await page.waitForTimeout(800);
  const events = await readTrace(cdp);
  const stamp = (label: string) => {
    const ts = events.find((event) => event.name === "TimeStamp" && event.args?.data?.message === label)?.ts;
    if (ts === undefined) throw new Error(`${label} missing from trace`);
    return ts;
  };
  const start = stamp("gtv-gesture-start"), end = stamp("gtv-gesture-end");
  const rasters = events.filter((event) => event.name === "RasterTask" && event.ts >= start && event.ts <= end);
  const commitWaits = events.filter((event) => event.name.includes("WaitForCommitCompletion") && event.ts >= start && event.ts <= end);
  return {
    heldScale: held.k,
    rasterTasks: rasters.length,
    rasterMs: rasters.reduce((total, event) => total + (event.dur ?? 0), 0) / 1000,
    moveLatencies: touchMoveLatencies(events, start, end),
    maxCommitWaitMs: Math.max(0, ...commitWaits.map((event) => (event.dur ?? 0) / 1000)),
  };
}

// Scoped here so the mouse-drag tests on `chromium-gpu` keep their desktop pointer media queries.
test.use({ hasTouch: true });

test.beforeEach(async ({ page, isMobile }, info) => {
  test.skip(!isMobile && info.project.name !== "chromium-gpu", "touch pinch only");
  await openControl(page);
  await page.locator(viewportSelector).scrollIntoViewIfNeeded();
  await expect(page.locator(".gtv-node-dot").first()).toBeAttached();
  await expect.poll(async () => (await matrix(page)).k).toBeGreaterThan(0);
  await page.waitForTimeout(1500);
});

// Baseline: a two-finger pan keeps the scale, so the stage is never re-rastered mid-gesture.
test("a two-finger pan does not re-raster the stage while the fingers move", async ({ page, context, isMobile }) => {
  test.skip(!isMobile, "raster count is calibrated on the touch project");
  const cdp = await context.newCDPSession(page);
  const before = await matrix(page);
  const { heldScale, rasterTasks } = await traceTwoFingerGesture(page, cdp, false);
  expect(heldScale).toBeCloseTo(before.k);
  expect(rasterTasks).toBeLessThanOrEqual(2);
});

// Phone pinch jank: on Android the main thread blocks in WaitForCommitCompletion while every scale
// change mid-pinch re-rasters the stage tiles. Headless Chromium layerizes far less than a phone, so
// only the raster count (the cause) is observable here, not the blocked commit (the symptom).
test("a pinch does not re-raster the stage while the fingers move", async ({ page, context, isMobile }) => {
  test.skip(!isMobile, "raster count is calibrated on the touch project");
  const cdp = await context.newCDPSession(page);
  const before = (await matrix(page)).k;
  const { heldScale, rasterTasks, rasterMs } = await traceTwoFingerGesture(page, cdp, true);
  // Read with the fingers still down: a fix that deferred the zoom to release would not pass.
  expect(heldScale).toBeGreaterThan(before * 1.5);
  expect(rasterTasks, `${rasterTasks} raster tasks (${rasterMs.toFixed(1)} ms) during the pinch`).toBeLessThanOrEqual(2);
});

// Symptom of the phone jank: a pinch frame waits on the commit (and its re-raster) before it is shown.
// Manual benchmark, off in CI: it needs a real GPU compositor and shared macOS runners are too slow and
// noisy (a plain pan takes 50-140 ms/frame there). The RasterTask test above is the CI guard. Run it with
// GTV_GPU_TESTS=1 GTV_PINCH_JANK=1 pnpm exec playwright test browser/pinch-raster.spec.ts --project=chromium-gpu
test("pinch frames are presented quickly on a GPU compositor", async ({ page, context }, info) => {
  test.skip(info.project.name !== "chromium-gpu", "requires full Chromium on a GPU");
  test.skip(process.env.GTV_PINCH_JANK !== "1", "manual benchmark: set GTV_PINCH_JANK=1 on a machine with a real GPU");
  const renderer = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl");
    const debug = gl?.getExtension("WEBGL_debug_renderer_info");
    return debug ? String(gl!.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : "unknown";
  });
  // Fail rather than skip: a software compositor would make this job pass without testing anything.
  expect(renderer, "GPU tests need a hardware renderer").not.toMatch(/SwiftShader|llvmpipe|unknown/i);
  const cdp = await context.newCDPSession(page);
  // Warm-up: the first traced gestures pay a cold-start cost, and the jank grows with the zoom level
  // (more stage tiles to re-raster), so measure from an already zoomed-in stage.
  await traceTwoFingerGesture(page, cdp, false);
  await traceTwoFingerGesture(page, cdp, true);
  await page.waitForTimeout(1500);
  // Reference: a pan on the same stage and machine sets the frame budget, so a slow runner scales it.
  const pan = await traceTwoFingerGesture(page, cdp, false);
  await page.waitForTimeout(1500);
  const before = (await matrix(page)).k;
  const pinch = await traceTwoFingerGesture(page, cdp, true);
  expect(pinch.heldScale).toBeGreaterThan(before * 1.5);
  for (const gesture of [pan, pinch]) expect(gesture.moveLatencies.length, "TOUCH_MOVED EventLatency slices").toBeGreaterThan(10);
  // Moves that produce no frame complete in ~1 ms; the budget comes from the ones that do.
  const framed = pan.moveLatencies.filter((latency) => latency >= 5).sort((a, b) => a - b);
  const typical = framed[Math.floor(framed.length / 2)];
  const budget = 2 * typical;
  // Jank = time spent beyond the budget, summed: the pinch stalls in bursts of slow frames.
  const jank = (latencies: number[]) => latencies.reduce((total, latency) => total + Math.max(0, latency - budget), 0);
  const format = (latencies: number[]) => latencies.map((latency) => latency.toFixed(0)).join(",");
  const summary = `budget ${budget.toFixed(0)} ms; pan jank ${jank(pan.moveLatencies).toFixed(0)} ms [${format(pan.moveLatencies)}]; pinch jank ${jank(pinch.moveLatencies).toFixed(0)} ms, ${pinch.rasterTasks} raster tasks, commit wait ${pinch.maxCommitWaitMs.toFixed(1)} ms [${format(pinch.moveLatencies)}]`;
  info.annotations.push({ type: "pinch jank", description: summary });
  // Printed on success too: the CI log is the only record of how close a run came to the limit.
  console.log(`pinch jank: ${summary}`);
  // A smooth pinch stalls no more than a pan, give or take one budget for a lone slow frame.
  expect(jank(pinch.moveLatencies), summary).toBeLessThanOrEqual(jank(pan.moveLatencies) + budget);
});
