// Operator command: record real finger gestures on a physical Android phone, for a replay in
// browser/android/physical/. It serves a playground build, opens it in Chrome on the phone, records the DOM touch
// events and a Chrome trace while you pinch, then writes the touch capture as a replay module and the trace.
//
//   node scripts/android-record-pinch.mjs --dist <abs playground dist> --out <dir> [--seconds 20] [--view x,y,zoom]
//
// The trace and capture stay in --out (keep it under .agent-tmp/): the trace holds the phone's build details.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { parseArgs } from "node:util";
import { gunzipSync } from "node:zlib";
import { chromium } from "playwright";

const { values } = parseArgs({
  options: {
    dist: { type: "string" },
    out: { type: "string" },
    seconds: { type: "string", default: "20" },
    view: { type: "string", default: "3092.0,82.0,0.467737" },
  },
});
if (!values.dist || !isAbsolute(values.dist)) throw new Error("--dist must be the absolute path of a built playground dist");
if (!values.out) throw new Error("--out is required");
const seconds = Number(values.seconds);
if (!(seconds > 0)) throw new Error("--seconds must be positive");
mkdirSync(values.out, { recursive: true });

const PORT = 4174;
const DEVTOOLS = 9334;
const CATEGORIES = [
  "-*", "benchmark", "blink.user_timing", "cc", "viz", "toplevel", "disabled-by-default-devtools.timeline.frame",
].join(",");
// Keep only what the jank analysis reads; a full trace of a phone pinch session is too large to keep in memory.
const KEEP = /^(PipelineReporter|RasterTask|LayerTreeHost::WaitForCommitCompletion|ProxyMain::BeginMainFrame|ProxyMain::BeginMainFrame::commit|ThreadControllerImpl::RunTask|RunTask|LayerTreeHostImpl::CalculateRenderPasses|Graphics\.Pipeline|DrawFrame|BeginFrame|gesture:|record:)/;

// An audible cue on the operator's Mac: the phone screen shows nothing while recording starts and stops.
const cue = (sound) => spawn("afplay", [`/System/Library/Sounds/${sound}.aiff`], { stdio: "ignore" }).on("error", () => {});
const adb = (...args) => execFileSync("adb", ["-d", ...args], { encoding: "utf8", timeout: 10_000 }).trim();
const model = adb("shell", "getprop", "ro.product.model");

const server = spawn(
  "pnpm",
  ["--filter", "genre-tree-view-playground", "exec", "vite", "preview", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort", "--outDir", values.dist],
  { stdio: ["ignore", "pipe", "inherit"] },
);
const cleanup = [() => server.kill()];
process.on("exit", () => cleanup.reverse().forEach((fn) => { try { fn(); } catch { /* best effort */ } }));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(130));

