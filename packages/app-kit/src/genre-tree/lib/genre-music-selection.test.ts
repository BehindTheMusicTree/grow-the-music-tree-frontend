import { describe, expect, it } from "vitest";
import { defaultGenreMusicSelection, genreMusicCount, genreMusicQueryParams, genreMusicSelectionKey, genrePlaylistTrackCount } from "./genre-music-selection";

const global = { genreOnlyTracksCount: 2, genreAndSubgenresTracksCount: { global: 5, regional: 7, all: 9 } };
const regional = { genreOnlyTracksCount: 1, genreAndSubgenresTracksCount: { all: 4 } };

describe("genre music selections", () => {
  it("uses global scope for global genres and all for regional genres", () => {
    expect(defaultGenreMusicSelection(global)).toEqual({ coverage: "genreAndSubgenres", subgenres: "global" });
    expect(defaultGenreMusicSelection(regional)).toEqual({ coverage: "genreAndSubgenres", subgenres: "all" });
    expect(genreMusicCount(global)).toBe(5);
    expect(genreMusicCount(regional)).toBe(4);
  });

  it("selects complete counts without adding overlapping scopes", () => {
    expect(genreMusicCount(global, { coverage: "genreOnly" })).toBe(2);
    expect(genreMusicCount(global, { coverage: "genreAndSubgenres", subgenres: "regional" })).toBe(7);
    expect(genreMusicCount(global, { coverage: "genreAndSubgenres", subgenres: "all" })).toBe(9);
    expect(() => genreMusicCount(regional, { coverage: "genreAndSubgenres", subgenres: "global" })).toThrow("Regional");
  });

  it("encodes query params and distinct cache identities", () => {
    expect(genreMusicQueryParams()).toEqual({});
    expect(genreMusicSelectionKey()).toEqual([]);
    expect(genreMusicQueryParams({ coverage: "genreOnly" })).toEqual({ coverage: "genre_only" });
    expect(genreMusicSelectionKey({ coverage: "genreOnly" })).toEqual(["genreOnly"]);
    for (const subgenres of ["global", "regional", "all"] as const) {
      const selection = { coverage: "genreAndSubgenres" as const, subgenres };
      expect(genreMusicQueryParams(selection)).toEqual({ coverage: "genre_and_subgenres", subgenres });
      expect(genreMusicSelectionKey(selection)).toEqual(["genreAndSubgenres", subgenres]);
    }
  });

  it("uses explicit membership when present and preserves personal playlist totals", () => {
    expect(genrePlaylistTrackCount({ tracksCount: 99, ...global })).toBe(5);
    expect(genrePlaylistTrackCount({ tracksCount: 99 })).toBe(99);
    expect(() => genrePlaylistTrackCount({ tracksCount: 99, genreOnlyTracksCount: 2 })).toThrow("Incomplete");
    expect(() => genrePlaylistTrackCount({ tracksCount: 99, genreAndSubgenresTracksCount: { all: 2 } })).toThrow("Incomplete");
  });
});
