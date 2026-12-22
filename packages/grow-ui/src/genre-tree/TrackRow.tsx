"use client";

import type { MouseEvent, ReactNode } from "react";

import TrackPlaceholderIcon from "./TrackPlaceholderIcon";
import TrackPositionPlayPause from "./TrackPositionPlayPause";
import { useTouchRowTap } from "./useTouchRowTap";

export interface TrackRowProps {
  uuid: string;
  /** Names the play control, e.g. "title — artists". */
  label: string;
  isCurrent: boolean;
  isUnplayable: boolean;
  isSelected?: boolean;
  onPlayPause: (event: MouseEvent) => void;
  /** What a touch tap anywhere on the row does; ignored for an unplayable row. */
  onRowTap: (() => void) | null;
  title: ReactNode;
  artists?: ReactNode;
  genreName?: string;
  /** Adds an album column, shown on a wide list; `null` keeps it empty so that the rows stay aligned. */
  album?: string | null;
  leading?: ReactNode;
  duration?: ReactNode;
  actions?: ReactNode;
}

const CONTROL = "w-16 shrink-0 self-stretch text-lg";
const PLAYABLE = "group/row hover:bg-[color:color-mix(in_srgb,var(--color-text)_10%,transparent)]";

/** The presentation of a track in a list: a row on its surface's background. */
export default function TrackRow({
  uuid,
  label,
  isCurrent,
  isUnplayable,
  isSelected,
  onPlayPause,
  onRowTap,
  title,
  artists,
  genreName,
  album,
  leading,
  duration,
  actions,
}: TrackRowProps) {
  const rowTap = useTouchRowTap(isUnplayable ? null : onRowTap);
  const isHighlighted = isCurrent && !isUnplayable;
  const highlight = isHighlighted ? "text-[var(--color-primary)]" : "";

  return (
    <div
      className={`track-item flex h-14 text-[var(--color-text)] ${isUnplayable ? "" : PLAYABLE}`}
      onPointerDown={rowTap.onPointerDown}
      onPointerCancel={rowTap.onPointerCancel}
      onClickCapture={rowTap.onClickCapture}
    >
      {leading && (
        <span data-row-tap-ignore className="flex shrink-0 items-center px-1">
          {leading}
        </span>
      )}
      {isUnplayable ? (
        <button
          type="button"
          disabled
          aria-disabled="true"
          aria-label={`Play ${label}`}
          className={`flex items-center justify-center opacity-40 cursor-not-allowed ${CONTROL}`}
        >
          <TrackPlaceholderIcon />
        </button>
      ) : (
        <TrackPositionPlayPause
          uuid={uuid}
          label={label}
          className={CONTROL}
          handlePlayPauseClick={onPlayPause}
          isSelected={isSelected}
        />
      )}
      <div className="title-artist-container flex flex-col items-start justify-center min-w-0 flex-1">
        <div data-row-tap-title className={`title max-w-full truncate text-lg font-bold ${highlight}`}>
          {title}
        </div>
        {(artists || (leading && genreName)) && (
          <div className="flex max-w-full items-baseline gap-2 text-base text-[var(--color-text-muted)]">
            {artists && <div className="artist min-w-0 truncate">{artists}</div>}
            {leading && genreName && (
              <span className="inline-genre-name max-w-[50%] shrink-0 truncate text-caption font-bold [@container(min-width:40rem)]:hidden">
                {genreName}
              </span>
            )}
          </div>
        )}
      </div>
      {/* Container query on the list (arbitrary variant: Tailwind 3 core has no `@container`). */}
      {album !== undefined && (
        <div className="album hidden min-w-0 flex-1 self-center truncate px-1 text-base text-[var(--color-text-muted)] [@container(min-width:40rem)]:block">
          {album}
        </div>
      )}
      {/* Kept when empty so that the columns of the rows stay aligned. */}
      {/* A row with a selection control has no room for this column on a narrow list: the genre follows the artist. */}
      <div
        className={`genre-name-container w-[21.6%] min-w-0 shrink-0 items-center justify-start ${leading ? "hidden [@container(min-width:40rem)]:flex" : "flex"}`}
      >
        {genreName && (
          <div className="genre-name max-w-full whitespace-normal break-words p-1 text-caption font-bold">{genreName}</div>
        )}
      </div>
      {duration && <div className="duration flex w-16 shrink-0 items-center justify-center text-base">{duration}</div>}
      {actions && (
        <div
          data-row-tap-ignore
          className="edit flex min-w-6 shrink-0 items-center justify-center mr-2 text-base cursor-pointer"
        >
          {actions}
        </div>
      )}
    </div>
  );
}
