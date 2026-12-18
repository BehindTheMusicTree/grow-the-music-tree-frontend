"use client";

import { useCallback, useMemo } from "react";
import {
  TrackListOriginType, TracksFailureAlreadyReportedError, useTrackList, genreMusicSelectionKey, GenreUuidSchema,
  type GenreMusicSelection, type GenreScope, type TrackBase, type TrackListOriginFromGenreSelection,
} from "@behindthemusictree/grow-core/genre-tree";
import { usePopup } from "@behindthemusictree/grow-core/popup";
import { AppError, ErrorCode } from "@behindthemusictree/grow-core/transport";
import InternalErrorPopup from "../../popup/InternalErrorPopup";

export type PlayableGenre = { uuid: string; name: string };
/** The genre loaded in the player; `selectionKey` is `genreMusicSelectionKey(selection).join()`, empty without a selection. */
export type PlayingGenre = { uuid: string; selectionKey: string };
export type GenreSelectionPlayback = {
  playing: PlayingGenre | null;
  /**
   * Plays `genre`; `selection` is its coverage, and omitting it plays the backend's default coverage. Never rejects: connectivity
   * errors reach the global popup through the backend request layer, any other failure is shown here with its real code.
   */
  play: (genre: PlayableGenre, selection?: GenreMusicSelection) => Promise<void>;
};
export type UseGenreSelectionPlaybackOptions = {
  scope: GenreScope;
  artist?: { uuid: string; name: string } | null;
};

export function useGenreSelectionPlayback<T extends TrackBase = TrackBase>({
  scope, artist = null,
}: UseGenreSelectionPlaybackOptions): GenreSelectionPlayback {
  const { trackList, playNewTrackListFromGenreSelection } = useTrackList<T>();
  const { showPopup } = usePopup();
  const origin = trackList?.origin;
  const playing = useMemo<PlayingGenre | null>(() => {
    if (!origin || origin.type !== TrackListOriginType.GENRE_SELECTION || origin.scope !== scope) return null;
    const selectionOrigin = origin as TrackListOriginFromGenreSelection;
    if (selectionOrigin.selection.artistUuid !== artist?.uuid) return null;
    return { uuid: selectionOrigin.selection.genre, selectionKey: genreMusicSelectionKey(selectionOrigin.selection.selection).join() };
  }, [origin, artist, scope]);

  const play = useCallback(async (genre: PlayableGenre, requested?: GenreMusicSelection) => {
    try {
      await playNewTrackListFromGenreSelection(
        { genre: GenreUuidSchema.parse(genre.uuid), selection: requested, ...(artist && { artistUuid: artist.uuid }) },
        scope,
        { label: genre.name },
      );
    } catch (error) {
      console.error("Failed to load genre tracks:", error);
      if (error instanceof TracksFailureAlreadyReportedError) return;
      showPopup(<InternalErrorPopup errorCode={error instanceof AppError ? error.code : ErrorCode.CLIENT_UNKNOWN} />);
    }
  }, [artist, scope, playNewTrackListFromGenreSelection, showPopup]);

  return useMemo(() => ({ playing, play }), [playing, play]);
}
