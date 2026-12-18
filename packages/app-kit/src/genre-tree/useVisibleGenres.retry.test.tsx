import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { genreQueryKeys } from "./api/genres/queryKeys";
import { GenreCatalogueCountsSchema } from "./schemas/genre-music";
import { GenreUuidSchema } from "./schemas/ids";
import { useGenrePlayCounts } from "./useGenreSelection";
import { useVisibleGenres } from "./useVisibleGenres";

const { tree, counts, playback } = vi.hoisted(() => ({ tree: vi.fn(), counts: vi.fn(), playback: { ready: true, key: "FR" } }));
vi.mock("../auth/SessionContext", () => ({ useSession: () => ({ sessionRestored: true }) }));
vi.mock("../transport/useFetchWrapper", () => ({ useFetchWrapper: () => ({ fetch: tree }) }));
vi.mock("../transport/PlaybackContext", () => ({ usePlaybackContext: () => playback }));
vi.mock("../transport/usePlaybackFetch", () => ({ usePlaybackFetch: () => ({ fetchBound: counts }) }));

beforeEach(() => {
  playback.ready = true;
  tree.mockReset().mockResolvedValue({ revision: "33333333-3333-4333-8333-333333333333", nodes: [], edges: [] });
  counts.mockReset().mockResolvedValue({ results: [] });
});

function renderVisibleGenres() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderHook(() => useVisibleGenres({
    scope: "reference", artistUuid: "11111111-1111-4111-8111-111111111111", getBackendBaseUrl: () => "https://grow.test",
  }), {
    wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
}

it("waits for the recovered tree revision before loading artist counts on retry", async () => {
  tree.mockRejectedValueOnce(new Error("Tree unavailable"));
  const { result } = renderVisibleGenres();
  await waitFor(() => expect(result.current.isError).toBe(true));
  await act(async () => { await result.current.refetch(); });
  await waitFor(() => expect(result.current.focusUuids).toEqual(new Set()));
  expect(tree).toHaveBeenCalledTimes(2);
  expect(counts).toHaveBeenCalledTimes(1);
  expect(counts.mock.invocationCallOrder[0]).toBeGreaterThan(tree.mock.invocationCallOrder[1]);
});

it("does not retry counts with a cached revision until playback is ready", async () => {
  playback.ready = false;
  const { result, rerender } = renderVisibleGenres();
  await waitFor(() => expect(result.current.revision).not.toBeNull());
  await act(async () => { await result.current.refetch(); });
  expect(tree).toHaveBeenCalledTimes(2);
  expect(counts).not.toHaveBeenCalled();
  playback.ready = true;
  rerender();
  await waitFor(() => expect(result.current.focusUuids).toEqual(new Set()));
  expect(counts).toHaveBeenCalledTimes(1);
});

it("refreshes play counts read under referenceGenres when its public prefix is invalidated", async () => {
  const genre = GenreUuidSchema.parse("22222222-2222-4222-8222-222222222222");
  const catalogue = GenreCatalogueCountsSchema.parse({ genreOnlyTracksCount: 1, genreAndSubgenresTracksCount: { all: 1 } });
  let playable = 0;
  counts.mockImplementation(async (path: string) => {
    const row = { genreId: genre, catalogueCount: 1, playableCount: playable };
    return path === "genres/selection-counts/grouped/" ? { results: [row] } : row;
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { result } = renderHook(() => ({
    visible: useVisibleGenres({ scope: "reference", artistUuid: "11111111-1111-4111-8111-111111111111", getBackendBaseUrl: () => "https://grow.test" }),
    playCounts: useGenrePlayCounts({ scope: "reference", getBackendBaseUrl: () => "https://grow.test" }, genre, catalogue, "11111111-1111-4111-8111-111111111111"),
  }), {
    wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
  const expectedCounts = (count: number) => ({ genreOnlyTracksCount: count, genreAndSubgenresTracksCount: { all: count } });
  await waitFor(() => expect(result.current.playCounts).toEqual(expectedCounts(0)));
  playable = 1;
  await act(async () => { await client.invalidateQueries({ queryKey: genreQueryKeys.reference.all }); });
  await waitFor(() => expect(result.current.playCounts).toEqual(expectedCounts(1)));
  expect(result.current.visible.countsByGenreId.get(genre)?.playableCount).toBe(1);
  expect(tree).toHaveBeenCalledTimes(2);
});
