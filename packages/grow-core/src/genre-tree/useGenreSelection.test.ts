import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { GenreUuidSchema } from "./schemas/ids";
import { GenreCatalogueCountsSchema } from "./schemas/genre-music";
import { genreSelectionQueryKeys } from "./api/genres/queryKeys";
import { useGenreSelectionCounts, useGenreSelectionTree, useGenrePlayCounts, useGenrePlayCountsState, useGroupedGenreSelectionCounts } from "./useGenreSelection";

type QueryContext = { signal: AbortSignal };
const { fetch, session, treeQuery, playbackQuery } = vi.hoisted(() => ({
  fetch: vi.fn(),
  treeQuery: vi.fn<(options: { enabled: boolean; queryFn: (ctx: QueryContext) => unknown }) => void>(),
  playbackQuery: vi.fn<(options: {
    enabled: boolean;
    queryKey: unknown[];
    queryFn: (request: ReturnType<typeof vi.fn>, ctx: QueryContext) => unknown;
    placeholderData?: (previous: unknown, previousQuery: { queryKey: unknown[] } | undefined) => unknown;
  }) => void>(),
  session: { sessionRestored: false, session: { accessToken: "token" } },
}));
vi.mock("../auth/SessionContext", () => ({ useSession: () => session }));
vi.mock("../transport/useFetchWrapper", () => ({ useFetchWrapper: () => ({ fetch }) }));
vi.mock("../transport/lib/use-query-with-parse", () => ({ useQueryWithParse: treeQuery }));
vi.mock("../transport/lib/use-playback-query", () => ({ usePlaybackQuery: playbackQuery }));

const options = { scope: "reference" as const, getBackendBaseUrl: () => "https://grow.test" };
const genre = GenreUuidSchema.parse("33333333-3333-4333-8333-333333333333");
const artist = "11111111-1111-4111-8111-111111111111";
const context = { signal: new AbortController().signal };

it("requests the reference genre tree without a session", () => {
  session.sessionRestored = false;
  renderHook(() => useGenreSelectionTree(options));
  const tree = treeQuery.mock.lastCall![0];
  expect(tree.enabled).toBe(true);
  tree.queryFn(context);
  expect(fetch).toHaveBeenCalledWith("genres/tree/", true, false, context);
});

