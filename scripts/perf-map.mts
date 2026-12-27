import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type CDPSession, type Page } from "playwright-core";
import { assertPhoneUrl, phoneHealth, withPhonePage } from "./perf-map-phone.mts";

type Frames = { frames: number[]; longTasks: number[] };
type ProbeWindow = Window & { __mapPerf: { frames: [number, number][]; longTasks: [number, number][] } };

const SETTLE_MS = 1500;
const LOAD_MS = 3000;
const SLOW_FRAME_MS = 50;

export function summarizeFrames({ frames, longTasks }: Frames) {
  if (frames.length === 0) throw new Error("No frame was recorded");
  const sorted = [...frames].sort((a, b) => a - b);
  const quantile = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
  return {
    frames: frames.length,
    p50Ms: Math.round(quantile(0.5)),
    p95Ms: Math.round(quantile(0.95)),
    maxMs: Math.round(sorted[sorted.length - 1]),
    slowFrames: frames.filter((ms) => ms > SLOW_FRAME_MS).length,
    slowFrameMs: Math.round(frames.filter((ms) => ms > SLOW_FRAME_MS).reduce((total, ms) => total + ms, 0)),
    longTasks: longTasks.length,
    longTaskMs: Math.round(longTasks.reduce((total, ms) => total + ms, 0)),
  };
}

/** A page that is slow while nothing moves is not measuring the map, whatever the cause. */
export function assertSmoothIdle({ p95Ms }: { p95Ms: number }) {
  if (p95Ms > SLOW_FRAME_MS) throw new Error(`The page was slow while idle (p95 ${p95Ms} ms), timings are meaningless; discard the run`);
}

const wheel = (page: Page, notches: number, delta: number) => async () => {
  for (let i = 0; i < notches; i++) {
    await page.mouse.wheel(0, delta);
    await page.waitForTimeout(40);
  }
};

const drag = (page: Page, center: { x: number; y: number }, dx: number, dy: number) => async () => {
  const moves = 40;
  await page.mouse.move(center.x + dx / 2, center.y + dy / 2);
  await page.mouse.down();
  for (let i = 1; i <= moves; i++) {
    await page.mouse.move(center.x + dx / 2 - (dx * i) / moves, center.y + dy / 2 - (dy * i) / moves);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
};

export function parseArgs(argv: string[]) {
  const flags = argv.filter((arg) => arg.startsWith("--"));
  const unknown = flags.filter((flag) => flag !== "--phone" && flag !== "--profile");
  const [url, output, ...extra] = argv.filter((arg) => !arg.startsWith("--"));
  const phone = flags.includes("--phone");
  if (unknown.length > 0 || !url || !output || extra.length > 0 || (flags.includes("--profile") && !phone)) {
    throw new Error("Usage: node scripts/perf-map.mts [--phone [--profile]] <map-url> <output-directory>");
  }
  // Desktop runs have always been profiled; on the phone the profiler would distort the timings.
  return { url, output, phone, profile: phone ? flags.includes("--profile") : true };
}

type Step = [name: string, run: () => Promise<void>];
type Tiles = { requests: number; bytes: number };

async function prepare(page: Page) {
  await page.addInitScript(() => {
    const record: ProbeWindow["__mapPerf"] = { frames: [], longTasks: [] };
    (window as unknown as ProbeWindow).__mapPerf = record;
    let previous: number | undefined;
    const tick = (now: number) => {
      if (previous !== undefined) record.frames.push([now, now - previous]);
      previous = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    new PerformanceObserver((list) =>
      list.getEntries().forEach((entry) => record.longTasks.push([entry.startTime, entry.duration])),
    ).observe({ type: "longtask" });
  });
  const failures: string[] = [];
  const tiles: Tiles = { requests: 0, bytes: 0 };
  page.on("pageerror", (error) => failures.push(error.message));
  page.on("requestfailed", (request) => {
    // MapLibre aborts the requests of tiles that leave the view.
    const reason = request.failure()?.errorText;
    if (request.url().includes(".pmtiles") && reason !== "net::ERR_ABORTED") failures.push(`${reason}: ${request.url()}`);
  });
  page.on("response", (response) => {
    if (!response.url().includes(".pmtiles")) return;
    tiles.requests += 1;
    tiles.bytes += Number(response.headers()["content-length"] ?? 0);
    if (!response.ok()) failures.push(`HTTP ${response.status()}: ${response.url()}`);
  });
  const assertMapLoaded = () => {
    if (failures.length > 0) throw new Error(`The page failed, timings are meaningless: ${failures.join("; ")}`);
  };
  return { tiles, assertMapLoaded };
}

/** Loads the map and returns the canvas centre and the GPU renderer name. */
async function openMap(page: Page, url: string, assertMapLoaded: () => void) {
  await page.goto(url);
  const canvas = page.locator("canvas.maplibregl-canvas");
  await canvas.waitFor({ timeout: 60_000 });
  // The app lists here only the regions MapLibre has drawn from the tiles, once the map is idle.
  await page
    .getByRole("list", { name: "Regions on the map" })
    .getByRole("listitem")
    .first()
    .waitFor({ state: "attached", timeout: 60_000 })
    .catch((error: unknown) => {
      // The recorded failures explain the empty list better than the timeout does.
      assertMapLoaded();
      throw error;
    });
  await page.waitForTimeout(LOAD_MS);
  assertMapLoaded();
  const renderer = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    if (!gl || !info) throw new Error("WebGL2 renderer information is unavailable");
    return String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
  });
  if (/swiftshader|llvmpipe/i.test(renderer)) throw new Error(`Software renderer, timings are meaningless: ${renderer}`);
  const box = await canvas.boundingBox();
  if (!box) throw new Error("The map canvas is not visible");
  return { renderer, center: { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) } };
}

