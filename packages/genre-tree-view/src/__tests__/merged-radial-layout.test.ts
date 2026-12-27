import { describe, expect, it } from "vitest";
import { computeMergedRadialLayout } from "../merged-radial-layout";
import type { GenreGraphLink, GenreGraphNode } from "../types";

const TAU = 2 * Math.PI;
const node = (id: string): GenreGraphNode => ({ id, name: id, itemCount: 0, colorRootId: null });
const nodes = (...ids: string[]) => ids.map(node);
const links = (...pairs: string[]): GenreGraphLink[] =>
  pairs.map((pair) => {
    const [parentId, childId] = pair.split(">");
    return { parentId, childId };
  });
const OPTIONS = { focusNodeId: null, minArc: 10, ringGap: 100 };

function layout(ids: string[], pairs: string[], options: Partial<Parameters<typeof computeMergedRadialLayout>[2]> = {}) {
  const result = computeMergedRadialLayout(nodes(...ids), links(...pairs), { ...OPTIONS, ...options });
  return { ...result, byId: new Map(result.nodes.map((entry) => [entry.node.id, entry])) };
}

const distance = (a: number, b: number) => Math.min(Math.abs(a - b), TAU - Math.abs(a - b));

describe("computeMergedRadialLayout", () => {
  it("places a node shared by two parents once, between them", () => {
    const result = layout(["r", "a", "b", "x"], ["r>a", "r>b", "a>x", "b>x"]);
    expect(result.nodes.filter((entry) => entry.node.id === "x")).toHaveLength(1);
    expect(result.byId.get("x")!.rank).toBe(3);
    expect(result.links.filter((link) => link.childId === "x")).toHaveLength(2);
    const [a, b, x] = ["a", "b", "x"].map((id) => result.byId.get(id)!.angle);
    expect(distance(a, x) + distance(x, b)).toBeCloseTo(distance(a, b), 6);
  });

  it("ranks a node on its longest path, so every link goes outward", () => {
    const result = layout(["r", "a", "b", "x"], ["r>a", "a>b", "b>x", "r>x"]);
    expect(result.byId.get("x")!.rank).toBe(4);
  });

  it("gives the same result whatever the order of the links, preferring no parent", () => {
    const first = layout(["r", "a", "b", "x"], ["r>a", "r>b", "a>x", "b>x"]);
    const second = layout(["r", "a", "b", "x"], ["b>x", "r>b", "a>x", "r>a"]);
    expect(second.nodes).toEqual(first.nodes);
    expect(second.links).toEqual(first.links);
  });

  it("puts a child of opposite parents a quarter turn clockwise from the first one", () => {
    const result = layout(["r1", "r2", "x"], ["r1>x", "r2>x"]);
    const [r1, r2, x] = ["r1", "r2", "x"].map((id) => result.byId.get(id)!.angle);
    expect(distance(r1, r2)).toBeCloseTo(Math.PI, 6);
    expect(x).toBeCloseTo(r1 + Math.PI / 2, 6);
  });

  it("places a single node on the first ring", () => {
    const result = layout(["r"], []);
    expect(result.nodes).toHaveLength(1);
    expect(result.radius).toBe(100);
    expect(Math.hypot(result.nodes[0].x, result.nodes[0].y)).toBeCloseTo(100, 6);
  });

  it("returns an empty layout for no nodes", () => {
    expect(layout([], [])).toMatchObject({ nodes: [], links: [], radius: 0 });
  });

  it.each([
    ["one parent", ["r"]],
    ["several roots", ["r", "s", "t"]],
  ])("keeps every pair of a wide rank at least minArc apart under %s", (_label, roots) => {
    const children = Array.from({ length: 200 }, (_, i) => `c${i}`);
    const result = layout([...roots, ...children], children.map((child) => `${roots[0]}>${child}`));
    const radius = Math.hypot(result.byId.get("c0")!.x, result.byId.get("c0")!.y);
    const angles = children.map((id) => result.byId.get(id)!.angle).sort((a, b) => a - b);
    const gaps = angles.map((angle, i) => (i === 0 ? angle + TAU - angles.at(-1)! : angle - angles[i - 1]));
    expect(Math.min(...gaps) * radius).toBeGreaterThanOrEqual(10 - 1e-6);
  });

  it("separates small roots that their weight would put closer than minArc", () => {
    const heavy = Array.from({ length: 60 }, (_, i) => `h${i}`);
    const small = ["s1", "s2", "s3"];
    const result = layout(
      ["heavy", ...small, ...heavy],
      heavy.map((id) => `heavy>${id}`),
      { minArc: 30, ringGap: 40 },
    );
    const [a, b] = ["s1", "s2"].map((id) => result.byId.get(id)!.angle);
    expect(distance(a, b) * 40).toBeGreaterThanOrEqual(30 - 1e-6);
  });

  it("lays out only the focus and its descendants, the focus at the center", () => {
    const result = layout(["r", "a", "b", "x", "y"], ["r>a", "r>b", "a>x", "b>x", "a>y"], { focusNodeId: "a" });
    expect([...result.byId.keys()].sort()).toEqual(["a", "x", "y"]);
    expect(result.byId.get("a")).toMatchObject({ rank: 0, x: 0, y: 0 });
    expect(result.links).toEqual(links("a>x", "a>y"));
  });

  it("takes a focused node's angle from its other parents only", () => {
    // y is a child of the focus and of x: it stays at x's angle, not pulled toward the center.
    const result = layout(["f", "x", "z", "y"], ["f>x", "f>z", "f>y", "x>y"], { focusNodeId: "f" });
    expect(result.byId.get("y")!.rank).toBe(2);
    expect(result.byId.get("y")!.angle).toBeCloseTo(result.byId.get("x")!.angle, 6);
  });

  it("folds a root: drops what only it reaches and keeps shared nodes through their other parent", () => {
    const result = layout(["w", "r", "f", "x"], ["w>f", "f>x", "r>x"], { collapsedRootId: "w" });
    expect([...result.byId.keys()].sort()).toEqual(["r", "w", "x"]);
    expect(result.links).toEqual(links("r>x"));
  });

  it("ignores a fold under a focus", () => {
    const result = layout(["w", "f"], ["w>f"], { focusNodeId: "w", collapsedRootId: "w" });
    expect([...result.byId.keys()].sort()).toEqual(["f", "w"]);
  });

  it("throws on a cycle, naming its nodes", () => {
    expect(() => layout(["r", "a", "b"], ["r>a", "a>b", "b>a"])).toThrow(/cycle.*a, b/);
  });

  it("throws on a link to an unknown node", () => {
    expect(() => layout(["r"], ["r>ghost"])).toThrow(/ghost/);
  });

  it("throws on an unknown focus", () => {
    expect(() => layout(["r"], [], { focusNodeId: "ghost" })).toThrow(/ghost/);
  });
});
