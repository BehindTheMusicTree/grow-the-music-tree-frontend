"use client";

import {
  zV1GenresTreeRetrieveResponse,
  zV1GenresSelectionCountsRetrieveResponse,
  zV1GenresSelectionCountsGroupedRetrieveResponse,
  type GrowResponseSelectionTree,
  type GrowResponseSelectionTreeNode,
  type GrowResponseSelectionTreeEdge,
  type GrowResponseSelectionCount,
  type GrowResponseGroupedSelectionCount,
} from "@behindthemusictree/grow-api";
import { hashKey, type UseQueryResult } from "@tanstack/react-query";
import { useFetchWrapper } from "../transport/useFetchWrapper";
import { INLINE_ERROR_META } from "../transport/lib/inline-error-meta";
import { usePlaybackQuery } from "../transport/lib/use-playback-query";
import { useQueryWithParse } from "../transport/lib/use-query-with-parse";
import { genreEndpoints } from "./api/genres/endpoints";
import { genreSelectionQueryKeys } from "./api/genres/queryKeys";
import { genreSelectionParams, type GenreSelection } from "./lib/genre-selection";
import type { GenreMusicSelection } from "./lib/genre-music-selection";
import { GenreCatalogueCountsSchema, type GenreCatalogueCounts, type SubgenreScope } from "./schemas/genre-music";
import type { GenreUuid } from "./schemas/ids";
import { assertReferenceScope, type GenreScope } from "./lib/reference-scope";

export type GenreSelectionNode = GrowResponseSelectionTreeNode;
export type GenreSelectionEdge = GrowResponseSelectionTreeEdge;
export type GenreSelectionCount = GrowResponseSelectionCount;

export interface GenreSelectionQueryOptions {
  scope: GenreScope;
  getBackendBaseUrl: () => string;
}

export function useGenreSelectionTree({ scope, getBackendBaseUrl }: GenreSelectionQueryOptions): UseQueryResult<GrowResponseSelectionTree, Error> {
  assertReferenceScope(scope);
  const { fetch } = useFetchWrapper(getBackendBaseUrl);
  return useQueryWithParse({
    queryKey: genreSelectionQueryKeys.tree(scope, getBackendBaseUrl()),
    queryFn: ({ signal }) => fetch(genreEndpoints.tree(), true, false, { signal }),
    schema: zV1GenresTreeRetrieveResponse,
    context: "useGenreSelectionTree",
    meta: INLINE_ERROR_META,
    enabled: true,
  });
}

export function useGenreSelectionCounts(
  { scope, getBackendBaseUrl }: GenreSelectionQueryOptions,
  selection: GenreSelection | null,
): UseQueryResult<GrowResponseSelectionCount, Error> {
  assertReferenceScope(scope);
  return usePlaybackQuery({
    getBackendBaseUrl,
    queryKey: genreSelectionQueryKeys.counts(scope, getBackendBaseUrl(), selection),
    queryFn: (fetchBound, { signal }) => {
      if (!selection) throw new Error("Missing genre selection");
      return fetchBound(genreEndpoints.selectionCounts(), true, false, { signal }, genreSelectionParams(selection), false);
    },
    schema: zV1GenresSelectionCountsRetrieveResponse,
    context: "useGenreSelectionCounts",
    meta: INLINE_ERROR_META,
    enabled: selection !== null,
  });
}

export function useGroupedGenreSelectionCounts(
  { scope, getBackendBaseUrl }: GenreSelectionQueryOptions,
  artistUuid: string | null,
  revision: string | null,
): UseQueryResult<GrowResponseGroupedSelectionCount, Error> {
  assertReferenceScope(scope);
  const prefix = genreSelectionQueryKeys.groupedCounts(scope, getBackendBaseUrl(), artistUuid);
  return usePlaybackQuery({
    getBackendBaseUrl,
    queryKey: [...prefix, revision],
    queryFn: (fetchBound, { signal }) => fetchBound(
      genreEndpoints.groupedSelectionCounts(), true, false, { signal }, artistUuid ? { artist: artistUuid } : undefined, false,
    ),
    schema: zV1GenresSelectionCountsGroupedRetrieveResponse,
    context: "useGroupedGenreSelectionCounts",
    meta: INLINE_ERROR_META,
    enabled: revision !== null,
    // A new tree revision keeps the previous counts of the same artist, so nodes keep their sizes while they refresh.
    placeholderData: (previous, previousQuery) =>
      previous !== undefined && previousQuery !== undefined && hashKey(previousQuery.queryKey.slice(0, prefix.length)) === hashKey(prefix)
        ? previous
        : undefined,
  });
}

