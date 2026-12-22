import { describe, it, expect } from "vitest";

import { makeGenrePlaylistUuid } from "../../testing";
import { genrePlaylistQueryKeys } from "./queryKeys";

const u = makeGenrePlaylistUuid("u");

describe("genrePlaylistQueryKeys", () => {
  it("threads the base URL into reference-scope keys", () => {
    expect(genrePlaylistQueryKeys.reference.list("https://b", 1)).toEqual([
      "referenceGenrePlaylists",
      "https://b",
      "list",
      1,
    ]);
    expect(genrePlaylistQueryKeys.reference.full("https://b")).toEqual(["referenceGenrePlaylists", "https://b", "full"]);
    expect(genrePlaylistQueryKeys.reference.detail("https://b", u)).toEqual([
      "referenceGenrePlaylists",
      "https://b",
      u,
    ]);
  });
});
