"use client";

import { Skeleton } from "@behindthemusictree/ui";
import {
  useArtist,
  type RenderArtistLink,
  type RenderPlaceLink,
  type RenderSongLink,
} from "@behindthemusictree/grow-core/genre-tree";
import ArtistActionBand from "./ArtistActionBand";
import ArtistHeader from "./ArtistHeader";
import { CommonsCover } from "../CommonsPhoto";
import ArtistMembers from "./ArtistMembers";
import ArtistDiscography from "./ArtistDiscography";
import ArtistSongs from "./ArtistSongs";
import ShareActionButton from "../ShareActionButton";
import type { GetGenreTreeShareUrl } from "../share";
import type { Scope } from "@behindthemusictree/grow-core/transport";
import type { OverlayPanel } from "../overlayPanel";

export interface ArtistPanelOptions {
  uuid: string | null;
  scope?: Scope;
  getBackendBaseUrl: () => string;
  getShareUrl?: GetGenreTreeShareUrl;
  /** Renders member and song artist names. */
  renderArtistLink: RenderArtistLink;
  renderSongLink?: RenderSongLink;
  /** Renders the artist's origin as a link to its map region; plain text when omitted. */
  renderPlaceLink?: RenderPlaceLink;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  onClose: () => void;
}

/** The artist detail overlay panel for `uuid`, or undefined when no artist is set. */
export function useArtistPanel({
  uuid,
  scope,
  getBackendBaseUrl,
  getShareUrl,
  renderArtistLink,
  renderSongLink,
  renderPlaceLink,
  expanded,
  onExpandedChange,
  onClose,
}: ArtistPanelOptions): OverlayPanel | undefined {
  const result = useArtist(uuid, getBackendBaseUrl);

  const panel = { expanded, onExpandedChange, onClose };
  switch (result.status) {
    case "idle":
      return undefined;
    case "loading":
      return {
        ...panel,
        title: "Artist",
        content: (
          <div aria-busy="true" className="flex flex-col gap-2.5">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-16 mt-2.5" />
            <Skeleton className="h-16" />
          </div>
        ),
      };
    case "not-found":
      return {
        ...panel,
        title: "Artist not found",
        content: <p className="text-[var(--color-text-muted)]">This artist does not exist.</p>,
      };
    case "error":
      return {
        ...panel,
        title: "Artist",
        content: <p className="text-red-600">Could not load this artist.</p>,
      };
    case "success": {
      const { artist } = result;
      const shareTarget = scope
        ? { kind: "artist" as const, uuid: artist.uuid, name: artist.name, scope }
        : undefined;
      const shareUrl = shareTarget ? getShareUrl?.(shareTarget) : undefined;
      return {
        ...panel,
        title: artist.name,
        cover: artist.image ? <CommonsCover image={artist.image} alt={artist.name} /> : undefined,
        content: (
          <>
            <ArtistActionBand
              artist={artist}
              share={shareTarget && shareUrl ? <ShareActionButton target={shareTarget} url={shareUrl} /> : undefined}
            />
            <ArtistHeader artist={artist} renderPlaceLink={renderPlaceLink} />
            <ArtistMembers title="Members" memberships={artist.members} renderArtistLink={renderArtistLink} />
            <ArtistMembers title="Member of" memberships={artist.memberOf} renderArtistLink={renderArtistLink} />
            {artist.tracksCount > 0 && (
              <ArtistSongs
                artist={{ uuid: artist.uuid, name: artist.name }}
                getBackendBaseUrl={getBackendBaseUrl}
                renderArtistLink={renderArtistLink}
                renderSongLink={renderSongLink}
              />
            )}
          </>
        ),
        extraContent: artist.albums.length > 0 ? <ArtistDiscography albums={artist.albums} /> : undefined,
      };
    }
  }
}
