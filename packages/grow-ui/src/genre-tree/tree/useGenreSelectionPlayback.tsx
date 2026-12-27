"use client";

import { useCallback, useMemo } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  TrackListOriginType, useTrackList, genreMusicSelectionKey, GenreUuidSchema,
  type GenreMusicSelection, type GenreScope, type TrackBase, type TrackListOriginFromGenreSelection,
} from "@behindthemusictree/grow-core/genre-tree";

export type PlayableGenre = { uuid: string; name: string };
/** The genre loaded in the player; `selectionKey` is `genreMusicSelectionKey(selection).join()`, empty without a selection. */
export type PlayingGenre = { uuid: string; selectionKey: string };
export type GenreSelectionPlayback = {
  playing: PlayingGenre | null;
  /**
   * Plays `genre`; `selection` is its coverage, and omitting it plays the backend's default coverage. A failure reaches the
   * mutation fallback toast.
   */
  play: (genre: PlayableGenre, selection?: GenreMusicSelection) => void;
};
export type UseGenreSelectionPlaybackOptions = {
  scope: GenreScope;
  artist?: { uuid: string; name: string } | null;
};

export function useGenreSelectionPlayback<T extends TrackBase = TrackBase>({
  scope, artist = null,
}: UseGenreSelectionPlaybackOptions): GenreSelectionPlayback {
  const { trackList, playNewTrackListFromGenreSelection } = useTrackList<T>();
  const origin = trackList?.origin;
  const playing = useMemo<PlayingGenre | null>(() => {
    if (!origin || origin.type !== TrackListOriginType.GENRE_SELECTION || origin.scope !== scope) return null;
    const selectionOrigin = origin as TrackListOriginFromGenreSelection;
    if (selectionOrigin.selection.artistUuid !== artist?.uuid) return null;
    return { uuid: selectionOrigin.selection.genre, selectionKey: genreMusicSelectionKey(selectionOrigin.selection.selection).join() };
  }, [origin, artist, scope]);

  const playMutation = useMutation({
    mutationFn: ({ genre, requested }: { genre: PlayableGenre; requested?: GenreMusicSelection }) =>
      playNewTrackListFromGenreSelection(
        { genre: GenreUuidSchema.parse(genre.uuid), selection: requested, ...(artist && { artistUuid: artist.uuid }) },
        scope,
        { label: genre.name },
      ),
    meta: { blocking: false },
    networkMode: "always",
  });
  const { mutate } = playMutation;
  const play = useCallback((genre: PlayableGenre, requested?: GenreMusicSelection) => mutate({ genre, requested }), [mutate]);

  return useMemo(() => ({ playing, play }), [playing, play]);
}
