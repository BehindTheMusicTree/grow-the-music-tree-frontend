import { renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { useGenreSelectionTree, useGroupedGenreSelectionCounts } from "./useGenreSelection";
import { getArtistGenreFocus, useVisibleGenres } from "./useVisibleGenres";

vi.mock("./useGenreSelection", () => ({
  useGenreSelectionTree: vi.fn(),
  useGroupedGenreSelectionCounts: vi.fn(),
}));

const options = { scope: "reference" as const, getBackendBaseUrl: () => "https://grow.test" };
const artistUuid = "9b2e4f1a-3c5d-4e6f-8a7b-1c2d3e4f5a6b";
const query = (state: object) => ({ data: undefined, isError: false, isFetching: false, isLoading: false, isPending: false, refetch: vi.fn(), ...state });

beforeEach(() => {
  vi.mocked(useGenreSelectionTree).mockReset();
  vi.mocked(useGroupedGenreSelectionCounts).mockReset();
});

it("reports loading while the tree is pending", () => {
  vi.mocked(useGenreSelectionTree).mockReturnValue(query({ isPending: true }) as never);
  vi.mocked(useGroupedGenreSelectionCounts).mockReturnValue(query({ isPending: true }) as never);

  expect(renderHook(() => useVisibleGenres(options)).result.current.isLoading).toBe(true);
});

it("reports an error when artist counts fail, since the tree is then unfiltered", () => {
  vi.mocked(useGenreSelectionTree).mockReturnValue(query({ data: { nodes: [], edges: [], revision: "r1" } }) as never);
  vi.mocked(useGroupedGenreSelectionCounts).mockReturnValue(query({ isError: true }) as never);

  expect(renderHook(() => useVisibleGenres({ ...options, artistUuid })).result.current.isError).toBe(true);
});

it("reports an error without an artist when counts fail before any data loads, since the tree would size as zero", () => {
  vi.mocked(useGenreSelectionTree).mockReturnValue(query({ data: { nodes: [], edges: [], revision: "r1" } }) as never);
  vi.mocked(useGroupedGenreSelectionCounts).mockReturnValue(query({ isError: true }) as never);

  expect(renderHook(() => useVisibleGenres(options)).result.current.isError).toBe(true);
});

it("keeps the tree when a later counts refresh fails after counts loaded", () => {
  vi.mocked(useGenreSelectionTree).mockReturnValue(query({ data: { nodes: [], edges: [], revision: "r1" } }) as never);
  vi.mocked(useGroupedGenreSelectionCounts).mockReturnValue(query({ isError: true, data: { results: [] } }) as never);

  expect(renderHook(() => useVisibleGenres(options)).result.current.isError).toBe(false);
});

it.each([artistUuid, null])("refetches the tree and retries counts (%s)", (artist) => {
  const treeResult = Promise.resolve({});
  const tree = query({ data: { nodes: [], edges: [], revision: "r1" } });
  tree.refetch.mockReturnValue(treeResult);
  const counts = query({ isError: true });
  vi.mocked(useGenreSelectionTree).mockReturnValue(tree as never);
  vi.mocked(useGroupedGenreSelectionCounts).mockReturnValue(counts as never);

  const { result } = renderHook(() => useVisibleGenres({ ...options, artistUuid: artist }));
  expect(result.current.refetch()).toBe(treeResult);
  expect(counts.refetch).toHaveBeenCalledTimes(1);
});

it("retains every ancestor of an artist's genres across multiple parents", () => {
  expect(getArtistGenreFocus([
    { genreId: "child", catalogueCount: 1, playableCount: 0 },
    { genreId: "other", catalogueCount: 0, playableCount: 0 },
    { genreId: null, catalogueCount: 1, playableCount: 1 },
  ], [
    { parentId: "primary", childId: "child" },
    { parentId: "secondary", childId: "child" },
    { parentId: "root", childId: "primary" },
    { parentId: "root", childId: "secondary" },
  ])).toEqual(new Set(["child", "primary", "secondary", "root"]));
});
