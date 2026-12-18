import { describe, it, expect } from "vitest";
import type { GenreSelectionCount, GenreSelectionNode } from "@behindthemusictree/grow-core/genre-tree";
import { toTreeNodes } from "./toTreeNodes";

const ROCK = "00000000-0000-4000-8000-000000000002";
const PUNK = "00000000-0000-4000-8000-000000000003";

const genre = (overrides: Partial<GenreSelectionNode>): GenreSelectionNode => ({
  uuid: ROCK,
  name: "Rock",
  treeName: "global",
  displayParentId: null,
  rootId: null,
  scene: null,
  isUnacceptedRoot: false,
  tmtId: "tmtg_zs7ty43dt0",
  side: "core",
  isUmbrella: false,
  wikidataId: "Q11399",
  viewsCount: 900,
  ...overrides,
});

const counts = new Map<string | null, GenreSelectionCount>([[ROCK, { genreId: ROCK, catalogueCount: 3, playableCount: 2 }]]);

describe("toTreeNodes", () => {
  it("maps a genre to a tree node keyed by its uuid", () => {
    const [node] = toTreeNodes([genre({ displayParentId: ROCK, uuid: PUNK, name: "Punk", isUmbrella: true, scene: "underground" })], counts, "songs");
    expect(node).toMatchObject({ id: PUNK, parentId: ROCK, name: "Punk", umbrella: true, scene: "underground", wikidataId: "Q11399", tmtId: "tmtg_zs7ty43dt0" });
  });

  it("sizes by the catalogue count for the songs metric and by views otherwise", () => {
    expect(toTreeNodes([genre({})], counts, "songs")[0].itemCount).toBe(3);
    expect(toTreeNodes([genre({})], counts, "views")[0].itemCount).toBe(900);
  });

  it("keeps a root side, and leaves it unset when grow sends none", () => {
    expect(toTreeNodes([genre({ side: "pop" })], counts, "songs")[0].side).toBe("pop");
    expect(toTreeNodes([genre({ side: null })], counts, "songs")[0].side).toBeUndefined();
  });

  it("mutes the nodes outside the artist's footprint only when a footprint is given", () => {
    const nodes = [genre({}), genre({ uuid: PUNK })];
    expect(toTreeNodes(nodes, counts, "songs").map((node) => node.muted)).toEqual([undefined, undefined]);
    expect(toTreeNodes(nodes, counts, "songs", new Set([ROCK])).map((node) => node.muted)).toEqual([false, true]);
  });

  it("forces the maximum radius only on the given root", () => {
    const [root, child] = toTreeNodes([genre({ uuid: ROCK }), genre({ uuid: PUNK })], counts, "songs", undefined, ROCK);

    expect(root.forceMaxRootRadius).toBe(true);
    expect(child).not.toHaveProperty("forceMaxRootRadius");
  });

  it("keeps the real item count of the forced root", () => {
    const [root] = toTreeNodes([genre({ uuid: ROCK })], counts, "songs", undefined, ROCK);

    expect(root.itemCount).toBe(3);
  });

  it("fails on a scene the renderer does not know", () => {
    expect(() => toTreeNodes([genre({ scene: "mainstream" })], counts, "songs")).toThrow();
  });
});