it("refuses a forced personal scope before any request, even with a session", () => {
  session.sessionRestored = true;
  treeQuery.mockClear();
  playbackQuery.mockClear();
  fetch.mockClear();
  const personal = { ...options, scope: "me" as const };
  // @ts-expect-error genre selection only exists on the reference scope
  expect(() => renderHook(() => useGenreSelectionTree(personal))).toThrow(/reference scope/);
  // @ts-expect-error genre selection only exists on the reference scope
  expect(() => renderHook(() => useGenreSelectionCounts(personal, null))).toThrow(/reference scope/);
  // @ts-expect-error genre selection only exists on the reference scope
  expect(() => renderHook(() => useGroupedGenreSelectionCounts(personal, artist, "r1"))).toThrow(/reference scope/);
  expect(treeQuery).not.toHaveBeenCalled();
  expect(playbackQuery).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it("requests selection counts with genre filters and grouped counts only after a tree revision", () => {
  renderHook(() => [
    useGenreSelectionCounts(options, null),
    useGroupedGenreSelectionCounts(options, artist, null),
    useGenreSelectionCounts(options, { genre, artistUuid: artist, selection: { coverage: "genreAndSubgenres", subgenres: "all" } }),
    useGroupedGenreSelectionCounts(options, artist, "r1"),
  ]);
  expect(playbackQuery.mock.calls.map(([query]) => query.enabled)).toEqual([false, false, true, true]);
  for (const [query] of playbackQuery.mock.calls.slice(2)) query.queryFn(fetch, context);
  // Counts report their failure locally (panel or tree failed + Retry); the global popup must not cover that.
  expect(fetch).toHaveBeenCalledWith("genres/selection-counts/", true, false, context, {
    genre, artist, coverage: "genre_and_subgenres", subgenres: "all",
  }, false, true);
  expect(fetch).toHaveBeenCalledWith("genres/selection-counts/grouped/", true, false, context, { artist }, false, true);
});

it("keeps the previous grouped counts of the same artist across a tree revision only", () => {
  renderHook(() => useGroupedGenreSelectionCounts(options, artist, "r2"));
  const { placeholderData } = playbackQuery.mock.lastCall![0];
  const previous = { results: [] };
  const queryFor = (artistUuid: string | null, revision: string) => ({
    queryKey: [...genreSelectionQueryKeys.groupedCounts("reference", "https://grow.test", artistUuid), revision, "FR"],
  });

  expect(placeholderData!(previous, queryFor(artist, "r1"))).toBe(previous);
  expect(placeholderData!(previous, queryFor(null, "r1"))).toBeUndefined();
  expect(placeholderData!(undefined, queryFor(artist, "r1"))).toBeUndefined();
});

it("reads each offered coverage's playable count, never the catalogue's", () => {
  const catalogue = GenreCatalogueCountsSchema.parse({ genreOnlyTracksCount: 2, genreAndSubgenresTracksCount: { global: 5, regional: 4, all: 6 } });
  const playable: Record<string, number | undefined> = { genreOnly: 1, global: 3, regional: 2, all: 4 };
  playbackQuery.mockImplementation((request: { queryKey: unknown[] }) => {
    const last = request.queryKey.at(-1) as { selection: { coverage: string; subgenres?: string } } | null;
    if (last === null) return { data: undefined };
    const { selection } = last;
    const key = selection.coverage === "genreOnly" ? "genreOnly" : selection.subgenres!;
    return { data: playable[key] === undefined ? undefined : { genreId: genre, catalogueCount: 9, playableCount: playable[key] } };
  });
  const { result } = renderHook(() => useGenrePlayCounts(options, genre, catalogue, artist));

  expect(result.current).toEqual({ genreOnlyTracksCount: 1, genreAndSubgenresTracksCount: { global: 3, regional: 2, all: 4 } });
});

it("reports no counts while an offered coverage is still loading", () => {
  const catalogue = GenreCatalogueCountsSchema.parse({ genreOnlyTracksCount: 2, genreAndSubgenresTracksCount: { all: 6 } });
  playbackQuery.mockImplementation((request: { queryKey: unknown[] }) => {
    const last = request.queryKey.at(-1) as { selection: { coverage: string } } | null;
    if (last === null) return { data: undefined };
    return { data: last.selection.coverage === "genreOnly" ? { genreId: genre, catalogueCount: 2, playableCount: 1 } : undefined };
  });
  const { result } = renderHook(() => useGenrePlayCounts(options, genre, catalogue, null));

  expect(result.current).toBeNull();
});

it("reports no counts, without throwing, when refetched responses disagree", () => {
  const catalogue = GenreCatalogueCountsSchema.parse({ genreOnlyTracksCount: 2, genreAndSubgenresTracksCount: { all: 6 } });
  // The genre-only refetch resolved before the all refetch: its count now exceeds the stale inclusive one.
  const playable: Record<string, number> = { genreOnly: 4, all: 3 };
  playbackQuery.mockImplementation((request: { queryKey: unknown[] }) => {
    const last = request.queryKey.at(-1) as { selection: { coverage: string; subgenres?: string } } | null;
    if (last === null) return { data: undefined };
    const key = last.selection.coverage === "genreOnly" ? "genreOnly" : last.selection.subgenres!;
    return { data: { genreId: genre, catalogueCount: 9, playableCount: playable[key] } };
  });
  const { result } = renderHook(() => useGenrePlayCounts(options, genre, catalogue, artist));

  expect(result.current).toBeNull();
});

it("reports failed play counts as failed, never as zero, and retries only the failed queries", () => {
  const catalogue = GenreCatalogueCountsSchema.parse({ genreOnlyTracksCount: 2, genreAndSubgenresTracksCount: { all: 6 } });
  const genreOnlyRefetch = vi.fn();
  const allRefetch = vi.fn();
  playbackQuery.mockImplementation((request: { queryKey: unknown[] }) => {
    const last = request.queryKey.at(-1) as { selection: { coverage: string } } | null;
    if (last === null) return { data: undefined, isError: false, refetch: vi.fn() };
    if (last.selection.coverage === "genreOnly") return { data: undefined, isError: true, refetch: genreOnlyRefetch };
    return { data: { genreId: genre, catalogueCount: 9, playableCount: 3 }, isError: false, refetch: allRefetch };
  });
  const { result } = renderHook(() => useGenrePlayCountsState(options, genre, catalogue, artist));

  expect(result.current.counts).toBeNull();
  expect(result.current.failed).toBe(true);
  result.current.retry();
  expect(genreOnlyRefetch).toHaveBeenCalledTimes(1);
  expect(allRefetch).not.toHaveBeenCalled();
});

it("reports a valid zero count as a success, not a failure", () => {
  const catalogue = GenreCatalogueCountsSchema.parse({ genreOnlyTracksCount: 2, genreAndSubgenresTracksCount: { all: 6 } });
  playbackQuery.mockImplementation((request: { queryKey: unknown[] }) => {
    const last = request.queryKey.at(-1) as { selection: { coverage: string } } | null;
    if (last === null) return { data: undefined, isError: false, refetch: vi.fn() };
    const playableCount = 0;
    return { data: { genreId: genre, catalogueCount: 9, playableCount }, isError: false, refetch: vi.fn() };
  });
  const { result } = renderHook(() => useGenrePlayCountsState(options, genre, catalogue, null));

  expect(result.current.failed).toBe(false);
  expect(result.current.counts).toEqual({ genreOnlyTracksCount: 0, genreAndSubgenresTracksCount: { all: 0 } });
});
