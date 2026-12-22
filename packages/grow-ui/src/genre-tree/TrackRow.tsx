"use client";

import type { MouseEvent, ReactNode } from "react";

import TrackPlaceholderIcon from "./TrackPlaceholderIcon";
import TrackPositionPlayPause from "./TrackPositionPlayPause";
import { useTouchRowTap } from "./useTouchRowTap";

export type TrackRowDensity = "compact" | "comfortable";

export interface TrackRowProps {
  density: TrackRowDensity;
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
  /** A further text column, shown only by a compact row on a wide list. */
  column?: ReactNode;
  detail?: ReactNode;
  leading?: ReactNode;
  duration?: ReactNode;
  actions?: ReactNode;
}

// Container query on the list (arbitrary variant: Tailwind 3 core has no `@container`): once the
// list is wide (expanded info panel), title, artist and album become columns instead of one line.
// Class names stay literal so Tailwind's scanner sees them.
const TEXT_CELL = "min-w-0 flex-1 truncate [@container(min-width:40rem)]:flex [@container(min-width:40rem)]:gap-2";
const TITLE_CELL = "[@container(min-width:40rem)]:flex-[2] [@container(min-width:40rem)]:truncate";
const COLUMN_CELL = "[@container(min-width:40rem)]:flex-1 [@container(min-width:40rem)]:truncate";
const ALBUM_CELL = `hidden [@container(min-width:40rem)]:block ${COLUMN_CELL}`;
const SEPARATOR = "[@container(min-width:40rem)]:hidden";

const ROW = {
  compact: "min-h-8 items-center gap-1 rounded px-1",
  comfortable: "h-14",
};
const CONTROL = {
  compact: "w-10 shrink-0 self-stretch",
  comfortable: "w-16 shrink-0 self-stretch text-lg",
};
const PLAYABLE = "group/row hover:bg-[color:color-mix(in_srgb,var(--color-text)_10%,transparent)]";
const UNPLAYABLE = "bg-[var(--color-surface-muted)]";

/** The presentation of a track in a list: a row on its surface's background, gray when it cannot play. */
export default function TrackRow({
  density,
  uuid,
  label,
  isCurrent,
  isUnplayable,
  isSelected,
  onPlayPause,
  onRowTap,
  title,
  artists,
  column,
  detail,
  leading,
  duration,
  actions,
}: TrackRowProps) {
  const rowTap = useTouchRowTap(isUnplayable ? null : onRowTap);
  const isHighlighted = isCurrent && !isUnplayable;
  const highlight = isHighlighted ? "text-[var(--color-primary)]" : "";

  return (
    <div
      className={`track-item flex text-[var(--color-text)] ${ROW[density]} ${isUnplayable ? UNPLAYABLE : PLAYABLE}`}
      onPointerDown={rowTap.onPointerDown}
      onPointerCancel={rowTap.onPointerCancel}
      onClickCapture={rowTap.onClickCapture}
    >
      {leading && (
        <span data-row-tap-ignore className="contents">
          {leading}
        </span>
      )}
      {isUnplayable ? (
        <button
          type="button"
          disabled
          aria-disabled="true"
          aria-label={`Play ${label}`}
          className={`flex items-center justify-center opacity-40 cursor-not-allowed ${CONTROL[density]}`}
        >
          <TrackPlaceholderIcon />
        </button>
      ) : (
        <TrackPositionPlayPause
          uuid={uuid}
          label={label}
          className={CONTROL[density]}
          handlePlayPauseClick={onPlayPause}
          isSelected={isSelected}
        />
      )}
      {density === "compact" ? (
        <span className={TEXT_CELL}>
          <span data-row-tap-title className={`${TITLE_CELL} ${isHighlighted ? `font-medium ${highlight}` : ""}`}>
            {title}
          </span>
          {artists ? <span className={SEPARATOR}>{" — "}</span> : null}
          <span className={COLUMN_CELL}>{artists}</span>
          {column && <span className={ALBUM_CELL}>{column}</span>}
        </span>
      ) : (
        <div className="title-artist-container flex flex-col items-start justify-center min-w-0 flex-1">
          <div data-row-tap-title className={`title max-w-full truncate text-lg font-bold ${highlight}`}>
            {title}
          </div>
          {artists && <div className="artist max-w-full truncate text-base text-[var(--color-text-muted)]">{artists}</div>}
        </div>
      )}
      {detail}
      {duration && <div className="duration flex w-16 shrink-0 items-center justify-center text-base">{duration}</div>}
      {actions && (
        <div
          data-row-tap-ignore
          className={`edit flex shrink-0 items-center cursor-pointer ${density === "compact" ? "" : "w-6 justify-center mr-2 text-base"}`}
        >
          {actions}
        </div>
      )}
    </div>
  );
}