export interface GenrePlayCountsState {
  /** Null until every offered coverage has loaded, or while they disagree: never a zero stand-in. */
  counts: GenreCatalogueCounts | null;
  /** True when an offered coverage failed without data; the counts are then unavailable, not zero. */
  failed: boolean;
  /** Refetches the failed coverages only. */
  retry: () => void;
}

/**
 * A genre's playable counts per play coverage, in the shape the play actions take. The catalogue (from the detail)
 * only names which coverages the tree offers; each count is then read from the selection's playable songs, because
 * the catalogue includes songs that cannot play. The queries refetch independently, so a render can combine responses
 * from two moments: that mix is reported as null rather than thrown, and the next consistent render restores the counts.
 */
export function useGenrePlayCountsState(
  options: GenreSelectionQueryOptions,
  genre: GenreUuid | null,
  catalogue: GenreCatalogueCounts | null,
  artistUuid: string | null,
): GenrePlayCountsState {
  const offered: readonly SubgenreScope[] = catalogue === null
    ? []
    : "global" in catalogue.genreAndSubgenresTracksCount ? ["global", "regional", "all"] : ["all"];
  const selectionFor = (selection: GenreMusicSelection | null): GenreSelection | null =>
    catalogue === null || genre === null || selection === null ? null : { genre, ...(artistUuid && { artistUuid }), selection };
  const inclusive = (subgenres: SubgenreScope) =>
    offered.includes(subgenres) ? { coverage: "genreAndSubgenres" as const, subgenres } : null;

  const direct = useGenreSelectionCounts(options, selectionFor({ coverage: "genreOnly" }));
  const global = useGenreSelectionCounts(options, selectionFor(inclusive("global")));
  const regional = useGenreSelectionCounts(options, selectionFor(inclusive("regional")));
  const all = useGenreSelectionCounts(options, selectionFor(inclusive("all")));

  const inclusiveQueries = [["global", global], ["regional", regional], ["all", all]] as const;
  const failedQueries = [direct, ...inclusiveQueries.filter(([scope]) => offered.includes(scope)).map(([, query]) => query)]
    .filter((query) => query.isError && !query.data);
  const retry = () => failedQueries.forEach((query) => void query.refetch());

  if (genre === null || catalogue === null || !direct.data || inclusiveQueries.some(([scope, query]) => offered.includes(scope) && !query.data)) {
    return { counts: null, failed: failedQueries.length > 0, retry };
  }
  const scopes = offered.includes("global")
    ? { global: global.data!.playableCount, regional: regional.data!.playableCount, all: all.data!.playableCount }
    : { all: all.data!.playableCount };
  const counts = GenreCatalogueCountsSchema.safeParse({ genreOnlyTracksCount: direct.data.playableCount, genreAndSubgenresTracksCount: scopes });
  if (!counts.success) {
    console.error("[useGenrePlayCounts] play counts are inconsistent; hiding play actions", counts.error.issues);
    return { counts: null, failed: false, retry };
  }
  return { counts: counts.data, failed: false, retry };
}

export function useGenrePlayCounts(
  options: GenreSelectionQueryOptions,
  genre: GenreUuid | null,
  catalogue: GenreCatalogueCounts | null,
  artistUuid: string | null,
): GenreCatalogueCounts | null {
  return useGenrePlayCountsState(options, genre, catalogue, artistUuid).counts;
}
