import { describe, it, expect } from "vitest";
import { QueryClient } from "@tanstack/react-query";

import { makeGenreUuid } from "../../../testing";
import { makeSongEndpoints } from "./endpoints";
import { makeSongQueryKeys, genreSelectionTrackQueryKey } from "./queryKeys";
import { makeSongEndpoints as barrelMakeEndpoints, makeSongQueryKeys as barrelMakeQueryKeys } from "./index";

const uuid = "b1e6a1c8-0e3d-4d3d-9d2e-2f6c1a2b3c4d";

describe("makeSongEndpoints", () => {
  it("builds list/detail/delete URLs", () => {
    const endpoints = makeSongEndpoints();
    expect(endpoints.list()).toBe("library/songs/");
    expect(endpoints.detail(uuid)).toBe(`library/songs/${uuid}/`);
    expect(endpoints.delete(uuid)).toBe(`library/songs/${uuid}/`);
  });
});

describe("makeSongQueryKeys", () => {
  it("builds query keys prefixed by scope", () => {
    const keys = makeSongQueryKeys("reference");
    expect(keys.all).toEqual(["referenceSongs"]);
    expect(keys.list(3)).toEqual(["referenceSongs", "list", 3]);
    expect(keys.detail(uuid)).toEqual(["referenceSongs", "detail", uuid]);
    expect(keys.byGenre("https://b", makeGenreUuid(uuid))).toEqual(["referenceSongs", "https://b", "genre", uuid]);
  });
});

describe("index barrel", () => {
  it("re-exports the makers", () => {
    expect(barrelMakeEndpoints).toBe(makeSongEndpoints);
    expect(barrelMakeQueryKeys).toBe(makeSongQueryKeys);
  });
});

describe("song search and history contracts", () => {
  it("builds search and history URLs and keys", () => {
    expect(makeSongEndpoints().search()).toBe("library/songs/search/");
    expect(makeSongEndpoints().history(uuid)).toBe(`library/songs/${uuid}/history/`);
    expect(makeSongQueryKeys("reference").history(uuid)).toEqual(["referenceSongs", "history", uuid]);
    expect(makeSongQueryKeys("reference").search({ q: "ab", limit: 8 })).toEqual([
      "referenceSongs",
      "search",
      { q: "ab", limit: 8 },
    ]);
  });
});

describe("selection track lists and Grow's optimistic song edits", () => {
  it("are found by the byGenre prefix Grow edits through, for the same backend only", () => {
    const client = new QueryClient();
    const selection = { genre: makeGenreUuid("rock"), selection: { coverage: "genreOnly" as const } };
    const page = { pages: [{ tracks: [{ uuid: "s1" }], total: 1, nextPage: null }], pageParams: [undefined] };
    client.setQueryData(genreSelectionTrackQueryKey("reference", "https://grow", selection, "catalogue", undefined), page);
    client.setQueryData(genreSelectionTrackQueryKey("reference", "https://other", selection, "catalogue", undefined), page);
    client.setQueryData(makeSongQueryKeys("reference").list(1), page);

    const matched = client.getQueriesData({ queryKey: [makeSongQueryKeys("reference").all[0], "https://grow", "genre"] });

    expect(matched.map(([key]) => key)).toEqual([
      expect.arrayContaining(["referenceSongs", "https://grow", "genre"]),
    ]);
  });
});
