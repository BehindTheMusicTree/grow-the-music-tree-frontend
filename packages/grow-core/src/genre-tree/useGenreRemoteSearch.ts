"use client";

import { genreEndpoints, genreSearchQueryKeys } from "./api/genres";
import { zV1GenresSearchListResponse } from "@behindthemusictree/grow-api";
import type { GenreSearchResult, GenreSearchTreeName } from "./schemas/reference";
import { useRemoteSearch } from "./useRemoteSearch";

const DEFAULT_RESULT_LIMIT = 8;

export interface UseGenreRemoteSearchOptions {
  treeName?: GenreSearchTreeName;
  limit?: number;
  enabled?: boolean;
}

export interface UseGenreRemoteSearchResult {
  genres: GenreSearchResult[];
  isError: boolean;
  retry: () => void;
  settled: boolean;
  pending: boolean;
}

/** Ranked server-side genre search (`genres/search/`) across the global and regional trees. */
export function useGenreRemoteSearch(
  getBackendBaseUrl: () => string,
  text: string,
  { treeName, limit = DEFAULT_RESULT_LIMIT, enabled }: UseGenreRemoteSearchOptions = {},
): UseGenreRemoteSearchResult {
  const params = (q: string) => ({ q, limit, ...(treeName && { treeName }) });
  // A caller switching the search off must not leave the group loading, so no text means no wait.
  const { results, isError, settled, pending, retry } = useRemoteSearch(getBackendBaseUrl, {
    queryKey: (q) => genreSearchQueryKeys.search(params(q)),
    endpoint: genreEndpoints.search(),
    params,
    schema: zV1GenresSearchListResponse,
    context: "useGenreRemoteSearch",
    text: enabled === false ? "" : text,
    scope: JSON.stringify([treeName ?? null, limit]),
  });
  return { genres: results, isError, settled, pending, retry };
}
