"use client";

import { EntityPanelSkeleton } from "../EntityPanelSkeleton";
import {
  useSong,
  type CriteriaMinimum,
  type GenreSelectionNode,
  type RenderArtistLink,
} from "@behindthemusictree/grow-core/genre-tree";
import type { GenreScope } from "@behindthemusictree/grow-core/genre-tree";
import type { GetGenreTreeShareUrl } from "../share";
import SongPanelContent from "./SongPanelContent";
import type { OverlayPanel } from "../overlayPanel";
import InlineError from "../../feedback/InlineError";

/** How the song's genre is opened: through the loaded tree's genre paths, or by the genre alone for a host without a tree. */
export type SongGenreNavigation =
  | {
      /** One root-to-genre trail per placement of the genre in the loaded tree; empty when the tree doesn't hold it. */
      getGenrePaths: (genre: CriteriaMinimum) => GenreSelectionNode[][];
      /** `trail` runs from the root to the picked node. */
      onSelectGenreNode: (node: GenreSelectionNode, trail: GenreSelectionNode[]) => void;
      onSelectGenre?: never;
    }
  | {
      onSelectGenre: (genre: CriteriaMinimum) => void;
      getGenrePaths?: never;
      onSelectGenreNode?: never;
    };

export type SongPanelOptions = {
  uuid: string | null;
  scope: GenreScope;
  getBackendBaseUrl: () => string;
  getShareUrl?: GetGenreTreeShareUrl;
  renderArtistLink: RenderArtistLink;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  onClose: () => void;
} & SongGenreNavigation;

/** The song detail overlay panel for `uuid`, or undefined when no song is set. */
export function useSongPanel({
  uuid,
  scope,
  getBackendBaseUrl,
  getShareUrl,
  renderArtistLink,
  expanded,
  onExpandedChange,
  onClose,
  ...navigation
}: SongPanelOptions): OverlayPanel | undefined {
  const result = useSong(uuid, getBackendBaseUrl);

  const panel = { expanded, onExpandedChange, onClose };
  switch (result.status) {
    case "idle":
      return undefined;
    case "loading":
      return {
        ...panel,
        title: "Song",
        content: (
          <EntityPanelSkeleton />
        ),
      };
    case "not-found":
      return {
        ...panel,
        title: "Song not found",
        content: <p className="text-[var(--color-text-muted)]">This song does not exist.</p>,
      };
    case "error":
      return {
        ...panel,
        title: "Song",
        content: <InlineError message="Could not load this song." onRetry={result.retry} />,
      };
    case "success": {
      const { song } = result;
      const shareUrl = getShareUrl?.({ kind: "song", uuid: song.uuid, name: song.title, scope });
      return {
        ...panel,
        title: song.title,
        content: (
          <SongPanelContent
            song={song}
            scope={scope}
            getBackendBaseUrl={getBackendBaseUrl}
            shareUrl={shareUrl ?? undefined}
            renderArtistLink={renderArtistLink}
            {...(navigation.getGenrePaths
              ? {
                  genrePaths: song.genre ? navigation.getGenrePaths(song.genre) : [],
                  onSelectGenreNode: navigation.onSelectGenreNode,
                }
              : { onSelectGenre: navigation.onSelectGenre })}
          />
        ),
      };
    }
  }
}
