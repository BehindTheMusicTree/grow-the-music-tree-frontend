import { describe, expect, it } from "vitest";

import { GenreCatalogueCountsSchema } from "./genre-music";

describe("genre music summaries", () => {
  it("accepts global and regional scopes", () => {
    expect(GenreCatalogueCountsSchema.safeParse({
      genreOnlyTracksCount: 1,
      genreAndSubgenresTracksCount: { global: 2, regional: 3, all: 4 },
    }).success).toBe(true);
  });

  it("rejects missing, partial and invalid counts", () => {
    for (const value of [
      {},
      { genreOnlyTracksCount: 0, genreAndSubgenresTracksCount: { global: 1, all: 1 } },
      { genreOnlyTracksCount: -1, genreAndSubgenresTracksCount: { all: 1 } },
      { genreOnlyTracksCount: 0, genreAndSubgenresTracksCount: { all: 1.5 } },
      { genreOnlyTracksCount: 2, genreAndSubgenresTracksCount: { all: 1 } },
      { genreOnlyTracksCount: 0, genreAndSubgenresTracksCount: { global: 2, regional: 1, all: 1 } },
    ]) expect(GenreCatalogueCountsSchema.safeParse(value).success).toBe(false);
  });
});
