"use client";

import { zV1ArtistsSearchListResponse } from "@behindthemusictree/grow-api";
import type { ArtistSearchResult } from "./schemas/reference";
import { artistEndpoints, artistQueryKeys } from "./api/artists";
import { useRemoteSearch } from "./useRemoteSearch";

const RESULT_LIMIT = 8;

export interface UseArtistSearchResult {
  artists: ArtistSearchResult[];
  isError: boolean;
  retry: () => void;
  /** True once the debounced query has caught up with the typed one and its fetch has finished. */
  settled: boolean;
  /** True from the first typed character past the minimum until results arrive or the search fails; covers the debounce. */
  pending: boolean;
}

export function useArtistSearch(getBackendBaseUrl: () => string, text: string): UseArtistSearchResult {
  const { results, isError, settled, pending, retry } = useRemoteSearch(getBackendBaseUrl, {
    queryKey: artistQueryKeys.search,
    endpoint: artistEndpoints.search(),
    params: (q) => ({ q, limit: RESULT_LIMIT }),
    schema: zV1ArtistsSearchListResponse,
    context: "useArtistSearch",
    text,
  });
  return { artists: results, isError, settled, pending, retry };
}
