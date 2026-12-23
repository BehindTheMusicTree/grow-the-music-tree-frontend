// Opens a throwaway Chrome tab on a USB-connected Android phone and removes every adb mapping it added.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, type Browser, type CDPSession, type Page } from "playwright-core";

const DEVTOOLS_PORT = 9335; // genre-tree-view's replay holds 9334.
const MIN_SCREEN_TIMEOUT_MS = 600_000;
const CDP_MS = 20_000;
const CLOSE_MS = 5_000;

export type DeviceInfo = { model: string; android: string };
export type PhoneHealth = { batteryC: number; thermalStatus: number };

/** The tile CDN only allows some `localhost` origins, never `127.0.0.1`. */
export function assertPhoneUrl(url: string): { port: number } {
  const { protocol, hostname, port } = new URL(url);
  if (protocol !== "http:" || hostname !== "localhost" || !port) {
    throw new Error(`--phone needs a http://localhost:<port> URL allowed by the tile CDN (3001, 3002, 3007 to 3009), got ${url}`);
  }
  return { port: Number(port) };
}

export function parseBatteryCelsius(dumpsys: string): number {
  const tenths = /^\s*temperature:\s*(\d+)\s*$/m.exec(dumpsys)?.[1];
  if (tenths === undefined) throw new Error("No battery temperature in `dumpsys battery`");
  return Number(tenths) / 10;
}

export function parseThermalStatus(dumpsys: string): number {
  const status = /^\s*Thermal Status:\s*(\d+)\s*$/m.exec(dumpsys)?.[1];
  if (status === undefined) throw new Error("No thermal status in `dumpsys thermalservice`");
  return Number(status);
}

export function isScreenReady(power: string, window: string): boolean {
  return /mWakefulness=Awake/.test(power) && !/(mDreamingLockscreen|isKeyguardShowing|mShowingLockscreen)=true/.test(window);
}

// `-d` fails with no USB phone or several, instead of picking one.
const adb = (...args: string[]) =>
  execFileSync("adb", ["-d", ...args], { encoding: "utf8", timeout: 10_000, maxBuffer: 32 << 20 }).trim();

export const phoneHealth = (): PhoneHealth => ({
  batteryC: parseBatteryCelsius(adb("shell", "dumpsys", "battery")),
  thermalStatus: parseThermalStatus(adb("shell", "dumpsys", "thermalservice")),
});

async function closeBounded(label: string, close: () => Promise<unknown>) {
  await Promise.race([
    close().catch((error: unknown) => console.error(`${label} failed: ${error}`)),
    delay(CLOSE_MS, undefined, { ref: false }),
  ]);
}

// Through the DevTools HTTP endpoint, so that it needs no Playwright connection.
async function closeTab(devtools: string, marker: string, targetId: string | undefined) {
  const request = async (route: string) => {
    const response = await fetch(`${devtools}${route}`, { signal: AbortSignal.timeout(CLOSE_MS) });
    if (!response.ok) throw new Error(`HTTP ${response.status} from ${route}`);
    return response;
  };
  const tabs = (await (await request("/json/list")).json()) as { id: string; url: string }[];
  // The run navigates away from the marked URL; only a failure to connect leaves the id unknown.
  const opened = tabs.filter((tab) => tab.id === targetId || tab.url.includes(marker));
  for (const tab of opened) await request(`/json/close/${tab.id}`);
}

/** Runs `run` in a new tab of the phone's Chrome, opened on the light `/health` route so init scripts precede the map. */
export async function withPhonePage(url: string, run: (page: Page, cdp: CDPSession, device: DeviceInfo) => Promise<void>) {
  const { port } = assertPhoneUrl(url);
  if (!isScreenReady(adb("shell", "dumpsys", "power"), adb("shell", "dumpsys", "window"))) {
    throw new Error("Unlock the phone and keep its screen on");
  }
  const screenTimeout = Number(adb("shell", "settings", "get", "system", "screen_off_timeout"));
  if (!(screenTimeout >= MIN_SCREEN_TIMEOUT_MS)) {
    throw new Error(`Raise the phone's screen timeout to at least 10 minutes (currently ${screenTimeout / 1000} s)`);
  }
  const device = { model: adb("shell", "getprop", "ro.product.model"), android: adb("shell", "getprop", "ro.build.version.release") };

  const removals: (() => unknown)[] = [];
  const devtools = `http://127.0.0.1:${DEVTOOLS_PORT}`;
  const id = randomUUID();
  let browser: Browser | undefined;
  let targetId: string | undefined;
  // Node's default handling of these signals would skip the cleanup and leave the phone's Chrome reachable.
  let interrupt: (signal: NodeJS.Signals) => void = () => {};
  const interrupted = new Promise<never>((_, reject) => {
    interrupt = (signal) => reject(new Error(`Interrupted by ${signal}`));
  });
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
  signals.forEach((signal) => process.on(signal, interrupt));

  const openAndRun = async () => {
    const blank = new URL(`/health?perf=${id}`, url);
    // adb joins the arguments into one device shell command, hence the quotes.
    adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", `'${blank.href}'`, "-p", "com.android.chrome");
    // Without `noDefaults`, Playwright overrides downloads, focus and media in the user's own tabs.
    browser = await chromium.connectOverCDP(devtools, { timeout: CDP_MS, noDefaults: true });
    const context = browser.contexts()[0];
    const deadline = Date.now() + CDP_MS;
    let page: Page | undefined;
    while (!(page = context.pages().find((tab) => tab.url().includes(id)))) {
      if (Date.now() > deadline) throw new Error("Chrome did not open the tab; keep the phone unlocked");
      await delay(250);
    }
    const cdp = await context.newCDPSession(page);
    targetId = (await cdp.send("Target.getTargetInfo")).targetInfo.targetId;
    await page.bringToFront();
    await run(page, cdp, device);
  };

  try {
    adb("reverse", "--no-rebind", `tcp:${port}`, `tcp:${port}`);
    removals.push(() => adb("reverse", "--remove", `tcp:${port}`));
    adb("forward", "--no-rebind", `tcp:${DEVTOOLS_PORT}`, "localabstract:chrome_devtools_remote");
    removals.push(() => adb("forward", "--remove", `tcp:${DEVTOOLS_PORT}`));
    // Pushed last so it runs first, while the forward still exists. It also works when connecting failed.
    removals.push(() => closeTab(devtools, id, targetId));
    await Promise.race([interrupted, openAndRun()]);
  } finally {
    for (const remove of removals.reverse()) {
      try {
        await remove();
      } catch (error) {
        console.error(`phone cleanup failed: ${error}`);
      }
    }
    if (browser) await closeBounded("browser close", () => browser!.close());
    signals.forEach((signal) => process.off(signal, interrupt));
  }
}
