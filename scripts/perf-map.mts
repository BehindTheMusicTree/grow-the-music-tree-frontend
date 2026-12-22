import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "playwright-core";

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
    longTasks: longTasks.length,
    longTaskMs: Math.round(longTasks.reduce((total, ms) => total + ms, 0)),
  };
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

async function capture(url: string, output: string) {
  await mkdir(output);
  const loadBefore = os.loadavg();
  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: process.platform === "darwin" ? ["--use-angle=metal", "--ignore-gpu-blocklist"] : [],
  });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
    const page = await context.newPage();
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
    page.on("pageerror", (error) => failures.push(error.message));
    page.on("requestfailed", (request) => {
      // MapLibre aborts the requests of tiles that leave the view.
      const reason = request.failure()?.errorText;
      if (request.url().includes(".pmtiles") && reason !== "net::ERR_ABORTED") failures.push(`${reason}: ${request.url()}`);
    });
    page.on("response", (response) => {
      if (response.url().includes(".pmtiles") && !response.ok()) failures.push(`HTTP ${response.status()}: ${response.url()}`);
    });
    const assertMapLoaded = () => {
      if (failures.length > 0) throw new Error(`The page failed, timings are meaningless: ${failures.join("; ")}`);
    };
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
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.mouse.move(center.x, center.y);

    const scenario: [string, () => Promise<void>][] = [
      ["idle", () => page.waitForTimeout(1000)],
      ["zoom-in-1", wheel(page, 20, -100)],
      ["zoom-in-2", wheel(page, 20, -100)],
      ["pan-1", drag(page, center, 700, 0)],
      ["pan-2", drag(page, center, 700, 200)],
      ["pan-back-cached", drag(page, center, -700, -200)],
      ["zoom-out", wheel(page, 40, 100)],
      ["zoom-in-cached", wheel(page, 40, -100)],
    ];
    const cdp = await context.newCDPSession(page);
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.start");
    const steps = [];
    for (const [name, run] of scenario) {
      const start = await page.evaluate(() => performance.now());
      await run();
      const moved = await page.evaluate(() => performance.now());
      await page.waitForTimeout(SETTLE_MS);
      const recorded = await page.evaluate((since) => {
        const { frames, longTasks } = (window as unknown as ProbeWindow).__mapPerf;
        const after = (entries: [number, number][]) => entries.filter(([at]) => at > since).map(([, ms]) => ms);
        return { frames: after(frames), longTasks: after(longTasks) };
      }, start);
      steps.push({ name, moveMs: Math.round(moved - start), ...summarizeFrames(recorded) });
    }
    assertMapLoaded();
    const { profile } = await cdp.send("Profiler.stop");
    await writeFile(path.join(output, "main-thread.cpuprofile"), JSON.stringify(profile));
    await page.screenshot({ path: path.join(output, "end.png") });
    const summary = {
      url,
      capturedAt: new Date().toISOString(),
      browser: browser.version(),
      renderer,
      cpus: os.cpus().length,
      loadAverage: { before: loadBefore, after: os.loadavg() },
      steps,
    };
    await writeFile(path.join(output, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [url, output, ...extra] = process.argv.slice(2);
  if (!url || !output || extra.length > 0) {
    process.stderr.write("Usage: node scripts/perf-map.mts <map-url> <new-output-directory>\n");
    process.exitCode = 2;
  } else {
    capture(url, output).catch((error: unknown) => {
      process.stderr.write(`${String(error)}\n`);
      process.exitCode = 1;
    });
  }
}