try {
  for (let i = 0; ; i++) {
    try {
      await fetch(`http://127.0.0.1:${PORT}/`);
      break;
    } catch {
      if (i > 60) throw new Error("vite preview did not start");
      await delay(500);
    }
  }
  adb("reverse", "--no-rebind", `tcp:${PORT}`, `tcp:${PORT}`);
  cleanup.push(() => adb("reverse", "--remove", `tcp:${PORT}`));
  adb("forward", "--no-rebind", `tcp:${DEVTOOLS}`, "localabstract:chrome_devtools_remote");
  cleanup.push(() => adb("forward", "--remove", `tcp:${DEVTOOLS}`));

  const url = new URL(`http://127.0.0.1:${PORT}/`);
  url.searchParams.set("view", values.view);
  url.searchParams.set("fixture", "control");
  url.searchParams.set("replay", randomUUID());
  adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", `'${url.href}'`, "-p", "com.android.chrome");
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${DEVTOOLS}`, { timeout: 10_000 });
  cleanup.push(() => browser.close());
  const context = browser.contexts()[0];
  let page;
  for (let i = 0; !page; i++) {
    page = context.pages().find((tab) => new URL(tab.url(), url).searchParams.get("replay") === url.searchParams.get("replay"));
    if (!page && i > 40) throw new Error("Chrome did not open the recording tab; keep the phone unlocked");
    await delay(250);
  }
  // Earlier recording tabs would compete for the fingers; keep only this one.
  for (const tab of context.pages()) if (tab !== page && tab.url().startsWith(`http://127.0.0.1:${PORT}/`)) await tab.close();
  await page.bringToFront();
  const viewport = page.locator(".gtv-wheel-container");
  await viewport.waitFor();
  await viewport.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await delay(1500);
  const state = () => viewport.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    const matrix = new DOMMatrixReadOnly(getComputedStyle(el.firstElementChild).transform);
    return {
      wheel: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
      stage: { scale: matrix.a, x: matrix.e, y: matrix.f },
      viewport: { width: window.innerWidth, height: window.innerHeight, deviceScaleFactor: window.devicePixelRatio, mobile: true },
    };
  });
  const before = await state();

  await viewport.evaluate((el) => {
    const log = [];
    window.__touchLog = log;
    for (const type of ["touchstart", "touchmove", "touchend", "touchcancel"]) {
      window.addEventListener(type, (event) => {
        const touches = [...event.touches].map((t) => [t.identifier, t.clientX, t.clientY, t.radiusX, t.radiusY, t.force]);
        const starts = type === "touchstart" && event.touches.length === event.changedTouches.length;
        // A gesture already under way when the listener arrives cannot be replayed from a touchStart: skip it, and
        // keep the wheel state where the first full gesture starts, which is where the replay must start too.
        if (!window.__touchStart) {
          if (!starts) return;
          const rect = el.getBoundingClientRect();
          const matrix = new DOMMatrixReadOnly(getComputedStyle(el.firstElementChild).transform);
          window.__touchStart = {
            wheel: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
            stage: { scale: matrix.a, x: matrix.e, y: matrix.f },
            viewport: { width: window.innerWidth, height: window.innerHeight, deviceScaleFactor: window.devicePixelRatio, mobile: true },
          };
        }
        if (starts) performance.mark("gesture:start");
        if (type !== "touchstart" && type !== "touchmove" && event.touches.length === 0) performance.mark("gesture:end");
        log.push([event.timeStamp, type, touches]);
      }, { capture: true, passive: true });
    }
  });

  const cdp = await context.newCDPSession(page);
  // The trace stays on the phone until the end: streaming it during the gesture would add load to what we measure.
  const complete = new Promise((resolve) => cdp.once("Tracing.tracingComplete", resolve));
  await cdp.send("Tracing.start", {
    transferMode: "ReturnAsStream",
    streamCompression: "gzip",
    traceConfig: { recordMode: "recordUntilFull", includedCategories: CATEGORIES.split(",").filter((c) => c !== "-*"), excludedCategories: ["*"] },
  });
  await page.evaluate(() => performance.mark("record:start"));
  console.log(`\nRecording on ${model}: pinch on the wheel now, for ${seconds} s.`);
  cue("Glass");
  for (let left = seconds; left > 0; left -= 5) {
    console.log(`  ${left} s left`);
    await delay(Math.min(5, left) * 1000);
  }
  await page.evaluate(() => performance.mark("record:end"));
  cue("Submarine");
  const { log, start } = await page.evaluate(() => ({ log: window.__touchLog, start: window.__touchStart }));
  const after = await state();
  console.log(`${log.length} touch events; stopping the trace`);
  writeFileSync(join(values.out, "touches.json"), JSON.stringify(log));
  await cdp.send("Tracing.end");
  const { dataLossOccurred, stream } = await complete;
  const chunks = [];
  for (let eof = false; !eof; ) {
    const chunk = await cdp.send("IO.read", { handle: stream, size: 4 << 20 });
    chunks.push(Buffer.from(chunk.data, chunk.base64Encoded ? "base64" : "utf8"));
    eof = chunk.eof;
  }
  await cdp.send("IO.close", { handle: stream });
  const raw = JSON.parse(gunzipSync(Buffer.concat(chunks)).toString("utf8"));
  const all = Array.isArray(raw) ? raw : raw.traceEvents;
  const names = {};
  for (const event of all) names[event.name] = (names[event.name] ?? 0) + 1;
  writeFileSync(join(values.out, "trace-names.json"), JSON.stringify(Object.entries(names).sort((a, b) => b[1] - a[1]), null, 1));
  const events = all.filter((event) => KEEP.test(event.name) || event.ph === "M");
  console.log(`trace: ${events.length} kept events`);
  if (log.length === 0) throw new Error("No touch recorded");

  // DOM touch events to CDP Input.dispatchTouchEvent: a lifted finger is a touchMove without its ID, and the
  // last lift is a touchEnd without points.
  const t0 = log[0][0];
  const replayEvents = log.map(([time, type, touches]) => {
    const cdpType = type === "touchstart" ? "touchStart" : touches.length === 0 ? (type === "touchcancel" ? "touchCancel" : "touchEnd") : "touchMove";
    return [Math.round((time - t0) * 10) / 10, cdpType, touches];
  });
  const capture = {
    view: values.view,
    viewport: start.viewport,
    wheel: start.wheel,
    stage: start.stage,
    events: replayEvents,
  };
  const chrome = browser.version();
  writeFileSync(join(values.out, "capture.json"), JSON.stringify({ model, chrome, before, start, after, capture }, null, 2));
  writeFileSync(join(values.out, "trace.json"), JSON.stringify({ dataLossOccurred, traceEvents: events }));
  console.log(JSON.stringify({ model, chrome, dataLossOccurred, touches: log.length, traceEvents: events.length, beforeScale: before.stage.scale, afterScale: after.stage.scale }));
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  process.exit(process.exitCode ?? 0);
}
