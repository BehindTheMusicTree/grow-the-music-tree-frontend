"use client";

import { useFetchWrapper } from "../transport/useFetchWrapper";
import { INLINE_ERROR_META } from "../transport/lib/inline-error-meta";
import { useQueryWithParse } from "../transport/lib/use-query-with-parse";
import { genreEndpoints, genreSearchQueryKeys } from "./api/genres";
import { zRegionMapGenresResponse } from "@behindthemusictree/grow-api";
import type { RegionGenreLexiconEntry } from "./schemas/reference";

const EMPTY_ENTRIES: RegionGenreLexiconEntry[] = [];

/**
 * Named so the declaration refers to the consumer's installed grow-api schema rather than inlining
 * the entry fields of the grow-api this package was built against.
 */
export type RegionGenreLexicon = { entries: RegionGenreLexiconEntry[]; isError: boolean; isPending: boolean; retry: () => void };

/**
 * Every genre the region map index references, loaded once on demand (`regions/map/genres/`).
 * Each entry's `itemId` is the index's item ID (a QID or a `LOCAL:` graph ID).
 */
export function useRegionGenreLexicon(getBackendBaseUrl: () => string, enabled: boolean): RegionGenreLexicon {
  const { fetch } = useFetchWrapper(getBackendBaseUrl);
  const { data, isError, isPending, refetch } = useQueryWithParse({
    queryKey: genreSearchQueryKeys.regionLexicon(),
    queryFn: ({ signal }) => fetch(genreEndpoints.regionLexicon(), true, false, { signal }),
    schema: zRegionMapGenresResponse,
    context: "useRegionGenreLexicon",
    enabled,
    staleTime: Infinity,
    meta: INLINE_ERROR_META,
  });
  const entries: RegionGenreLexiconEntry[] = data ?? EMPTY_ENTRIES;
  return { entries, isError, isPending: enabled && isPending, retry: refetch };
}
