"use client";

import type { ReactNode } from "react";
import { PanelSection, Skeleton } from "@behindthemusictree/ui";
import { z } from "zod";

import type { GenreMusicSelection } from "@behindthemusictree/grow-core/genre-tree";
import { CriteriaOverview } from "@behindthemusictree/grow-core/genre-tree";
import { useFetchGenreOverview, type GenreScope, type GenreUuid } from "@behindthemusictree/grow-core/genre-tree";
import { ClampedText } from "./ClampedText";
import CommonsPhoto from "./CommonsPhoto";
import { GenreSelectionTracks, type GenreSelectionTracksSlots } from "./GenreSelectionTracks";
import type { RenderSongLink } from "@behindthemusictree/grow-core/genre-tree";
import { RenderArtistLink } from "@behindthemusictree/grow-core/genre-tree";
import { useTrackNoun } from "@behindthemusictree/grow-core/track-noun";
import { SiWikidata, SiWikipedia } from "react-icons/si";

export type GenreDetailSlots<O extends CriteriaOverview> = {
  /** Replaces the body of the default Summary section; the title and frame stay. */
  renderSummary?: (overview: O) => ReactNode;
  /** Replaces the body of the default Essential section (e.g. "Essential songs"); the title and frame stay. */
  renderEssentialTracks?: (overview: O) => ReactNode;
};

export type GenreDetailExtrasProps<O extends CriteriaOverview> = GenreDetailSlots<O> & GenreSelectionTracksSlots & {
  /** The shell already renders the overview image and its credit as its cover. */
  imageInCover?: boolean;
  genreUuid: GenreUuid;
  genreName?: string;
  selection?: GenreMusicSelection;
  wikidataId?: string | null;
  scope: GenreScope;
  getBackendBaseUrl: () => string;
  criteriaOverviewSchema?: z.ZodType<O, unknown>;
  renderGenreDetailExtras?: (overview: O) => ReactNode;
  renderArtistLink?: RenderArtistLink;
  renderSongLink?: RenderSongLink;
  /** When set, the tracks list shows only this artist's songs in the genre. */
  artist?: { uuid: string; name: string } | null;
  /** `false` disables the tracks' play: the genre has no playable songs. Undefined while its counts load. */
  playable?: boolean;
  /** genre-tree-view's Family section, placed right after the Summary. */
  family: ReactNode;
};

// Shares the overview query cache with the panel shell; neither subscription rerenders the tree.
export function GenreDetailExtras<O extends CriteriaOverview>({
  imageInCover = false,
  genreUuid,
  genreName,
  selection,
  wikidataId,
  scope,
  getBackendBaseUrl,
  criteriaOverviewSchema,
  renderGenreDetailExtras,
  renderArtistLink,
  renderSongLink,
  renderSummary,
  renderEssentialTracks,
  family,
  artist,
  playable,
  ...trackSlots
}: GenreDetailExtrasProps<O>) {
  const trackNoun = useTrackNoun();
  const { data: overview, isPending } = useFetchGenreOverview<O>(
    genreUuid,
    scope,
    getBackendBaseUrl,
    criteriaOverviewSchema,
  );

  if (isPending) {
    return (
      <>
        <PanelSection title="Summary">
          <div aria-busy="true" data-testid="genre-detail-extras-skeleton">
            <Skeleton className="h-4 w-3/4" />
          </div>
        </PanelSection>
        {family}
      </>
    );
  }
  if (!overview) return <>{family}</>;

  const { summary, summarySourceUrl, essentialSongs, image } = overview;
  const wikidataUrl = wikidataId?.startsWith("Q") ? `https://www.wikidata.org/wiki/${encodeURIComponent(wikidataId)}` : null;

  return (
    <>
      {image && !imageInCover && <CommonsPhoto image={image} alt={overview.name} creditLabel="Image" />}
      {(summarySourceUrl || wikidataUrl) && (
        <PanelSection title="Links">
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-caption text-[var(--color-text)]">
            {summarySourceUrl && (
              <a
                href={summarySourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
              >
                <SiWikipedia aria-hidden="true" className="h-3.5 w-3.5" />
                Wikipedia
              </a>
            )}
            {wikidataUrl && (
              <a
                href={wikidataUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
              >
                <SiWikidata aria-hidden="true" className="h-3.5 w-3.5" />
                Wikidata
              </a>
            )}
          </div>
        </PanelSection>
      )}
      <PanelSection title="Summary">
        {renderSummary ? (
          renderSummary(overview)
        ) : (
          <ClampedText key={genreUuid} className="text-prose text-[var(--color-text)]">
            {summary ?? "—"}
          </ClampedText>
        )}
      </PanelSection>
      {family}
      {renderGenreDetailExtras?.(overview)}
      {(renderEssentialTracks || essentialSongs) && (
        <PanelSection title={`Essential ${trackNoun.plural}`}>
          {renderEssentialTracks ? (
            renderEssentialTracks(overview)
          ) : essentialSongs && essentialSongs.length > 0 ? (
            <ul className="text-body text-[var(--color-text)]">
              {essentialSongs.map((track) => (
                <li key={track.uuid} className="py-1">
                  {track.title}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-body text-[var(--color-text)]">—</p>
          )}
        </PanelSection>
      )}
      <GenreSelectionTracks
        selection={{ genre: genreUuid, selection, ...(artist && { artistUuid: artist.uuid }) }}
        genreName={genreName}
        scope={scope}
        getBackendBaseUrl={getBackendBaseUrl}
        renderArtistLink={renderArtistLink}
        renderSongLink={renderSongLink}
        playable={playable}
        {...trackSlots}
      />
    </>
  );
}
