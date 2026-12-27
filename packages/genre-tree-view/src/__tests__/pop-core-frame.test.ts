import { describe, expect, it } from "vitest";
import { isStrictRootDescendant, isZoomableNode, resolvePopCoreFrame, withoutRootDescendants } from "../pop-core-frame";
import type { GenreTreeNode } from "../types";

const NODES: GenreTreeNode[] = [
  { id: "pop", parentId: null, name: "Mainstream Pop", itemCount: 0 },
  { id: "dance-pop", parentId: "pop", name: "Dance Pop", itemCount: 0 },
  { id: "rock", parentId: null, name: "Rock", itemCount: 0 },
  { id: "punk", parentId: "rock", name: "Punk", itemCount: 0 },
  { id: "hardcore", parentId: "punk", name: "Hardcore", itemCount: 0 },
  { id: "metal", parentId: "rock", name: "Metal", itemCount: 0 },
  { id: "pop-rock", parentId: "rock", name: "Pop Rock", itemCount: 0, side: "pop" },
  { id: "soft-rock", parentId: "pop-rock", name: "Soft Rock", itemCount: 0 },
  { id: "pop-punk", parentId: "punk", name: "Pop Punk", itemCount: 0, side: "pop" },
];

const ids = (nodes: GenreTreeNode[]) => nodes.map((node) => node.id).sort();

describe("resolvePopCoreFrame", () => {
  it("centers the Mainstream Pop root and rings every other root's subtree without a focus", () => {
    const frame = resolvePopCoreFrame(NODES, null);
    expect(frame.center.id).toBe("pop");
    expect(frame.centerHasPopDisc).toBe(true);
    expect(ids(frame.centerNodes)).toEqual(["dance-pop", "pop"]);
    expect(ids(frame.ringNodes)).toEqual(["hardcore", "metal", "pop-punk", "pop-rock", "punk", "rock", "soft-rock"]);
  });

  it("throws without a focus when there's no Mainstream Pop root", () => {
    expect(() => resolvePopCoreFrame(NODES.slice(2), null)).toThrow(/Mainstream Pop/);
  });

  it("centers the focus node's pop child as a disc and rings its other children as roots", () => {
    const frame = resolvePopCoreFrame(NODES, "rock");
    expect(frame.center).toMatchObject({ id: "pop-rock", parentId: null });
    expect(frame.centerHasPopDisc).toBe(true);
    expect(ids(frame.centerNodes)).toEqual(["pop-rock", "soft-rock"]);
    expect(ids(frame.ringNodes)).toEqual(["hardcore", "metal", "pop-punk", "punk"]);
    expect(frame.ringNodes.filter((node) => node.parentId === null).map((node) => node.id).sort()).toEqual([
      "metal",
      "punk",
    ]);
  });

  it("centers the focus node itself, label only, when it has no pop child", () => {
    const frame = resolvePopCoreFrame(NODES, "pop");
    expect(frame.center.id).toBe("pop");
    expect(frame.centerHasPopDisc).toBe(false);
    expect(ids(frame.centerNodes)).toEqual(["pop"]);
    expect(frame.ringNodes).toEqual([{ ...NODES[1], parentId: null }]);
  });

  it("centers a childless focus node as a label-only disc with an empty ring", () => {
    const frame = resolvePopCoreFrame(NODES, "hardcore");
    expect(frame.center.id).toBe("hardcore");
    expect(frame.centerHasPopDisc).toBe(false);
    expect(frame.ringNodes).toEqual([]);
  });

  it("resolves a nested focus against that node's own children", () => {
    const frame = resolvePopCoreFrame(NODES, "punk");
    expect(frame.center).toMatchObject({ id: "pop-punk", parentId: null });
    expect(frame.ringNodes).toEqual([{ ...NODES[4], parentId: null }]);
  });

  it("throws on an unknown focus id", () => {
    expect(() => resolvePopCoreFrame(NODES, "nope")).toThrow(/Unknown/);
  });

  it("centers the focus node, label only, and rings all its children when it has two pop children", () => {
    const nodes: GenreTreeNode[] = [
      { id: "rnb", parentId: null, name: "R&B", itemCount: 0 },
      { id: "soul", parentId: "rnb", name: "Soul", itemCount: 0, side: "pop" },
      { id: "disco", parentId: "rnb", name: "Disco", itemCount: 0, side: "pop" },
      { id: "funk", parentId: "rnb", name: "Funk", itemCount: 0 },
    ];
    const frame = resolvePopCoreFrame(nodes, "rnb");
    expect(frame.center.id).toBe("rnb");
    expect(frame.centerHasPopDisc).toBe(false);
    expect(ids(frame.centerNodes)).toEqual(["rnb"]);
    expect(frame.ringNodes.map((node) => [node.id, node.parentId])).toEqual([
      ["soul", null],
      ["disco", null],
      ["funk", null],
    ]);
  });
});

