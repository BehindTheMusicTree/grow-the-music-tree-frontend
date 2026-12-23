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

  const removals: (() => void)[] = [];
  let browser: Browser | undefined;
  let page: Page | undefined;
  try {
    adb("reverse", "--no-rebind", `tcp:${port}`, `tcp:${port}`);
    removals.push(() => adb("reverse", "--remove", `tcp:${port}`));
    adb("forward", "--no-rebind", `tcp:${DEVTOOLS_PORT}`, "localabstract:chrome_devtools_remote");
    removals.push(() => adb("forward", "--remove", `tcp:${DEVTOOLS_PORT}`));

    const id = randomUUID();
    const blank = new URL(`/health?perf=${id}`, url);
    // adb joins the arguments into one device shell command, hence the quotes.
    adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", `'${blank.href}'`, "-p", "com.android.chrome");
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${DEVTOOLS_PORT}`, { timeout: CDP_MS });
    const context = browser.contexts()[0];
    const deadline = Date.now() + CDP_MS;
    while (!(page = context.pages().find((tab) => tab.url().includes(id)))) {
      if (Date.now() > deadline) throw new Error("Chrome did not open the tab; keep the phone unlocked");
      await delay(250);
    }
    await page.bringToFront();
    await run(page, await context.newCDPSession(page), device);
  } finally {
    const [tab, connection] = [page, browser];
    if (tab) await closeBounded("page close", () => tab.close());
    if (connection) await closeBounded("browser close", () => connection.close());
    for (const remove of removals.reverse()) {
      try {
        remove();
      } catch (error) {
        console.error(`adb cleanup failed: ${error}`);
      }
    }
  }
}
