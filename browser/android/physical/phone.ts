import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { gunzipSync } from "node:zlib";
import { expect, test, type CDPSession, type Locator, type Page } from "@playwright/test";
import { chromium, type Browser } from "playwright-core";
import { viewportSelector } from "../../gesture-geometry";
import validated from "./validated-devices.json";
import { acquireTunnels } from "../../../scripts/android-replay-tunnels.mjs";
import { createPhaseTimer } from "../../../scripts/android-replay-phases.mjs";
import { legacyFixtureRequested } from "../../../scripts/android-replay-fixture.mjs";

/** A touch capture recorded on a phone by scripts/android-record-pinch.mjs. */
export interface TouchCapture {
  view: string;
  viewport: { width: number; height: number; deviceScaleFactor: number; mobile: boolean };
  wheel: { left: number; top: number; width: number; height: number };
  events: readonly (readonly [number, "touchStart" | "touchMove" | "touchEnd" | "touchCancel", readonly (readonly number[])[]])[];
}

export interface WheelState {
  left: number;
  top: number;
  width: number;
  height: number;
  scale: number;
  x: number;
  y: number;
}

export interface Phone {
  serial: string;
  fingerprint: string;
  model: string;
  browser: Browser;
  page: Page;
  cdp: CDPSession;
  state: () => Promise<WheelState>;
  /** Runs a named phase under its own deadline; a stall rejects with the phase name (#538). */
  phase: <T>(name: string, fn: () => Promise<T>, timeoutMs: number) => Promise<T>;
  /** Time left in the test budget, minus the reserve for cleanup. */
  remainingMs: () => number;
}

// Bounds the state read after the trace; the specs run it as a phase with this deadline.
export const POST_TRACE_MS = 5_000;
// Each bounded close takes at most CLEANUP_STEP_MS; the reserve covers both closes, the post-trace read and the tunnels release.
const CLEANUP_STEP_MS = 5_000;
const CLEANUP_RESERVE_MS = 2 * CLEANUP_STEP_MS + POST_TRACE_MS + 5_000;
const NAVIGATION_MS = 10_000;
const CDP_MS = 10_000;
const TAB_MS = 10_000;
const SETUP_MS = 15_000;

export const adb = (...args: string[]) => execFileSync("adb", ["-d", ...args], { encoding: "utf8", timeout: 10_000 }).trim();

const wheelState = (viewport: Locator) => viewport.evaluate((el) => {
  const rect = el.getBoundingClientRect();
  const matrix = new DOMMatrixReadOnly(getComputedStyle(el.firstElementChild!).transform);
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height, scale: matrix.a, x: matrix.e, y: matrix.f };
});

// Each physical check is validated on its own baseline (validated-devices.json): a phone counts for a check only once it
// reproduces that check's baseline, so a pass on it proves something.
export type PhysicalCheck = "missing-tiles" | "pinch-jank";

// A fresh tab opened by Android reproduces the captured pinch; reusing the tab can swallow input.
// A stalled CDP connection must not keep the browser and the tunnels open: each close is bounded and never throws.
async function closeBounded(label: string, close: () => Promise<unknown>) {
  await Promise.race([close().catch((error) => console.error(`${label} failed: ${error}`)), delay(CLEANUP_STEP_MS)]);
}

