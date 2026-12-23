import type { BrowserContext, Page } from "@playwright/test";

import { background, frame } from "./gesture-geometry";

interface TraceEvent { name: string; ph: string; ts: number; dur?: number; id?: string; id2?: { local?: string }; args?: { data?: { message?: string; event_type?: string }; event_latency?: { event_type?: string } } }

export interface DragTrace {
  /** Latency of the first MOUSE_DRAGGED event of the gesture, in ms. */
  firstDragLatency: number;
  /** Raster work started while that first event was in flight, in ms. */
  rasterMs: number;
  /** Raster tasks started while that first event was in flight (a fresh stage layer needs one per tile). */
  rasterTasks: number;
}

const marker = "gtv-drag-start";
const categories = "devtools.timeline,disabled-by-default-devtools.timeline,cc,gpu,input,benchmark,viz";

/** Traces a fresh mouse drag on the settled playground and reports the cost of its first frame. */
export async function traceFirstDragFrame(page: Page, context: BrowserContext): Promise<DragTrace> {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Tracing.start", { categories, transferMode: "ReturnAsStream" });
  const point = await background(page);
  await page.mouse.move(point.x, point.y);
  await page.waitForTimeout(300);
  await page.mouse.down();
  await page.evaluate((label) => console.timeStamp(label), marker);
  for (let step = 1; step <= 12; step++) {
    await page.mouse.move(point.x + step * 3, point.y + step * 2);
    await frame(page);
  }
  await page.mouse.up();
  await page.waitForTimeout(800);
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
  const events = Array.isArray(parsed) ? parsed : (parsed.traceEvents ?? []);
  const start = events.find((event) => event.name === "TimeStamp" && event.args?.data?.message === marker)?.ts;
  if (start === undefined) throw new Error("Drag marker missing from trace");
  const open = new Map<string, TraceEvent>();
  let first: { begin: number; end: number } | undefined;
  for (const event of events.filter((e) => e.name === "EventLatency" && e.ts >= start).sort((a, b) => a.ts - b.ts)) {
    const key = event.id2?.local ?? event.id ?? "";
    if (event.ph === "b" && (event.args?.event_latency?.event_type ?? event.args?.data?.event_type) === "MOUSE_DRAGGED") open.set(key, event);
    else if (event.ph === "e" && open.has(key)) { first = { begin: open.get(key)!.ts, end: event.ts }; break; }
  }
  if (!first) throw new Error("No completed MOUSE_DRAGGED EventLatency in trace");
  const rasters = events.filter((event) => event.name === "RasterTask" && event.ts >= start && event.ts <= first.end);
  const rasterUs = rasters.reduce((total, event) => total + (event.dur ?? 0), 0);
  return { firstDragLatency: (first.end - first.begin) / 1000, rasterMs: rasterUs / 1000, rasterTasks: rasters.length };
}
