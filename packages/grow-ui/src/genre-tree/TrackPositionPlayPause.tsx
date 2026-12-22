"use client";

import { FaPlay, FaPause } from "react-icons/fa";

import { usePlayer } from "@behindthemusictree/grow-core/player";
import { PlayStates } from "@behindthemusictree/grow-core/player";
import TrackPlaceholderIcon from "./TrackPlaceholderIcon";

export interface TrackPositionPlayPauseProps {
  uuid: string;
  /** Names the track for the button's accessible name. */
  label: string;
  /** Sizes the control. */
  className: string;
  handlePlayPauseClick: (event: React.MouseEvent) => void;
  isSelected?: boolean;
}

export default function TrackPositionPlayPause({
  uuid,
  label,
  className,
  handlePlayPauseClick,
  isSelected = false,
}: TrackPositionPlayPauseProps) {
  const { playerTrackObject, playbackConfirmedTrackId, playState, isLoading: isPlayerLoading } = usePlayer();
  const isThisTrack = playerTrackObject?.track.id === uuid;
  const isConfirmedPlayable = playbackConfirmedTrackId === uuid;
  const isAwaitingPlayback =
    (isSelected || isThisTrack) &&
    !isConfirmedPlayable &&
    !(isThisTrack && playerTrackObject?.loadError) &&
    (!isThisTrack || isPlayerLoading || playState === PlayStates.LOADING || playState === PlayStates.PLAYING);
  const isPlaying = isThisTrack && isConfirmedPlayable && playState === PlayStates.PLAYING;
  const isPaused = isThisTrack && isConfirmedPlayable && playState === PlayStates.PAUSED;
  const isCurrentTrackActive = isPlaying || isPaused;
  // The click pauses a playing track even before playback is confirmed, so the label must say so.
  const isPauseAction = isThisTrack && playState === PlayStates.PLAYING;

  return (
    <button
      type="button"
      aria-label={`${isPauseAction ? "Pause" : "Play"} ${label}`}
      className={`track-position-play-pause relative flex items-center justify-center gap-2 cursor-pointer ${className}`}
      onClick={handlePlayPauseClick}
    >
      <span className="track-position-play-pause__status [@media(hover:hover)]:group-hover/row:hidden flex items-center justify-center">
        {isAwaitingPlayback ? (
          <span className="track-position-play-pause__spinner" role="status" aria-label="Loading track" />
        ) : isCurrentTrackActive ? (
          <span
            className="track-position-play-pause__bars"
            data-playing={isPlaying}
            role="img"
            aria-label={isPlaying ? "Playing" : "Paused"}
          >
            <span className="track-position-play-pause__bar" />
            <span className="track-position-play-pause__bar" />
            <span className="track-position-play-pause__bar" />
          </span>
        ) : (
          <TrackPlaceholderIcon />
        )}
      </span>
      <span
        className={`hidden [@media(hover:hover)]:group-hover/row:flex items-center justify-center ${
          isCurrentTrackActive ? "" : "absolute inset-0"
        }`}
        aria-hidden="true"
      >
        {isAwaitingPlayback ? (
          <span className="track-position-play-pause__spinner" />
        ) : isPlaying ? (
          <FaPause />
        ) : (
          <FaPlay />
        )}
      </span>
    </button>
  );
}