async function runSteps(page: Page, scenario: Step[], tiles: Tiles, phone: boolean) {
  const steps = [];
  for (const [name, run] of scenario) {
    const view = () => new URL(page.url()).searchParams.get("at");
    const from = view();
    const before = { ...tiles };
    const start = await page.evaluate(() => performance.now());
    await run();
    const moved = await page.evaluate(() => performance.now());
    await page.waitForTimeout(SETTLE_MS);
    const recorded = await page.evaluate((since) => {
      const { frames, longTasks } = (window as unknown as ProbeWindow).__mapPerf;
      const after = (entries: [number, number][]) => entries.filter(([at]) => at > since).map(([, ms]) => ms);
      return { frames: after(frames), longTasks: after(longTasks) };
    }, start);
    const summary = summarizeFrames(recorded);
    if (phone && name === "idle") assertSmoothIdle(summary);
    if (phone && name !== "idle" && view() === from) throw new Error(`The ${name} gesture did not move the map (still at=${from})`);
    steps.push({
      name,
      moveMs: Math.round(moved - start),
      ...summary,
      tileRequests: tiles.requests - before.requests,
      tileBytes: tiles.bytes - before.bytes,
    });
  }
  return steps;
}

const desktopScenario = (page: Page, center: { x: number; y: number }): Step[] => [
  ["idle", () => page.waitForTimeout(1000)],
  ["zoom-in-1", wheel(page, 20, -100)],
  ["zoom-in-2", wheel(page, 20, -100)],
  ["pan-1", drag(page, center, 700, 0)],
  ["pan-2", drag(page, center, 700, 200)],
  ["pan-back-cached", drag(page, center, -700, -200)],
  ["zoom-out", wheel(page, 40, 100)],
  ["zoom-in-cached", wheel(page, 40, -100)],
];

// Chrome generates these gestures itself, so the host's load does not pace them.
const phoneScenario = (page: Page, cdp: CDPSession, center: { x: number; y: number }): Step[] => {
  const pinch = (scaleFactor: number) => async () => {
    await cdp.send("Input.synthesizePinchGesture", { ...center, scaleFactor, relativeSpeed: 400, gestureSourceType: "touch" });
  };
  const pan = (xDistance: number) => async () => {
    await cdp.send("Input.synthesizeScrollGesture", {
      ...center,
      xDistance,
      yDistance: 0,
      speed: 400,
      preventFling: true,
      gestureSourceType: "touch",
    });
  };
  return [
    ["idle", () => page.waitForTimeout(1000)],
    ["pinch-in", pinch(3)],
    ["pan", pan(-150)],
    ["pan-back-cached", pan(150)],
    ["pinch-out", pinch(0.33)],
    ["pinch-in-cached", pinch(3)],
  ];
};

type Target = { url: string; output: string; profile: boolean; browser: string; extra: () => Record<string, unknown> };

async function measure(
  page: Page,
  cdp: CDPSession,
  target: Target,
  scenarioFor: (center: { x: number; y: number }) => Step[],
  phone: boolean,
) {
  const { url, output, profile } = target;
  const loadBefore = os.loadavg();
  const { tiles, assertMapLoaded } = await prepare(page);
  const { renderer, center } = await openMap(page, url, assertMapLoaded);
  await page.mouse.move(center.x, center.y);
  if (profile) {
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.start");
  }
  const steps = await runSteps(page, scenarioFor(center), tiles, phone);
  assertMapLoaded();
  if (profile) {
    const result = await cdp.send("Profiler.stop");
    await writeFile(path.join(output, "main-thread.cpuprofile"), JSON.stringify(result.profile));
  }
  await page.screenshot({ path: path.join(output, "end.png") });
  const summary = {
    url,
    capturedAt: new Date().toISOString(),
    browser: target.browser,
    renderer,
    profiled: profile,
    cpus: os.cpus().length,
    loadAverage: { before: loadBefore, after: os.loadavg() },
    ...target.extra(),
    steps,
  };
  await writeFile(path.join(output, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
}

async function captureDesktop(url: string, output: string) {
  await mkdir(output);
  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: process.platform === "darwin" ? ["--use-angle=metal", "--ignore-gpu-blocklist"] : [],
  });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await measure(
      page,
      cdp,
      { url, output, profile: true, browser: browser.version(), extra: () => ({}) },
      (center) => desktopScenario(page, center),
      false,
    );
  } finally {
    await browser.close();
  }
}

async function capturePhone(url: string, output: string, profile: boolean) {
  assertPhoneUrl(url);
  const before = phoneHealth();
  if (before.thermalStatus !== 0) throw new Error(`The phone is throttling (thermal status ${before.thermalStatus}); let it cool`);
  await withPhonePage(url, async (page, cdp, device) => {
    await mkdir(output);
    // Every run fetches its tiles again, whichever ran before it.
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    const extra = () => {
      const after = phoneHealth();
      if (after.thermalStatus !== 0) throw new Error(`The phone throttled during the run (thermal status ${after.thermalStatus}); discard it`);
      return { device, phoneHealth: { before, after } };
    };
    const browser = page.context().browser()?.version() ?? "unknown";
    await measure(page, cdp, { url, output, profile, browser, extra }, (center) => phoneScenario(page, cdp, center), true);
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  try {
    const { url, output, phone, profile } = parseArgs(process.argv.slice(2));
    await (phone ? capturePhone(url, output, profile) : captureDesktop(url, output));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
