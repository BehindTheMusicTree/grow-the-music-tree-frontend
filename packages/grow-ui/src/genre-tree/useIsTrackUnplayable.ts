import { usePlayer } from "@behindthemusictree/grow-core/player";
import { isSong, songUnplayableReason, type TrackBase } from "@behindthemusictree/grow-core/genre-tree";

/**
 * Tells whether a track row is shown as unplayable.
 * Callers must also consume `useTrackList`: its periodic refresh is what re-renders a row once a failure expires.
 */
export function useIsTrackUnplayable() {
  const { playerTrackObject, hasPlaybackFailure } = usePlayer();
  return (track: TrackBase) =>
    (playerTrackObject?.track.id === track.uuid && !!playerTrackObject.loadError) ||
    (isSong(track) &&
      (songUnplayableReason(track) !== null || (!!track.youtubeVideo && hasPlaybackFailure(track.youtubeVideo.id))));
}
