"use client";

import { ReactNode } from "react";

import { usePlayer } from "@behindthemusictree/grow-core/player";
import { PlayStates } from "@behindthemusictree/grow-core/player";
import { useTrackList } from "@behindthemusictree/grow-core/genre-tree";
import TrackRow from "../TrackRow";
import { TrackBase } from "@behindthemusictree/grow-core/genre-tree";
import { isSong, songUnplayableReason } from "@behindthemusictree/grow-core/genre-tree";
import { MusicBrainzRecordingLink } from "../MusicBrainzRecordingLink";
import type { RenderSongLink } from "@behindthemusictree/grow-core/genre-tree";
import { ArtistNames, RenderArtistLink } from "@behindthemusictree/grow-core/genre-tree";

export interface TrackItemProps<T extends TrackBase> {
  track: T;
  showAlbum?: boolean;
  renderDuration?: (track: T) => ReactNode;
  renderActions?: (track: T) => ReactNode;
  /** When set, artist names render through it (e.g. a router `Link`). */
  renderArtistLink?: RenderArtistLink;
  /** When set, a song title renders through it (e.g. opens the song panel) instead of linking to MusicBrainz. */
  renderSongLink?: RenderSongLink;
  /** When set, plays a track that is not current through this callback instead of selecting it in the active list. */
  onPlay?: (track: T) => void;
}

export default function TrackItem<T extends TrackBase>({
  track,
  showAlbum = false,
  renderDuration,
  renderActions,
  renderArtistLink,
  renderSongLink,
  onPlay,
}: TrackItemProps<T>) {
  const { handlePlayPauseAction, playerTrackObject, playState } = usePlayer();
  const { selectedTrack, playTrack, runtimeUnplayableTrackIds } = useTrackList<T>();
  const isCurrentTrack = playerTrackObject?.track.id === track.uuid;
  const hasPlaybackError = isCurrentTrack && !!playerTrackObject?.loadError;
  const isUnplayable =
    hasPlaybackError ||
    runtimeUnplayableTrackIds?.has(track.uuid) === true ||
    (isSong(track) && songUnplayableReason(track) !== null);

  const startTrack = () => {
    if (onPlay) {
      onPlay(track);
    } else {
      playTrack(track.uuid);
    }
  };

  const handlePlayPauseClick = (event: React.MouseEvent) => {
    event.stopPropagation();
    if (isCurrentTrack) {
      handlePlayPauseAction();
    } else {
      startTrack();
    }
  };

  // A touch tap on a playing track leaves it playing; the play control is the way to pause.
  const isCurrentTrackActive =
    isCurrentTrack && (playState === PlayStates.PLAYING || playState === PlayStates.LOADING);
  const rowTapAction = isCurrentTrack
    ? isCurrentTrackActive ? null : handlePlayPauseAction
    : startTrack;
  const artistNames = track.artists?.map((artist) => artist.name).join(", ");

  return (
    <TrackRow
      uuid={track.uuid}
      label={artistNames ? `${track.title} — ${artistNames}` : track.title}
      isCurrent={isCurrentTrack}
      isUnplayable={isUnplayable}
      isSelected={selectedTrack?.uuid === track.uuid}
      onPlayPause={handlePlayPauseClick}
      onRowTap={rowTapAction}
      title={
        renderSongLink ? (
          renderSongLink(track)
        ) : isSong(track) ? (
          <MusicBrainzRecordingLink song={track} className="hover:underline focus-visible:underline">
            {track.title}
          </MusicBrainzRecordingLink>
        ) : (
          track.title
        )
      }
      artists={track.artists?.length ? <ArtistNames artists={track.artists} renderArtistLink={renderArtistLink} /> : null}
      genreName={track.genre?.name}
      album={showAlbum ? (track.album?.name ?? null) : undefined}
      duration={renderDuration?.(track)}
      actions={renderActions?.(track)}
    />
  );
}
