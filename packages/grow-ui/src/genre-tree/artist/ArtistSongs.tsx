"use client";

import { useState } from "react";
import { keepPreviousData } from "@tanstack/react-query";
import { Pagination, PanelSection, Skeleton } from "@behindthemusictree/ui";
import {
  SongDetailedSchema,
  libraryEndpoints,
  useTrackList,
  type RenderArtistLink,
  type RenderSongLink,
  type SongDetailed,
} from "@behindthemusictree/grow-core/genre-tree";
import { PaginatedResponseSchema, usePlaybackQuery } from "@behindthemusictree/grow-core/transport";
import TrackItem from "../track-list-sidebar/TrackItem";

const SongPageSchema = PaginatedResponseSchema(SongDetailedSchema);

const SORTS = [
  { ordering: "title", label: "Title" },
  { ordering: "-albumYear", label: "Year" },
] as const;
type Ordering = (typeof SORTS)[number]["ordering"];

interface ArtistSongsProps {
  artist: { uuid: string; name: string };
  getBackendBaseUrl: () => string;
  renderArtistLink: RenderArtistLink;
  renderSongLink?: RenderSongLink;
}

export default function ArtistSongs({ artist, getBackendBaseUrl, renderArtistLink, renderSongLink }: ArtistSongsProps) {
  const [page, setPage] = useState(1);
  const [ordering, setOrdering] = useState<Ordering>("title");
  const { playNewTrackListFromArtist } = useTrackList<SongDetailed>();
  const { data, isPending, isError, isPlaceholderData, refetch } = usePlaybackQuery({
    getBackendBaseUrl,
    queryKey: ["referenceSongs", "artist", artist.uuid, ordering, page],
    queryFn: (fetchBound) =>
      fetchBound(libraryEndpoints.reference.songs.list(), true, false, undefined, {
        artist: artist.uuid,
        ordering,
        page,
        playableFirst: true,
      }),
    schema: SongPageSchema,
    placeholderData: keepPreviousData,
    context: "ArtistSongs",
  });

  const play = (startSongUuid?: string) =>
    playNewTrackListFromArtist({ uuid: artist.uuid, name: artist.name }, "reference", {
      ordering,
      startSongUuid,
    });

  return (
    <PanelSection title="Songs">
      {isPending ? (
        <Skeleton className="h-14" aria-busy="true" />
      ) : isError ? (
        <p role="alert" className="text-red-600">
          Could not load songs.{" "}
          <button type="button" className="underline" onClick={() => void refetch()}>
            Retry
          </button>
        </p>
      ) : data.results.length === 0 ? (
        <p className="text-[var(--color-text-muted)]">No songs yet.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-end gap-2 mb-2">
            <div role="group" aria-label="Sort songs by" className="flex gap-1 text-caption">
              {SORTS.map((sort) => (
                <button
                  key={sort.ordering}
                  type="button"
                  aria-pressed={ordering === sort.ordering}
                  onClick={() => {
                    setOrdering(sort.ordering);
                    setPage(1);
                  }}
                  className="px-2.5 py-0.5 text-[var(--color-text)] rounded-full hover:bg-[var(--color-surface-muted)] aria-pressed:bg-gray-900 aria-pressed:text-white"
                >
                  {sort.label}
                </button>
              ))}
            </div>
          </div>
          <ul
            aria-busy={isPlaceholderData}
            className="overflow-hidden mb-2 bg-zinc-950 rounded-lg transition-opacity motion-reduce:transition-none aria-busy:opacity-60"
          >
            {data.results.map((song, index) => (
              <li key={song.uuid}>
                <TrackItem
                  track={song}
                  position={(data.page - 1) * data.pageSize + index + 1}
                  renderArtistLink={renderArtistLink}
                  renderSongLink={renderSongLink}
                  onPlay={(track) => void play(track.uuid)}
                />
              </li>
            ))}
          </ul>
          <Pagination currentPage={page} totalPages={data.totalPages} onPageChange={setPage} />
        </>
      )}
    </PanelSection>
  );
}
