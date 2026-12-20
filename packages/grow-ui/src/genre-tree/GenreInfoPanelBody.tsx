"use client";

import type { ComponentProps, ReactNode } from "react";
import { RotateCw } from "lucide-react";
import { ActionButton } from "@behindthemusictree/ui";

import {
  genreMusicCount,
  type CriteriaOverview,
  type GenreScope,
  type GenreUuid,
} from "@behindthemusictree/grow-core/genre-tree";

import GenreActionBand from "./GenreActionBand";
import GenrePlayActions, { type GenrePlayDetail } from "./GenrePlayActions";
import { GenreDetailExtras, type GenreDetailExtrasProps } from "./GenreDetailExtras";
import type { GenreSelectionPlayback } from "./playlist-tree/useGenreSelectionPlayback";

export type GenreInfoPanelBodyProps<O extends CriteriaOverview> = {
  /** genre-tree-view's toolbar section, rendered first. */
  toolbar?: ReactNode;
  family: ReactNode;
  genreUuid: GenreUuid;
  /** The genre's play counts; null while they load, so the play actions and the playable state are not read as zero. */
  playDetail: GenrePlayDetail | null;
  /** Overviews offer no direct "Genre" play, since they hold no genre-only songs of their own. */
  isOverview: boolean;
  /** "remaining" leaves the genre-only play out of the band, for a host that shows it in the title row. */
  playPlacement?: "all" | "remaining";
  /** Set when the play counts failed to load: the body offers a retry instead of play actions, never zero counts. */
  playUnavailable?: { onRetry: () => void } | null;
  /** The track list's coverage, from the catalogue: known with the detail, before the playable counts load. */
  selection?: GenreDetailExtrasProps<O>["selection"];
  wikidataId?: string | null;
  scope: GenreScope;
  getBackendBaseUrl: () => string;
  playback: GenreSelectionPlayback;
  /** Action band props other than play, which the body derives from `playback` and `catalogue`. */
  band: Omit<ComponentProps<typeof GenreActionBand>, "playActions">;
  extras?: Omit<
    GenreDetailExtrasProps<O>,
    "family" | "genreUuid" | "genreName" | "selection" | "playable" | "wikidataId" | "scope" | "getBackendBaseUrl"
  >;
};

/** The body of a genre's info panel: action band, then the genre's overview, family and tracks.
 * Shared by the tree's panel and the standalone GenreDetailPanel. */
export function GenreInfoPanelBody<O extends CriteriaOverview>({
  toolbar,
  family,
  genreUuid,
  playDetail,
  isOverview,
  playPlacement = "all",
  playUnavailable,
  selection,
  wikidataId,
  scope,
  getBackendBaseUrl,
  playback,
  band,
  extras,
}: GenreInfoPanelBodyProps<O>) {
  const genreName = band.node.name;
  const playActions = playDetail ? (
    <GenrePlayActions genre={{ uuid: genreUuid, name: genreName }} detail={playDetail} isOverview={isOverview} playback={playback} placement={playPlacement} />
  ) : playUnavailable ? (
    <>
      <span role="status" className="self-center text-sm">Play counts unavailable</span>
      <ActionButton icon={<RotateCw aria-hidden="true" className="w-5 h-5" />} label="Retry" onClick={playUnavailable.onRetry} />
    </>
  ) : undefined;
  const playCount = playDetail === null ? null : "genreOnlyTracksCount" in playDetail ? genreMusicCount(playDetail) : playDetail.tracksCount;
  return (
    <>
      {toolbar}
      <GenreActionBand {...band} playActions={playActions} />
      <GenreDetailExtras<O>
        {...extras}
        key={genreUuid}
        family={family}
        genreUuid={genreUuid}
        genreName={genreName}
        selection={selection}
        playable={playCount === null ? undefined : playCount > 0}
        wikidataId={wikidataId}
        scope={scope}
        getBackendBaseUrl={getBackendBaseUrl}
      />
    </>
  );
}
