"use client";

import { Pause, Play } from "lucide-react";
import { ActionButton, IconButton, useSheetViewport } from "@behindthemusictree/ui";
import {
  genreMusicCount,
  genreMusicSelectionKey,
  type GenreCatalogueCounts,
  type GenreMusicSelection,
} from "@behindthemusictree/grow-core/genre-tree";
import { usePlayer } from "@behindthemusictree/grow-core/player";

import type { GenreSelectionPlayback, PlayableGenre } from "./playlist-tree/useGenreSelectionPlayback";
import { RegionGlobeIcon } from "./RegionGlobeIcon";
import { TreeMarkIcon } from "./TreeMarkIcon";

type PlayIconKind = "play" | "tree" | "map" | "tree-map";
type PlayOption = { key: string; label: string; icon: PlayIconKind; selection?: GenreMusicSelection; count: number };

/** The play triangle is the same on every button; the scope's glyphs (tree = global genres, map = regional genres) stay faint behind it so it reads first. "All" joins the left half of the tree and the right half of the globe at the centre. */
function PlayIcon({ kind }: { kind: PlayIconKind }) {
  return (
    <span aria-hidden="true" className="relative flex items-center justify-center w-5 h-5">
      {kind === "tree" && <TreeMarkIcon className="absolute -left-1.5 -top-1.5 w-8 h-8 opacity-35" />}
      {kind === "map" && <RegionGlobeIcon className="absolute -left-1.5 -top-1.5 w-8 h-8 opacity-35" />}
      {kind === "tree-map" && (
        <>
          <TreeMarkIcon className="absolute -left-1.5 -top-1.5 w-8 h-8 opacity-35 [clip-path:inset(0_50%_0_0)]" />
          <RegionGlobeIcon className="absolute -left-1.5 -top-1.5 w-8 h-8 opacity-35 [clip-path:inset(0_0_0_50%)]" />
        </>
      )}
      <Play className="relative w-5 h-5 fill-[var(--color-surface)]" />
    </span>
  );
}

/** The counts a genre's play options read: catalogue counts when the genre has them, otherwise its playable track count. */
export type GenrePlayDetail = GenreCatalogueCounts | { tracksCount: number };

/** One option per way to scope a genre; a genre without catalogue counts has a single option. */
function playOptions(detail: GenrePlayDetail, isOverview: boolean): PlayOption[] {
  if (!("genreOnlyTracksCount" in detail)) return [{ key: "all", label: "Play", icon: "play", count: detail.tracksCount }];
  const scopes = detail.genreAndSubgenresTracksCount;
  const inclusive = (label: string, icon: PlayIconKind, subgenres: "global" | "regional" | "all"): PlayOption => {
    const selection: GenreMusicSelection = { coverage: "genreAndSubgenres", subgenres };
    return { key: subgenres, label, icon, selection, count: genreMusicCount(detail, selection) };
  };
  // An overview is a region's umbrella, so it has no genre-only songs to play on their own.
  const direct: PlayOption[] = isOverview ? [] : [{ key: "direct", label: "Genre", icon: "play", selection: { coverage: "genreOnly" }, count: genreMusicCount(detail, { coverage: "genreOnly" }) }];
  return "global" in scopes
    ? [...direct, inclusive("Global", "tree", "global"), inclusive("Regional", "map", "regional"), inclusive("All", "tree-map", "all")]
    : [...direct, inclusive("All", "map", "all")];
}

/** "header" is the genre-only play as a compact icon in the title row; "remaining" leaves it out of the band. */
export type GenrePlayPlacement = "all" | "header" | "remaining";

type GenrePlayActionsProps = {
  genre: PlayableGenre;
  detail: GenrePlayDetail;
  isOverview: boolean;
  playback: GenreSelectionPlayback;
  placement?: GenrePlayPlacement;
};

/** Play buttons for a genre, each with the number of playable songs it covers; an empty one stays visible but disabled. */
export default function GenrePlayActions({ genre, detail, isOverview, playback, placement = "all" }: GenrePlayActionsProps) {
  const { isPlaying, setIsPlaying } = usePlayer();
  // Below md the count is shown only to assistive tech, so the visual change does not drop the song count from the name.
  const sheetViewport = useSheetViewport();
  const options = playOptions(detail, isOverview).filter(
    (option) => placement === "all" || (placement === "header") === (option.key === "direct"),
  );
  return (
    <>
      {options.map((option) => {
        const isCurrent =
          playback.playing?.uuid === genre.uuid &&
          (option.selection === undefined || playback.playing.selectionKey === "" || playback.playing.selectionKey === genreMusicSelectionKey(option.selection).join());
        const playing = isCurrent && isPlaying;
        const onPlay = () => {
          if (isCurrent) {
            setIsPlaying(!isPlaying);
            return;
          }
          void playback.play(genre, option.selection);
        };
        if (placement === "header") {
          return (
            <IconButton
              key={option.key}
              aria-label={playing ? "Pause genre only" : "Play genre only"}
              title={option.count === 0 ? "No playable songs" : `${option.count} songs`}
              disabled={option.count === 0}
              style={{ color: "inherit" }}
              onClick={onPlay}
            >
              {playing ? <Pause aria-hidden="true" className="h-4 w-4" /> : <Play aria-hidden="true" className="h-4 w-4" />}
            </IconButton>
          );
        }
        return (
          <ActionButton
            key={option.key}
            icon={playing ? <Pause aria-hidden="true" className="w-5 h-5" /> : <PlayIcon kind={option.icon} />}
            label={playing ? "Pause" : option.label}
            caption={sheetViewport ? undefined : String(option.count)}
            aria-label={sheetViewport ? `${playing ? "Pause" : option.label} ${option.count}` : undefined}
            compact
            disabled={option.count === 0}
            title={option.count === 0 ? "No playable songs" : undefined}
            onClick={onPlay}
          />
        );
      })}
    </>
  );
}
