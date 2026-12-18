import { describe, it, expect } from "vitest";
import { hasMainstreamPopRoot } from "./genre-playlist-helpers";

type Node = { parentId: string | null; name: string };

const makeNode = (overrides: Partial<Node>): Node => ({
  parentId: null,
  name: "name",
  ...overrides,
});

describe("hasMainstreamPopRoot", () => {
  it("returns false for an empty list", () => {
    expect(hasMainstreamPopRoot([])).toBe(false);
  });

  it("returns true when a root node is named exactly 'Mainstream Pop'", () => {
    const nodes = [makeNode({ parentId: null, name: "Mainstream Pop" })];

    expect(hasMainstreamPopRoot(nodes)).toBe(true);
  });

  it("returns false when 'Mainstream Pop' exists but is not a root", () => {
    const nodes = [makeNode({ parentId: "root1", name: "Mainstream Pop" })];

    expect(hasMainstreamPopRoot(nodes)).toBe(false);
  });

  it("returns false when a root exists with a different name", () => {
    const nodes = [makeNode({ parentId: null, name: "Rock" })];

    expect(hasMainstreamPopRoot(nodes)).toBe(false);
  });
});
