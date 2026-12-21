"use client";

import { ReactNode } from "react";

import { usePlayer } from "@behindthemusictree/grow-core/player";
import { PlayStates } from "@behindthemusictree/grow-core/player";
import { useTrackList } from "@behindthemusictree/grow-core/genre-tree";
import TrackPositionPlayPause from "../TrackPositionPlayPause";
import { useTouchRowTap } from "../useTouchRowTap";
import { TrackBase } from "@behindthemusictree/grow-core/genre-tree";
import { isSong, songUnplayableReason } from "@behindthemusictree/grow-core/genre-tree";
import { MusicBrainzRecordingLink } from "../MusicBrainzRecordingLink";
import type { RenderSongLink } from "@behindthemusictree/grow-core/genre-tree";
import { ArtistNames, RenderArtistLink } from "@behindthemusictree/grow-core/genre-tree";

export interface TrackItemProps<T extends TrackBase> {
  track: T;
  position: number;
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
  position,
  renderDuration,
  renderActions,
  renderArtistLink,
  renderSongLink,
  onPlay,
}: TrackItemProps<T>) {
  const { handlePlayPauseAction, playerTrackObject, playState, loadTrackForPlayer } = usePlayer();
  const { trackList, selectedTrack, toTrackAtPosition, runtimeUnplayableTrackIds } = useTrackList<T>();
  const scope = trackList?.origin?.scope ?? null;
  const isCurrentTrack = playerTrackObject?.track.id === track.uuid;
  const hasPlaybackError = isCurrentTrack && !!playerTrackObject?.loadError;
  const isUnplayable =
    hasPlaybackError ||
    runtimeUnplayableTrackIds?.has(track.uuid) === true ||
    (isSong(track) && songUnplayableReason(track) !== null);

  const startTrack = () => {
    if (onPlay) {
      onPlay(track);
    } else if (scope != null) {
      toTrackAtPosition(position);
      loadTrackForPlayer(track.uuid);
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
  const rowTap = useTouchRowTap(isUnplayable ? null : rowTapAction);

  return (
    <div
      className={`track-item flex h-14 text-[var(--color-text)] ${isUnplayable ? "opacity-50" : "hover:bg-[var(--color-surface-muted)] group"}`}
      onPointerDown={rowTap.onPointerDown}
      onPointerCancel={rowTap.onPointerCancel}
      onClickCapture={rowTap.onClickCapture}
    >
      {isUnplayable ? (
        <div
          className="flex items-center justify-center text-lg w-16"
          style={{ minWidth: "4rem", maxWidth: "4rem" }}
          aria-disabled="true"
        >
          {position}
        </div>
      ) : (
        <TrackPositionPlayPause
          position={position}
          uuid={track.uuid}
          handlePlayPauseClick={handlePlayPauseClick}
          isSelected={selectedTrack?.uuid === track.uuid}
        />
      )}
      <div className="title-artist-container flex flex-col items-start justify-center min-w-0 flex-1">
        <div className="flex max-w-full items-center gap-2">
          <div data-row-tap-title className="title text-lg font-bold text-[var(--color-text)] max-w-full truncate">
            {renderSongLink ? (
              renderSongLink(track)
            ) : isSong(track) ? (
              <MusicBrainzRecordingLink song={track} className="hover:underline focus-visible:underline">
                {track.title}
              </MusicBrainzRecordingLink>
            ) : (
              track.title
            )}
          </div>
        </div>
        {track.artists && track.artists.length > 0 ? (
          <div className="artist text-base max-w-full truncate text-[var(--color-text-muted)]">
            <ArtistNames artists={track.artists} renderArtistLink={renderArtistLink} />
          </div>
        ) : (
          ""
        )}
      </div>
      <div className="genre-name-container flex items-center justify-start w-[21.6%] min-w-0 shrink-0">
        {track.genre ? (
          <div className="genre-name max-w-full whitespace-normal break-words p-1 text-caption font-bold">{track.genre.name}</div>
        ) : (
          ""
        )}
      </div>
      {renderDuration && (
        <div
          className="duration flex text-base w-16 items-center justify-center"
          style={{ minWidth: "4rem", maxWidth: "4rem" }}
        >
          {renderDuration(track)}
        </div>
      )}
      {renderActions && (
        <div data-row-tap-ignore className="edit flex text-base w-6 items-center justify-center mr-2 cursor-pointer">
          {renderActions(track)}
        </div>
      )}
    </div>
  );
}