describe("isZoomableNode", () => {
  it("accepts a top-level root with children other than Mainstream Pop", () => {
    expect(isZoomableNode(NODES, "rock")).toBe(true);
  });

  it("accepts a nested non-pop child of a zoomable node", () => {
    expect(isZoomableNode(NODES, "punk")).toBe(true);
  });

  it("accepts pop-side nodes and their descendants that have children", () => {
    expect(isZoomableNode(NODES, "pop-rock")).toBe(true);
    expect(isZoomableNode([...NODES, { id: "yacht", parentId: "soft-rock", name: "Yacht Rock", itemCount: 0 }], "soft-rock")).toBe(
      true,
    );
  });

  it("accepts Mainstream Pop and its descendants that have children", () => {
    const nodes = [...NODES, { id: "teen-pop", parentId: "dance-pop", name: "Teen Pop", itemCount: 0 }];
    expect(isZoomableNode(nodes, "pop")).toBe(true);
    expect(isZoomableNode(nodes, "dance-pop")).toBe(true);
  });

  it("accepts a node with more than one pop child", () => {
    const nodes = [
      ...NODES,
      { id: "power-pop", parentId: "rock", name: "Power Pop", itemCount: 0, side: "pop" as const },
    ];
    expect(isZoomableNode(nodes, "rock")).toBe(true);
  });

  it("rejects a node without children", () => {
    expect(isZoomableNode(NODES, "metal")).toBe(false);
  });

  it("rejects an unknown id", () => {
    expect(isZoomableNode(NODES, "nope")).toBe(false);
  });
});

describe("collapsible root frame helpers", () => {
  const ROOTS_BY_ID = new Map<string, string | null>([
    ["root-w", null],
    ["w-a", "root-w"],
    ["w-a-child", "root-w"],
    ["w-b", "root-w"],
    ["root-b", null],
  ]);
  const NODES: GenreTreeNode[] = [
    { id: "root-w", parentId: null, name: "World", itemCount: 4 },
    { id: "w-a", parentId: "root-w", name: "Celtic", itemCount: 2 },
    { id: "w-a-child", parentId: "w-a", name: "Irish", itemCount: 1 },
    { id: "w-b", parentId: "root-w", name: "Andean", itemCount: 1 },
    { id: "root-b", parentId: null, name: "Electronic", itemCount: 3 },
  ];

  it("counts only strict descendants of the root as in its subtree", () => {
    expect(isStrictRootDescendant(ROOTS_BY_ID, "root-w", "root-w")).toBe(false);
    expect(isStrictRootDescendant(ROOTS_BY_ID, "root-w", "w-a-child")).toBe(true);
    expect(isStrictRootDescendant(ROOTS_BY_ID, "root-w", "root-b")).toBe(false);
  });

  it("removes the root's descendants and keeps the root and the other roots", () => {
    expect(withoutRootDescendants(NODES, "root-w").map((node) => node.id)).toEqual(["root-w", "root-b"]);
  });
});
