import { describe, it, expect } from "vitest";
import type { GenreSelectionCount, GenreSelectionNode } from "@behindthemusictree/grow-core/genre-tree";
import { genreNodeSize } from "./size-metric";

const node = { uuid: "gp1", viewsCount: 900 } as GenreSelectionNode;
const count = { genreId: "gp1", catalogueCount: 3, playableCount: 2 } as GenreSelectionCount;

describe("genreNodeSize", () => {
  it("returns the catalogue count for the songs metric", () => {
    expect(genreNodeSize(node, count, "songs")).toBe(3);
  });

  it("sizes as 0 for the songs metric until the grouped count has loaded", () => {
    expect(genreNodeSize(node, undefined, "songs")).toBe(0);
  });

  it("returns the node's views count for the views metric, whatever the count", () => {
    expect(genreNodeSize(node, count, "views")).toBe(900);
    expect(genreNodeSize(node, undefined, "views")).toBe(900);
  });
});