/** `budgetMs` bounds this tab, cleanup included; a spec that opens several tabs passes its share of the test timeout. */
export async function withPhoneTab<T>(capture: TouchCapture, check: PhysicalCheck, run: (phone: Phone) => Promise<T>, budgetMs = test.info().timeout): Promise<T> {
  const info = test.info();
  const timer = createPhaseTimer({ budgetMs: budgetMs - CLEANUP_RESERVE_MS });
  try {
    const serial = adb("get-serialno");
    const fingerprint = adb("shell", "getprop", "ro.build.fingerprint");
    const model = adb("shell", "getprop", "ro.product.model");
    // `pnpm android:pr` sets ANDROID_REPLAY_QUALIFY to measure a new phone on the affected baseline.
    if (!process.env.ANDROID_REPLAY_QUALIFY) {
      const validatedForCheck = validated.devices.some((device) => device.model === model && Object.keys(device.checks).includes(check));
      expect(validatedForCheck, `${model} is not validated for ${check}; run pnpm android:pr --qualify`).toBe(true);
    }
    const legacyFixture = legacyFixtureRequested(process.env);
    const url = new URL("http://127.0.0.1:4174/");
    url.searchParams.set("view", capture.view);
    url.searchParams.set("fixture", "control");
    url.searchParams.set("replay", randomUUID());

    // Tunnels are released by the owner record, so a killed worker's mappings are reclaimed by the next replay (#532).
    const tunnels = acquireTunnels({ adb, statePath: join(tmpdir(), `android-replay-tunnels-${serial}.json`) });
    try {
      await timer.run("navigation", async () => adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", `'${url.href}'`, "-p", "com.android.chrome"), { timeoutMs: NAVIGATION_MS });
      const browser: Browser = await timer.run("cdp", () => chromium.connectOverCDP("http://127.0.0.1:9334", { timeout: CDP_MS }), { timeoutMs: CDP_MS });
      try {
        const context = browser.contexts()[0];
        const findTab = () => context.pages().find((tab) => new URL(tab.url(), url).searchParams.get("replay") === url.searchParams.get("replay"));
        await timer.run("tab", () => expect.poll(() => Boolean(findTab()), { message: "Chrome did not open the replay tab; keep the phone unlocked" }).toBe(true), { timeoutMs: TAB_MS });
        const page = findTab()!;
        try {
          // The first page call waits for the renderer's main thread, so a slow mount stalls here by name (#548).
          const { cdp, viewport } = await timer.run("setup", async () => {
            await page.bringToFront();
            const cdp = await context.newCDPSession(page);
            await cdp.send("Emulation.setDeviceMetricsOverride", capture.viewport);
            const viewport = page.locator(viewportSelector);
            await viewport.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
            // Historical baselines have no fixture marker (see scripts/android-replay-fixture.mjs).
            await expect(legacyFixture ? viewport : page.locator('[data-pop-core-fixture="control"][data-source-rows="1739"]')).toBeAttached();
            return { cdp, viewport };
          }, { timeoutMs: SETUP_MS });
          const phase = <T,>(name: string, fn: () => Promise<T>, timeoutMs: number) => timer.run(name, fn, { timeoutMs });
          return await run({ serial, fingerprint, model, browser, page, cdp, state: () => wheelState(viewport), phase, remainingMs: timer.remainingMs });
        } finally {
          timer.freeze();
          await closeBounded("page close", () => page.close());
        }
      } finally {
        timer.freeze();
        await closeBounded("browser close", () => browser.close());
      }
    } finally {
      timer.freeze();
      tunnels.release();
    }
  } catch (error) {
    console.error(`Android replay phases: ${JSON.stringify(timer.summary())}`);
    throw error;
  } finally {
    await info.attach("phases", { contentType: "application/json", body: JSON.stringify(timer.summary(), null, 2) });
  }
}

/** Replays the capture with its recorded timing; `offset` moves the recorded wheel onto the current one. */
export async function replay(cdp: CDPSession, capture: TouchCapture, offset: { x: number; y: number }) {
  const start = performance.now();
  for (const [time, type, points] of capture.events) {
    await delay(Math.max(0, time - (performance.now() - start)));
    await cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map(([id, x, y, radiusX, radiusY, force]) => ({
        id, x: x + offset.x, y: y + offset.y, radiusX, radiusY, force,
      })),
    });
  }
  return performance.now() - start;
}

export interface StreamedTraceEvent {
  name: string;
  ph: string;
  pid: number;
  tid: number;
  ts: number;
  dur?: number;
  args?: Record<string, unknown>;
}

/**
 * Traces `run` and returns the events that `keep` accepts. The trace stays on the phone until the end and comes back
 * as a gzip stream: reporting events during the gesture adds load to what is measured, and a large ReportEvents
 * transfer can freeze the phone's DevTools connection.
 */
export async function traceStream(
  cdp: CDPSession,
  categories: string[],
  keep: (event: StreamedTraceEvent) => boolean,
  run: () => Promise<void>,
) {
  const complete = new Promise<{ dataLossOccurred: boolean; stream?: string }>((resolve) => cdp.once("Tracing.tracingComplete", resolve));
  await cdp.send("Tracing.start", {
    transferMode: "ReturnAsStream",
    streamCompression: "gzip",
    traceConfig: { recordMode: "recordUntilFull", includedCategories: categories, excludedCategories: ["*"] },
  });
  try {
    await run();
  } finally {
    await cdp.send("Tracing.end");
  }
  const { dataLossOccurred, stream } = await complete;
  if (!stream) throw new Error("Chrome returned no trace stream");
  const chunks: Buffer[] = [];
  for (let eof = false; !eof; ) {
    const chunk = await cdp.send("IO.read", { handle: stream, size: 4 << 20 });
    chunks.push(Buffer.from(chunk.data, chunk.base64Encoded ? "base64" : "utf8"));
    eof = chunk.eof;
  }
  await cdp.send("IO.close", { handle: stream });
  const raw = JSON.parse(gunzipSync(Buffer.concat(chunks)).toString("utf8")) as StreamedTraceEvent[] | { traceEvents: StreamedTraceEvent[] };
  const events = (Array.isArray(raw) ? raw : raw.traceEvents).filter(keep);
  return { dataLossOccurred, events };
}
