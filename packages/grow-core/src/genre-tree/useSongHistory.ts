"use client";

import { usePlaybackQuery } from "../transport/lib/use-playback-query";
import { zV1LibrarySongsHistoryListResponse } from "@behindthemusictree/grow-api";
import type { SongHistoryEntry } from "./schemas/reference";
import { toSongUuid } from "./schemas/ids";
import { libraryEndpoints, libraryQueryKeys } from "./api/library";
import { INLINE_ERROR_META } from "../transport/lib/inline-error-meta";

export type UseSongHistoryResult =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; retry: () => void }
  | { status: "success"; entries: SongHistoryEntry[] };

/** Lazy: nothing is fetched until `enabled`, e.g. while the panel's History section is open. A null or malformed `uuid` stays idle. */
export function useSongHistory(uuid: string | null, getBackendBaseUrl: () => string, enabled: boolean): UseSongHistoryResult {
  const id = toSongUuid(uuid);
  const active = enabled && id !== null;
  const { data, isPending, error, refetch } = usePlaybackQuery({
    getBackendBaseUrl,
    queryKey: libraryQueryKeys.reference.songs.history(id),
    queryFn: (fetchBound, { signal }) =>
      fetchBound(libraryEndpoints.reference.songs.history(id as string), true, false, { signal }),
    schema: zV1LibrarySongsHistoryListResponse,
    enabled: active,
    context: "useSongHistory",
    meta: INLINE_ERROR_META,
  });

  if (!active) return { status: "idle" };
  if (error) return { status: "error", retry: refetch };
  if (isPending) return { status: "loading" };
  return { status: "success", entries: data };
}
