import { describe, it, expect, beforeEach, vi } from "vitest";
import { renderHook } from "@testing-library/react";

const { fetchMock, useQueryWithParseMock, invalidateQueriesMock } = vi.hoisted(() => ({
  fetchMock: vi.fn(),
  useQueryWithParseMock: vi.fn(),
  invalidateQueriesMock: vi.fn(),
}));

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    useQueryClient: () => ({ invalidateQueries: invalidateQueriesMock }),
  };
});

vi.mock("../transport/useFetchWrapper", () => ({
  useFetchWrapper: () => ({ fetch: fetchMock }),
}));

vi.mock("../transport/lib/use-query-with-parse", () => ({
  useQueryWithParse: (options: unknown) => useQueryWithParseMock(options),
}));

import { useListFullGenrePlaylists, useInvalidateAllGenrePlaylistQueries } from "./useGenrePlaylist";

const getBackendBaseUrl = () => "https://backend.example.com";

describe("useGenrePlaylist", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("useListFullGenrePlaylists", () => {
    it("loads the reference tree with exactly one request to the tree endpoint", async () => {
      fetchMock.mockResolvedValue([{ uuid: "gp1" }]);
      renderHook(() => useListFullGenrePlaylists("reference", getBackendBaseUrl));
      const { queryKey, queryFn } = useQueryWithParseMock.mock.calls[0][0];

      expect(queryKey).toEqual(["referenceGenrePlaylists", "https://backend.example.com", "full", "genreMusicV1"]);

      const result = await queryFn();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledWith("genre-playlists/tree/", true, false, {}, { treeName: "global" });
      expect(result).toEqual([{ uuid: "gp1" }]);
    });

    it("rejects an invalid scope before any request", () => {
      expect(() => renderHook(() => useListFullGenrePlaylists("invalid" as never, getBackendBaseUrl))).toThrow(/reference scope/);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("invalidateFullGenrePlaylists invalidates the scoped full query key", () => {
      const { result } = renderHook(() => useListFullGenrePlaylists("reference", getBackendBaseUrl));

      result.current.invalidateFullGenrePlaylists();

      expect(invalidateQueriesMock).toHaveBeenCalledWith({
        queryKey: ["referenceGenrePlaylists", "https://backend.example.com", "full", "genreMusicV1"],
      });
    });
  });

  describe("useInvalidateAllGenrePlaylistQueries", () => {
    it("returns a function that invalidates the reference genre playlist and reference songs query keys", () => {
      const { result } = renderHook(() => useInvalidateAllGenrePlaylistQueries());

      result.current();

      expect(invalidateQueriesMock).toHaveBeenCalledWith({ queryKey: ["referenceGenrePlaylists"] });
      expect(invalidateQueriesMock).toHaveBeenCalledWith({ queryKey: ["referenceSongs"] });
      expect(invalidateQueriesMock).toHaveBeenCalledTimes(2);
    });

    it("returns a promise that resolves only once every invalidation has resolved", async () => {
      let finishRefetch!: () => void;
      invalidateQueriesMock.mockReturnValueOnce(new Promise<void>((resolve) => (finishRefetch = resolve)));
      const { result } = renderHook(() => useInvalidateAllGenrePlaylistQueries());

      let resolved = false;
      const settled = result.current().then(() => (resolved = true));
      await Promise.resolve();

      expect(resolved).toBe(false);
      finishRefetch();
      await settled;
      expect(resolved).toBe(true);
    });
  });
});
