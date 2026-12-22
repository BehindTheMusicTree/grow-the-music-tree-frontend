"use client";

import { useCallback } from "react";
import { parseWithLog, usePlaybackContext, usePlaybackFetch } from "@behindthemusictree/grow-core/transport";
import { libraryEndpoints, SongDetailedSchema, type GenreScope } from "@behindthemusictree/grow-core/genre-tree";
import type { PlayerTrack } from "@behindthemusictree/grow-core/player";
import { toPlayerTrack } from "@lib/player-track";

// grow only plays tracks from the reference (community) tree.
const PLAYER_SCOPE = "reference" satisfies GenreScope;

export function useLoadTrack(getBackendBaseUrl: () => string): (trackId: string) => Promise<PlayerTrack> {
  const { fetchLatest } = usePlaybackFetch(getBackendBaseUrl);
  const { refresh } = usePlaybackContext();

  return useCallback(
    async (trackId: string): Promise<PlayerTrack> => {
      await refresh();
      const response = await fetchLatest(libraryEndpoints[PLAYER_SCOPE].songs.detail(trackId), true, false);
      if (!response) {
        throw new Error(`Failed to load track ${trackId}`);
      }
      return toPlayerTrack(parseWithLog(SongDetailedSchema, response, "loadTrack"));
    },
    [fetchLatest, refresh],
  );
}
