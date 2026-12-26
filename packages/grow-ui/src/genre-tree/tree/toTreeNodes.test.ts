import { describe, it, expect } from "vitest";
import {
  buildGenreClassification,
  expandOccurrences,
  type GenreSelectionCount,
  type GenreSelectionEdge,
  type GenreSelectionNode,
} from "@behindthemusictree/grow-core/genre-tree";
import { toGraphNodes, toTreeNodes } from "./toTreeNodes";

const ROCK = "00000000-0000-4000-8000-000000000002";
const PUNK = "00000000-0000-4000-8000-000000000003";

const genre = (overrides: Partial<GenreSelectionNode>): GenreSelectionNode => ({
  uuid: ROCK,
  name: "Rock",
  treeName: "global",
  displayParentId: null,
  rootId: null,
  classificationRootId: null,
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

const link = (parentId: string, childId: string): GenreSelectionEdge => ({ parentId, childId, type: "classification" });
/** Every genre without an incoming edge is its own root. */
const classify = (nodes: GenreSelectionNode[], edges: GenreSelectionEdge[] = []) =>
  buildGenreClassification(
    nodes.map((node) => (edges.some((edge) => edge.childId === node.uuid) ? node : { ...node, classificationRootId: node.uuid })),
    edges,
  );
const treeNodes = (nodes: GenreSelectionNode[], edges: GenreSelectionEdge[] = [], metric: "songs" | "views" = "songs", focus?: ReadonlySet<string>) => {
  const classification = classify(nodes, edges);
  return toTreeNodes(expandOccurrences(classification), classification, counts, metric, focus);
};

describe("toTreeNodes", () => {
  it("maps a genre to a tree node keyed by its path and naming its genre", () => {
    const [, node] = treeNodes(
      [genre({}), genre({ uuid: PUNK, name: "Punk", isUmbrella: true, scene: "underground" })],
      [link(ROCK, PUNK)],
    );
    expect(node).toMatchObject({ id: `${ROCK}.${PUNK}`, parentId: ROCK, genreId: PUNK, name: "Punk", umbrella: true, scene: "underground", wikidataId: "Q11399", tmtId: "tmtg_zs7ty43dt0" });
  });

  it("draws a genre with several parents once per path", () => {
    const POP = "00000000-0000-4000-8000-000000000004";
    const nodes = treeNodes(
      [genre({}), genre({ uuid: POP }), genre({ uuid: PUNK, classificationRootId: ROCK })],
      [link(ROCK, PUNK), link(POP, PUNK)],
    );
    expect(nodes.filter((node) => node.genreId === PUNK).map((node) => node.id)).toEqual([`${ROCK}.${PUNK}`, `${POP}.${PUNK}`]);
  });

  it("sizes by the catalogue count for the songs metric and by views otherwise", () => {
    expect(treeNodes([genre({})])[0].itemCount).toBe(3);
    expect(treeNodes([genre({})], [], "views")[0].itemCount).toBe(900);
  });

  it("keeps a side on the first ring only, and leaves it unset when grow sends none", () => {
    expect(treeNodes([genre({}), genre({ uuid: PUNK, side: "pop" })], [link(ROCK, PUNK)]).map((node) => node.side)).toEqual([undefined, "pop"]);
    expect(treeNodes([genre({ side: "pop" })])[0].side).toBeUndefined();
  });

  it("mutes the nodes outside the artist's footprint only when a footprint is given", () => {
    const nodes = [genre({}), genre({ uuid: PUNK })];
    expect(treeNodes(nodes).map((node) => node.muted)).toEqual([undefined, undefined]);
    expect(treeNodes(nodes, [], "songs", new Set([ROCK])).map((node) => node.muted)).toEqual([false, true]);
  });

  it("fails on a scene the renderer does not know", () => {
    expect(() => treeNodes([genre({ scene: "mainstream" })])).toThrow();
  });
});

describe("toGraphNodes", () => {
  it("draws each genre once, colored by its root", () => {
    const classification = classify(
      [genre({}), genre({ uuid: PUNK, classificationRootId: ROCK })],
      [link(ROCK, PUNK)],
    );
    expect(toGraphNodes(classification, counts, "songs").map(({ id, colorRootId }) => [id, colorRootId])).toEqual([
      [ROCK, ROCK],
      [PUNK, ROCK],
    ]);
  });
});
