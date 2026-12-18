import { describe, it, expect } from "vitest";
import type { GenreSelectionNode } from "./useGenreSelection";
import { projectWorldSubtree } from "./worldSubtree";

const WORLD_QID = "Q205049";
const WORLD = "00000000-0000-4000-8000-0000000000a0";
const ANDES = "00000000-0000-4000-8000-0000000000a1";
const CHILD = "00000000-0000-4000-8000-0000000000a2";
const ROCK = "00000000-0000-4000-8000-0000000000a3";
const POP = "00000000-0000-4000-8000-0000000000a4";

const node = (uuid: string, name: string, overrides: Partial<GenreSelectionNode> = {}): GenreSelectionNode => ({
  uuid, name, treeName: "global", displayParentId: null, rootId: uuid, scene: null, isUnacceptedRoot: false,
  tmtId: null, side: null, isUmbrella: false, wikidataId: null, viewsCount: 0, ...overrides,
});

const nodes = [
  node(POP, "Pop"),
  node(ROCK, "Rock", { displayParentId: POP, rootId: POP }),
  node(WORLD, "World", { wikidataId: WORLD_QID }),
  node(ANDES, "Andes", { displayParentId: WORLD, rootId: WORLD }),
  node(CHILD, "Child", { displayParentId: ANDES, rootId: WORLD }),
];

describe("projectWorldSubtree", () => {
  it("keeps the root and drops its descendants while collapsed", () => {
    const projection = projectWorldSubtree(nodes, WORLD_QID, false);

    expect(projection.displayNodes.map((n) => n.uuid)).toEqual([POP, ROCK, WORLD]);
    expect(projection.maxRadiusRootId).toBe(WORLD);
    expect([...projection.descendantUuids].sort()).toEqual([ANDES, CHILD].sort());
  });

  it("keeps every node and no forced radius when expanded", () => {
    const projection = projectWorldSubtree(nodes, WORLD_QID, true);

    expect(projection.displayNodes).toEqual(nodes);
    expect(projection.maxRadiusRootId).toBeNull();
  });

  it("does not change the input nodes", () => {
    const snapshot = structuredClone(nodes);
    projectWorldSubtree(nodes, WORLD_QID, false);

    expect(nodes).toEqual(snapshot);
  });

  it("is inert when the root is absent from the accepted nodes", () => {
    const withoutWorld = nodes.filter((n) => n.uuid !== WORLD);
    const projection = projectWorldSubtree(withoutWorld, WORLD_QID, false);

    expect(projection.displayNodes).toEqual(withoutWorld);
    expect(projection.maxRadiusRootId).toBeNull();
    expect(projection.descendantUuids.size).toBe(0);
  });

  it("is inert without a root identifier", () => {
    const projection = projectWorldSubtree(nodes, undefined, false);

    expect(projection.displayNodes).toEqual(nodes);
    expect(projection.maxRadiusRootId).toBeNull();
  });

  it("terminates on a cycle in displayParentId", () => {
    const cyclic = [
      node(WORLD, "World", { wikidataId: WORLD_QID, displayParentId: ANDES }),
      node(ANDES, "Andes", { displayParentId: WORLD }),
    ];
    const projection = projectWorldSubtree(cyclic, WORLD_QID, false);

    expect(projection.displayNodes.map((n) => n.uuid)).toEqual([WORLD]);
    expect([...projection.descendantUuids]).toEqual([ANDES]);
  });
});
