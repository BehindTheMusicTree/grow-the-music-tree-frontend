"use client";

import { useEffect, useState } from "react";
import { X, ChevronDown, Pause, Play } from "lucide-react";
import { twMerge } from "tailwind-merge";
import {
  usePlayer,
  PlayerVideoSurface,
  PlayStates,
  useCurrentTime,
} from "@behindthemusictree/grow-core/player";
import {
  useTrackList,
  useTrackListSidebarVisibility,
  type RenderArtistLink,
  type RenderSongLink,
} from "@behindthemusictree/grow-core/genre-tree";
import { IconButton, PanelEdgeTab } from "@behindthemusictree/ui";
import PlayerControls from "./PlayerControls";
import TrackListSidebar from "./track-list-sidebar/TrackListSidebar";

export type MobilePresentation = "panel" | "mini" | "compact" | "expanded" | "side" | "idle";

export interface PlayerPanelProps {
  className?: string;
  /** Hidden via CSS, never unmounted, so the video keeps playing while the host hides the panel. */
  isVisible?: boolean;
  /** Controlled extended state; uncontrolled when omitted. */
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  /** Width once extended, e.g. to stop short of a left-hand detail panel. */
  extendedWidth?: string;
  /**
   * Presentation mode: "panel" (desktop right-hand), "mini" (banner), "compact" (200x200 video + info), "expanded"
   * (full-height), "side" (full-width video for a half-screen host), "idle" (greyed banner before any playback).
   */
  presentation?: MobilePresentation;
  /** Called when the info area of mini/compact is tapped to expand to full screen. */
  onExpand?: () => void;
  /** Called when the chevron in the expanded header is pressed to collapse. */
  onCollapse?: () => void;
  renderArtistLink?: RenderArtistLink;
  /** When set, song titles in the tracklist render through it (e.g. open the song panel). */
  renderSongLink?: RenderSongLink;
}

const PANEL_ID = "player-panel";

// Spans the center and right columns.
const DEFAULT_EXTENDED_WIDTH =
  "calc(100vw - var(--layout-center-left) - var(--layout-gutter))";

const SHELL_SURFACE = "bg-zinc-950 text-zinc-100";
const SHELL_SHADOW = "shadow-[0_1px_2px_rgba(0,0,0,0.5),0_2px_6px_2px_rgba(0,0,0,0.3)]";

// Only the class differs per presentation: the video wrapper and surface must
// stay the same elements so the YouTube iframe is never detached.
const VIDEO_WRAP: Record<MobilePresentation, string> = {
  panel: "relative w-full shrink-0",
  expanded: "relative w-full shrink-0 flex-1 min-h-0 overflow-hidden",
  compact: "relative h-[200px] w-[200px] shrink-0 overflow-hidden rounded-[var(--radius-panel,1rem)] bg-black",
  // Collapsed rather than hidden: display:none can stop the YouTube iframe from playing.
  mini: "pointer-events-none absolute size-px overflow-hidden opacity-0",
  side: "relative w-full shrink-0 overflow-hidden",
  idle: "pointer-events-none absolute size-px overflow-hidden opacity-0",
};

const VIDEO_SURFACE: Record<MobilePresentation, string> = {
  panel: "aspect-video w-full bg-black",
  expanded: "aspect-video min-h-[200px] w-full bg-black",
  compact: "size-full",
  mini: "size-full",
  // The height cap keeps the controls on screen when the host is wide and short.
  side: "aspect-video min-h-[200px] max-h-[calc(100dvh-7rem)] w-full bg-black",
  idle: "size-full",
};

/** Reads the clock itself, so the rest of the panel does not re-render every 100 ms. */
function MiniProgressBar() {
  const { duration } = usePlayer();
  const currentTime = useCurrentTime();
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  if (safeDuration <= 0) return null;
  const safeCurrentTime = Number.isFinite(currentTime)
    ? Math.max(0, Math.min(currentTime, safeDuration))
    : 0;
  return (
    <div className="h-[2px] flex-1 bg-zinc-700 relative overflow-hidden">
      <div
        className="h-full bg-white"
        style={{ width: `${(safeCurrentTime / safeDuration) * 100}%` }}
      />
    </div>
  );
}

