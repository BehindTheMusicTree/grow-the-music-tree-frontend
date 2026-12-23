import { describe, expect, it } from "vitest";
import { assertPhoneUrl, isScreenReady, parseBatteryCelsius, parseThermalStatus } from "./perf-map-phone.mjs";
import { assertSmoothIdle, parseArgs, summarizeFrames } from "./perf-map.mjs";

describe("summarizeFrames", () => {
  it("counts slow frames and long tasks", () => {
    expect(summarizeFrames({ frames: [16, 16, 200, 51], longTasks: [120, 60] })).toEqual({
      frames: 4,
      p50Ms: 51,
      p95Ms: 200,
      maxMs: 200,
      slowFrames: 2,
      slowFrameMs: 251,
      longTasks: 2,
      longTaskMs: 180,
    });
  });

  it("rejects an interval without frames", () => {
    expect(() => summarizeFrames({ frames: [], longTasks: [] })).toThrow(/No frame/);
  });
});

describe("assertSmoothIdle", () => {
  it("rejects a page that is slow while nothing moves", () => {
    expect(() => assertSmoothIdle({ p95Ms: 17 })).not.toThrow();
    expect(() => assertSmoothIdle({ p95Ms: 1003 })).toThrow(/slow while idle/);
  });
});

describe("parseArgs", () => {
  it("profiles desktop runs, and phone runs only on request", () => {
    expect(parseArgs(["u", "o"])).toEqual({ url: "u", output: "o", phone: false, profile: true });
    expect(parseArgs(["--phone", "u", "o"])).toMatchObject({ phone: true, profile: false });
    expect(parseArgs(["--phone", "--profile", "u", "o"])).toMatchObject({ phone: true, profile: true });
  });

  it.each([[["u"]], [["u", "o", "x"]], [["--fast", "u", "o"]], [["--profile", "u", "o"]]])("rejects %j", (argv) => {
    expect(() => parseArgs(argv)).toThrow(/Usage/);
  });
});

describe("phone checks", () => {
  it("only accepts a localhost URL with a port", () => {
    expect(assertPhoneUrl("http://localhost:3001/map")).toEqual({ port: 3001 });
    expect(() => assertPhoneUrl("http://127.0.0.1:3001/map")).toThrow(/localhost/);
    expect(() => assertPhoneUrl("https://grow-staging.themusictree.org/map")).toThrow(/localhost/);
  });

  it("reads the battery temperature and thermal status", () => {
    expect(parseBatteryCelsius("Current Battery Service state:\n  level: 80\n  temperature: 285\n")).toBe(28.5);
    expect(parseThermalStatus("IsStatusOverride: false\nThermal Status: 2\n")).toBe(2);
    expect(() => parseBatteryCelsius("")).toThrow(/temperature/);
    expect(() => parseThermalStatus("")).toThrow(/thermal/);
  });

  it("requires an awake, unlocked screen", () => {
    expect(isScreenReady("mWakefulness=Awake", "mDreamingLockscreen=false")).toBe(true);
    expect(isScreenReady("mWakefulness=Asleep", "")).toBe(false);
    expect(isScreenReady("mWakefulness=Awake", "isKeyguardShowing=true")).toBe(false);
  });
});
