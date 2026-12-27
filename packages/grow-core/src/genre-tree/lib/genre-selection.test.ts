import { describe, expect, it } from "vitest";
import { GenreUuidSchema } from "../schemas/ids";
import { getGenreSelectionCursor, genreSelectionTrackParams, toCriteriaMinimum, type GenreSelection } from "./genre-selection";
import type { GenreSelectionNode } from "../useGenreSelection";

const genre = GenreUuidSchema.parse("33333333-3333-4333-8333-333333333333");
const selection: GenreSelection = {
  genre,
  artistUuid: "11111111-1111-4111-8111-111111111111",
  selection: { coverage: "genreAndSubgenres", subgenres: "all" },
};

describe("genre selection transport parameters", () => {
  it("keeps the selection and order but replaces the anchor with the opaque cursor", () => {
    const from = "22222222-2222-4222-8222-222222222222";
    const page = { from, withTotal: true, pageSize: 10, ordering: "title" } as const;
    const filters = { genre, coverage: "genre_and_subgenres", subgenres: "all", artist: selection.artistUuid };
    expect(genreSelectionTrackParams(selection, "playable", page)).toEqual({
      ...filters, ordering: "title", page_size: 10, playable: true, from, with_total: true,
    });
    const cursor = getGenreSelectionCursor("https://upstream.test/v1/library/songs/selection/?cursor=opaque%2Btoken%3D&genre=ignored");
    expect(genreSelectionTrackParams(selection, "playable", { ...page, cursor: cursor! })).toEqual({
      ...filters, ordering: "title", page_size: 10, playable: true, cursor: "opaque+token=",
    });
  });

  it("leaves availability and coverage unrestricted for the genreless catalogue", () => {
    expect(genreSelectionTrackParams({ genre: "genreless" }, "catalogue", { pageSize: 10 })).toEqual({
      genre: "genreless", page_size: 10, playable_first: true,
    });
    expect(genreSelectionTrackParams({ genre: "genreless" }, "catalogue", { pageSize: 10, cursor: "next" })).toEqual({
      genre: "genreless", page_size: 10, playable_first: true, cursor: "next",
    });
    expect(getGenreSelectionCursor(null)).toBeNull();
    expect(() => getGenreSelectionCursor("?page=2")).toThrow("Invalid continuation");
    expect(() => getGenreSelectionCursor("?cursor=one&cursor=two")).toThrow("Invalid continuation");
  });
});

describe("toCriteriaMinimum", () => {
  const node = {
    uuid: "33333333-3333-4333-8333-333333333333",
    name: "Rock",
    treeName: "global",
    displayParentId: null,
    rootId: null,
    classificationRootId: null,
    scene: null,
    isUnacceptedRoot: false,
    tmtId: null,
    side: "core",
    isUmbrella: false,
    wikidataId: "Q11399",
    viewsCount: 0,
  } satisfies GenreSelectionNode;

  it("keeps the uuid, name, side and wikidataId of the node", () => {
    expect(toCriteriaMinimum(node)).toEqual({ uuid: node.uuid, name: "Rock", side: "core", wikidataId: "Q11399" });
  });

  it("fails on a node whose side is not a tree side", () => {
    expect(() => toCriteriaMinimum({ ...node, side: "middle" })).toThrow();
  });
});