export default function PlayerPanel({
  className,
  isVisible = true,
  expanded,
  onExpandedChange,
  extendedWidth = DEFAULT_EXTENDED_WIDTH,
  presentation = "panel",
  onExpand,
  onCollapse,
  renderArtistLink,
  renderSongLink,
}: PlayerPanelProps) {
  const { playerTrackObject, retryPlayback, playState, handlePlayPauseAction } =
    usePlayer();
  const { closePlayer } = useTrackList();
  const { toggleTrackListSidebar, isTrackListSidebarVisible } =
    useTrackListSidebarVisibility();
  const [lastLoadedTrackTitle, setLastLoadedTrackTitle] = useState("");
  const loadedTrackTitle = playerTrackObject?.track.title;
  useEffect(() => {
    if (loadedTrackTitle) setLastLoadedTrackTitle(loadedTrackTitle);
  }, [loadedTrackTitle]);
  const [uncontrolledExtended, setUncontrolledExtended] = useState(false);
  const isExtendRequested = expanded ?? uncontrolledExtended;
  const setIsExtendRequested = (next: boolean) => {
    setUncontrolledExtended(next);
    onExpandedChange?.(next);
  };
  const isExtended = isExtendRequested && isTrackListSidebarVisible;
  const hideSongList = () => {
    setIsExtendRequested(false);
    if (isTrackListSidebarVisible) toggleTrackListSidebar();
  };

  const isMini = presentation === "mini";
  const isCompact = presentation === "compact";
  const isExpanded = presentation === "expanded";
  const isSide = presentation === "side";
  const isIdle = presentation === "idle";
  const isBanner = isMini || isIdle;
  const isPanel = presentation === "panel";

  const isPlaying = playState === PlayStates.PLAYING;
  const isBusy = playState === PlayStates.LOADING;
  const isReady = !!playerTrackObject?.isReady && !playerTrackObject?.loadError;
  const title = loadedTrackTitle || lastLoadedTrackTitle;

  const tabEdge =
    isTrackListSidebarVisible && isExtended
      ? {
          label: "Shrink player panel",
          onClick: () => setIsExtendRequested(false),
          expanded: true,
        }
      : null;
  const tabCenter =
    isTrackListSidebarVisible && !isExtended
      ? {
          label: "Extend player panel",
          onClick: () => setIsExtendRequested(true),
          expanded: false,
        }
      : null;

  const rootClass = twMerge(
    "fixed",
    isPanel &&
      "right-[var(--layout-gutter)] top-[var(--layout-band-top)] z-40 max-h-[calc(100vh-var(--layout-band-top)-3.5rem)]",
    isPanel && !isExtended && "w-[var(--layout-right-w)]",
    isPanel && isTrackListSidebarVisible && "h-[calc(100vh-var(--layout-band-top)-3.5rem)]",
    !isVisible && "hidden",
    className,
  );

  const shellClass = twMerge(
    isPanel &&
      `flex h-full max-h-[inherit] overflow-hidden rounded-[var(--radius-panel,1rem)] ${SHELL_SURFACE} ${SHELL_SHADOW}`,
    isPanel && (isExtended ? "flex-row" : "flex-col"),
    isBanner &&
      `flex h-14 w-full items-center px-3 rounded-t-[var(--radius-panel,1rem)] ${SHELL_SURFACE} ${SHELL_SHADOW}`,
    isCompact &&
      `flex w-full min-w-0 flex-col gap-2 overflow-clip px-3 py-2 rounded-t-[var(--radius-panel,1rem)] ${SHELL_SURFACE} ${SHELL_SHADOW}`,
    isExpanded && `flex h-full flex-col ${SHELL_SURFACE}`,
    isSide && `flex h-full w-full flex-col gap-2 overflow-y-auto ${SHELL_SURFACE} ${SHELL_SHADOW}`,
  );

  const columnClass = twMerge(
    isPanel && "flex w-[var(--layout-right-w)] shrink-0 flex-col",
    isExpanded && "flex min-h-0 flex-1 flex-col",
    isCompact && "flex min-w-0 gap-3",
    isBanner && "flex min-w-0 flex-1 items-center gap-2",
    isIdle && "opacity-50",
    isSide && "flex min-w-0 shrink-0 flex-wrap items-center gap-2",
  );

  // Closing stops playback and drops the list.
  const closeButton = playerTrackObject && (
    <IconButton aria-label="Close player" onClick={closePlayer} className={twMerge("shrink-0", isSide && "mr-2")}>
      <X aria-hidden="true" className="h-4 w-4" />
    </IconButton>
  );

  // Every slot below is a fixed child position: an absent slot renders `false`,
  // so the video wrapper keeps its index and its element identity.
  const header = (
    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-800 p-2">
      {isExpanded && (
        <button
          type="button"
          aria-label="Collapse player"
          onClick={onCollapse}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full hover:bg-zinc-800"
        >
          <ChevronDown aria-hidden="true" className="h-5 w-5" />
        </button>
      )}
      <span className={twMerge("min-w-0 truncate text-sm font-semibold", isExpanded && "flex-1 text-center")}>
        {title}
      </span>
      {closeButton}
    </div>
  );

  const miniExpand = (
    <button
      type="button"
      aria-label="Expand player"
      onClick={onExpand}
      className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
    >
      <div className="min-w-0 truncate text-sm font-semibold">{title}</div>
      <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 text-zinc-400" />
    </button>
  );

  const miniPlay = (
    <button
      type="button"
      aria-label={isPlaying ? "Pause" : "Play"}
      disabled={!isReady || isBusy}
      onClick={handlePlayPauseAction}
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-zinc-950 hover:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-40"
    >
      {isPlaying ? (
        <Pause aria-hidden="true" className="h-4 w-4" fill="currentColor" />
      ) : (
        <Play aria-hidden="true" className="h-4 w-4" fill="currentColor" />
      )}
    </button>
  );

  // A failed load cannot be played; the mini bar offers a retry instead.
  const miniRetry = (
    <button
      type="button"
      onClick={() => { void retryPlayback(); }}
      className="shrink-0 text-xs font-semibold underline"
    >
      Retry
    </button>
  );

  // No title here: the last loaded one would outlive a closed player.
  const idleLabel = <div className="min-w-0 flex-1 truncate text-sm font-semibold">No song playing</div>;

  const compactInfo = (
    <button
      type="button"
      aria-label="Expand player"
      onClick={onExpand}
      className={twMerge("min-w-0 flex-1 text-left", isSide && "pl-3")}
    >
      <div className="truncate text-sm font-semibold">{title}</div>
      {playerTrackObject?.track.artists && (
        <div className="truncate text-xs text-zinc-400">
          {playerTrackObject.track.artists.map((a) => a.name).join(", ")}
        </div>
      )}
    </button>
  );

  const video = (
    <div className={VIDEO_WRAP[presentation]} aria-hidden={isBanner ? true : undefined}>
      <PlayerVideoSurface className={VIDEO_SURFACE[presentation]} />
      {!isBanner && playerTrackObject?.loadError && (
        <span className="absolute bottom-2 left-2 right-2 text-xs text-red-400">
          {playerTrackObject.loadError}
          <button type="button" className="ml-2 underline" onClick={() => { void retryPlayback(); }}>Retry</button>
        </span>
      )}
    </div>
  );

  return (
    <div id={PANEL_ID} data-presentation={presentation} className={rootClass} style={isPanel && isExtended ? { width: extendedWidth } : undefined}>
      {isPanel && (
        <PanelEdgeTab
          side="right"
          edge={tabEdge}
          center={tabCenter}
          controls={PANEL_ID}
          className="absolute right-full top-1/2 -translate-y-1/2"
        />
      )}
      <div className={shellClass}>
        <div className={columnClass}>
          {(isPanel || isExpanded) && header}
          {isMini ? miniExpand : isIdle && idleLabel}
          {video}
          {(isCompact || isSide) && compactInfo}
          {isPanel && <PlayerControls />}
          {isExpanded && (
            <TrackListSidebar
              layout="inline"
              isCollapsed={false}
              className="min-h-0 min-w-0 flex-1 overflow-auto border-t border-zinc-800"
              renderArtistLink={renderArtistLink}
              renderSongLink={renderSongLink}
            />
          )}
          {isExpanded && <PlayerControls className="border-t border-zinc-800" />}
          {isBanner && (playerTrackObject?.loadError ? miniRetry : miniPlay)}
          {(isMini || isCompact || isSide) && closeButton}
          {isMini && <MiniProgressBar />}
        </div>
        {(isCompact || isSide) && <PlayerControls variant="compact" className={isSide ? "px-3 pb-2" : undefined} />}
        {isPanel && (
          <TrackListSidebar
            layout="inline"
            isCollapsed={!isTrackListSidebarVisible}
            onExpand={toggleTrackListSidebar}
            onMinimize={hideSongList}
            className={twMerge("min-h-0 min-w-0 flex-1", isExtended && "border-l border-zinc-800")}
            renderArtistLink={renderArtistLink}
            renderSongLink={renderSongLink}
          />
        )}
      </div>
    </div>
  );
}
