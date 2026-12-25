import { describe, it, expect } from "vitest";
import { hasMainstreamPopRoot } from "./genre-playlist-helpers";

describe("hasMainstreamPopRoot", () => {
  it("returns false for an empty list", () => {
    expect(hasMainstreamPopRoot([])).toBe(false);
  });

  it("returns true when a root is named exactly 'Mainstream Pop'", () => {
    expect(hasMainstreamPopRoot([{ name: "Mainstream Pop" }])).toBe(true);
  });

  it("returns false when no root has that name", () => {
    expect(hasMainstreamPopRoot([{ name: "Rock" }])).toBe(false);
  });
});
