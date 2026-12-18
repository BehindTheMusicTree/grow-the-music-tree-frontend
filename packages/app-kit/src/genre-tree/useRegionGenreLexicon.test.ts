import { describe, it, expect, beforeEach, vi } from "vitest";
import { renderHook } from "@testing-library/react";

const { fetchMock, useQueryWithParseMock } = vi.hoisted(() => ({
  fetchMock: vi.fn(),
  useQueryWithParseMock: vi.fn(),
}));

vi.mock("../transport/useFetchWrapper", () => ({
  useFetchWrapper: () => ({ fetch: fetchMock }),
}));

vi.mock("../transport/lib/use-query-with-parse", () => ({
  useQueryWithParse: (options: unknown) => useQueryWithParseMock(options),
}));

import { useRegionGenreLexicon } from "./useRegionGenreLexicon";
import { zRegionMapGenresResponse } from "@behindthemusictree/grow-api";

const getBackendBaseUrl = () => "https://backend.example.com";

const entry = (itemId: string, wikidataId: string, uuid: string) => ({
  itemId,
  wikidataId,
  uuid,
  name: `Genre ${itemId}`,
  treeName: "regional",
  genrePlaylistUuid: null,
  isUmbrella: false,
  viewsCount: 3,
});

const localOverview = entry("LOCAL:region-q10690", "LOCAL:region-q10690", "3f0d7b1e-8a3c-4d57-9a53-2b7f4f9c0a11");
const qidGenre = entry("Q11399", "Q11399", "5b2e4c9a-1d3f-4e6a-8b7c-9d0e1f2a3b4c");

describe("useRegionGenreLexicon", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useQueryWithParseMock.mockReturnValue({ data: undefined, isPending: true, isError: false });
  });

  it("parses the response keeping itemId for LOCAL graph IDs and QIDs", () => {
    const parsed = zRegionMapGenresResponse.parse([localOverview, qidGenre]);

    expect(parsed.map(({ itemId, uuid }) => ({ itemId, uuid }))).toEqual([
      { itemId: "LOCAL:region-q10690", uuid: localOverview.uuid },
      { itemId: "Q11399", uuid: qidGenre.uuid },
    ]);
  });

  it("stays disabled and not pending until enabled", () => {
    const { result } = renderHook(() => useRegionGenreLexicon(getBackendBaseUrl, false));

    expect(result.current).toEqual({ entries: [], isError: false, isPending: false });
    expect(useQueryWithParseMock.mock.calls[0][0].enabled).toBe(false);
  });

  it("loads the lexicon once with an infinite cache, forwarding the abort signal", async () => {
    const { result } = renderHook(() => useRegionGenreLexicon(getBackendBaseUrl, true));
    const options = useQueryWithParseMock.mock.calls[0][0];
    const signal = new AbortController().signal;

    expect(result.current).toEqual({ entries: [], isError: false, isPending: true });
    expect(options.queryKey).toEqual(["regionGenreLexicon"]);
    expect(options.schema).toBe(zRegionMapGenresResponse);
    expect(options.staleTime).toBe(Infinity);
    await options.queryFn({ signal });
    expect(fetchMock).toHaveBeenCalledWith("regions/map/genres/", true, false, { signal });
  });

  it("returns the parsed entries on success and flags an error on failure", () => {
    useQueryWithParseMock.mockReturnValue({ data: [localOverview, qidGenre], isPending: false, isError: false });
    expect(renderHook(() => useRegionGenreLexicon(getBackendBaseUrl, true)).result.current).toEqual({
      entries: [localOverview, qidGenre],
      isError: false,
      isPending: false,
    });

    useQueryWithParseMock.mockReturnValue({ data: undefined, isPending: false, isError: true });
    expect(renderHook(() => useRegionGenreLexicon(getBackendBaseUrl, true)).result.current).toEqual({
      entries: [],
      isError: true,
      isPending: false,
    });
  });
});
