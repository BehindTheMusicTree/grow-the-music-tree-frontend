import { describe, expect, it } from "vitest";
import { summarizeFrames } from "./perf-map.mjs";

describe("summarizeFrames", () => {
  it("counts slow frames and long tasks", () => {
    expect(summarizeFrames({ frames: [16, 16, 200, 51], longTasks: [120, 60] })).toEqual({
      frames: 4,
      p50Ms: 51,
      p95Ms: 200,
      maxMs: 200,
      slowFrames: 2,
      longTasks: 2,
      longTaskMs: 180,
    });
  });

  it("rejects an interval without frames", () => {
    expect(() => summarizeFrames({ frames: [], longTasks: [] })).toThrow(/No frame/);
  });
});
