"use client";

import { usePlaybackContext } from "../transport/PlaybackContext";
import { usePlaybackFetch } from "../transport/usePlaybackFetch";
import { zV1LibrarySongsSearchListResponse } from "@behindthemusictree/grow-api";
import type { SongSearchParams, SongSearchResult } from "./schemas/reference";
import { libraryEndpoints, libraryQueryKeys } from "./api/library";
import { useRemoteSearch } from "./useRemoteSearch";

const DEFAULT_RESULT_LIMIT = 8;

export interface UseSongSearchResult {
  songs: SongSearchResult[];
  isError: boolean;
  retry: () => void;
  /** True once the debounced query has caught up with the typed one and its fetch has finished. */
  settled: boolean;
  /** True from the first typed character past the minimum until results arrive or the search fails; covers the debounce. */
  pending: boolean;
}

export function useSongSearch(
  getBackendBaseUrl: () => string,
  text: string,
  options: Omit<SongSearchParams, "q"> = {},
): UseSongSearchResult {
  const playback = usePlaybackContext();
  const { fetchBound } = usePlaybackFetch(getBackendBaseUrl);
  const { limit = DEFAULT_RESULT_LIMIT, genre, playable } = options;
  const params = (q: string) => ({ q, limit, ...(genre && { genre }), ...(playable !== undefined && { playable }) });

  const { results, isError, settled, pending, retry } = useRemoteSearch(getBackendBaseUrl, {
    queryKey: (q) => [...libraryQueryKeys.reference.songs.search(params(q)), ...(playback.key ? [playback.key] : [])],
    fetch: fetchBound,
    endpoint: libraryEndpoints.reference.songs.search(),
    params,
    schema: zV1LibrarySongsSearchListResponse,
    context: "useSongSearch",
    text,
    enabled: playback.ready,
    gateFailed: playback.error !== null,
    scope: JSON.stringify([playback.key, genre ?? null, playable ?? null, limit]),
  });
  return { songs: results, isError, settled, pending, retry };
}
