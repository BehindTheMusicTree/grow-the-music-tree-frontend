import { execFileSync } from "node:child_process";
import { chromium } from "playwright-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withPhonePage } from "./perf-map-phone.mjs";

vi.mock(import("node:child_process"), async (importOriginal) => {
  const actual = await importOriginal();
  const execFileSync = vi.fn() as unknown as typeof actual.execFileSync;
  return { ...actual, execFileSync, default: { ...actual, execFileSync } };
});
vi.mock("playwright-core", () => ({ chromium: { connectOverCDP: vi.fn() } }));

const url = "http://localhost:3001/map";
let calls: string[];
let blank = "";

beforeEach(() => {
  calls = [];
  vi.mocked(execFileSync).mockImplementation(((_: string, args: string[]) => {
    const command = args.slice(1).join(" ");
    calls.push(command);
    if (command === "shell dumpsys power") return "mWakefulness=Awake";
    if (command.includes("screen_off_timeout")) return "600000";
    if (command.includes("am start")) blank = /'(.*)'/.exec(command)![1];
    return "";
  }) as typeof execFileSync);
  vi.stubGlobal("fetch", async (input: string) => {
    calls.push(new URL(input).pathname);
    return { ok: true, json: async () => [{ id: "tab-1", url: blank }] };
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

const cleanup = ["/json/list", "/json/close/tab-1", "forward --remove tcp:9335", "reverse --remove tcp:3001"];

describe("withPhonePage cleanup", () => {
  it("closes the tab and removes the mappings when connecting fails", async () => {
    vi.mocked(chromium.connectOverCDP).mockRejectedValue(new Error("no DevTools"));
    await expect(withPhonePage(url, async () => {})).rejects.toThrow("no DevTools");
    expect(calls.slice(-4)).toEqual(cleanup);
    expect(chromium.connectOverCDP).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ noDefaults: true }));
  });

  it("closes the tab after the run navigated away", async () => {
    const page = { url: () => blank, bringToFront: async () => {} };
    const cdp = { send: async () => ({ targetInfo: { targetId: "tab-1" } }) };
    const context = { pages: () => [page], newCDPSession: async () => cdp };
    vi.mocked(chromium.connectOverCDP).mockResolvedValue({ contexts: () => [context], close: async () => {} } as never);
    await withPhonePage(url, async () => {
      blank = url;
    });
    expect(calls.slice(-4)).toEqual(cleanup);
  });

  it("cleans up when interrupted", async () => {
    vi.mocked(chromium.connectOverCDP).mockReturnValue(new Promise(() => {}));
    const listeners = process.listenerCount("SIGINT");
    const run = withPhonePage(url, async () => {});
    process.emit("SIGINT", "SIGINT");
    await expect(run).rejects.toThrow("Interrupted by SIGINT");
    expect(calls.slice(-4)).toEqual(cleanup);
    expect(process.listenerCount("SIGINT")).toBe(listeners);
  });
});
