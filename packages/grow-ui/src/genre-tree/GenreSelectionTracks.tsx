"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useInfiniteQuery, useMutation } from "@tanstack/react-query";
import { PanelSection, Skeleton } from "@behindthemusictree/ui";

import { INLINE_ERROR_META, isNotFoundError, isStalePlaybackRetryable, usePlaybackContext } from "@behindthemusictree/grow-core/transport";
import InlineError from "../feedback/InlineError";
import { usePlayer } from "@behindthemusictree/grow-core/player";
import { PlayStates } from "@behindthemusictree/grow-core/player";
import {
  genreSelectionTrackQueryKey, useTrackList,
  type GenreScope, type GenreSelection, type GenreSelectionOrdering,
} from "@behindthemusictree/grow-core/genre-tree";
import { isSong, type TrackBase } from "@behindthemusictree/grow-core/genre-tree";
import { MusicBrainzRecordingLink } from "./MusicBrainzRecordingLink";
import { ArtistNames, RenderArtistLink, type RenderSongLink } from "@behindthemusictree/grow-core/genre-tree";
import { capitalize, useTrackNoun } from "@behindthemusictree/grow-core/track-noun";
import TrackRow from "./TrackRow";
import { useIsTrackUnplayable } from "./useIsTrackUnplayable";

// Artist lists are read and queued by title; the genre's own lists use the backend's order. The catalogue puts
// playable songs first within either.
const ARTIST_ORDERING: GenreSelectionOrdering = "title";

export type GenreSelectionTracksSlots = {
  /** Rendered first in each row, e.g. a selection checkbox. `index` is the row's position in the loaded list. */
  renderSongLeading?: (song: TrackBase, index: number) => ReactNode;
  /** Rendered last in each row. The song's own genre is `song.genre`. */
  renderSongActions?: (song: TrackBase) => ReactNode;
  /** Rendered after the list, e.g. a "+ Link" button or a selection bar, which can stick to the panel's bottom. */
  renderTracksToolbar?: () => ReactNode;
};

export type GenreSelectionTracksProps = GenreSelectionTracksSlots & {
  /** The genre (or `genreless`), its coverage and an optional artist. The list shows it and playing a row queues it. */
  selection: GenreSelection;
  genreName?: string;
  scope: GenreScope;
  getBackendBaseUrl: () => string;
  /** When set, artist names render through it (e.g. a router `Link`). */
  renderArtistLink?: RenderArtistLink;
  /** When set, song titles render through it (e.g. open the song panel) instead of linking to MusicBrainz. */
  renderSongLink?: RenderSongLink;
  /** `false` disables every row's play: the selection has no playable songs. Undefined while its counts load. */
  playable?: boolean;
};

/**
 * Lists the selection's catalogue page by page, playable songs first, then unplayable ones. Playing a row queues
 * the selection's playable songs from that row, through the same selection endpoint that serves the list.
 */
export function GenreSelectionTracks({
  selection,
  genreName: selectedGenreName,
  scope,
  getBackendBaseUrl,
  renderArtistLink,
  renderSongLink,
  renderSongLeading,
  renderSongActions,
  renderTracksToolbar,
  playable,
}: GenreSelectionTracksProps) {
  const { fetchGenreSelectionTracksPage, playNewTrackListFromGenreSelection } = useTrackList();
  const { playerTrackObject, playState, handlePlayPauseAction } = usePlayer();
  const trackNoun = useTrackNoun();
  const isTrackUnplayable = useIsTrackUnplayable();
  const genreName = selectedGenreName ?? "Genre";
  const ordering = selection.artistUuid ? ARTIST_ORDERING : undefined;

  const playback = usePlaybackContext();

  const { data, isPending, isError, isFetchNextPageError, isFetching, refetch, hasNextPage, fetchNextPage } = useInfiniteQuery({
    queryKey: [
      ...genreSelectionTrackQueryKey(scope, getBackendBaseUrl(), selection, "catalogue", ordering),
      ...(playback.key ? [playback.key] : []),
    ],
    queryFn: ({ pageParam }) => fetchGenreSelectionTracksPage(selection, "catalogue", { ordering, ...(pageParam && { cursor: pageParam }) }),
    initialPageParam: "",
    getNextPageParam: (lastPage) => lastPage.nextPage ?? undefined,
    enabled: playback.ready,
    retry: (failureCount, error) => failureCount < 1 && isStalePlaybackRetryable(error),
    retryDelay: 0,
    meta: INLINE_ERROR_META,
  });

  // State, not a ref object: PanelSection unmounts its body when collapsed, so the observer must
  // re-attach when the sentinel remounts.
  const [sentinel, setSentinel] = useState<HTMLLIElement | null>(null);
  // Nothing loads on its own while a request runs or the list is in error: a failed page leaves the sentinel
  // visible, and observing it again would re-request that page in a loop, or cancel a refresh in progress.
  useEffect(() => {
    if (!hasNextPage || isFetching || isError || !sentinel) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        void fetchNextPage({ cancelRefetch: false });
      }
    });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetching, isError, fetchNextPage, sentinel]);

  const pages = data?.pages ?? [];
  const tracks = pages.flatMap((page) => page.tracks);
  const total = pages[0]?.total ?? undefined;

  // A user action: a failure reaches the mutation fallback toast once. It starts even offline, so a click never waits
  // for reconnection, when the user may have left the panel.
  const playMutation = useMutation({
    mutationFn: async (startSongUuid: string) => {
      try {
        await playNewTrackListFromGenreSelection(selection, scope, { label: genreName, ordering, startSongUuid });
      } catch (error) {
        // The start song left the list after it was rendered: play the list from its top instead.
        if (!isNotFoundError(error)) throw error;
        await playNewTrackListFromGenreSelection(selection, scope, { label: genreName, ordering });
      }
    },
    meta: { blocking: false },
    networkMode: "always",
  });
  const play = (startSongUuid: string) => playMutation.mutate(startSongUuid);

  return (
    <PanelSection title={`${capitalize(trackNoun.plural)}${total !== undefined ? ` (${total})` : ""}`}>
      <div>
      {isPending ? (
        <Skeleton className="h-4 w-3/4" aria-busy="true" />
      ) : isError && tracks.length === 0 ? (
        <InlineError message={`Couldn't load ${trackNoun.plural}.`} onRetry={() => void refetch()} />
      ) : tracks.length === 0 ? (
        <p>—</p>
      ) : (
        <ul
          // A toolbar may stick over the bottom of the list: a control focused under it has to scroll above it.
          className={`mt-1 text-body [container-type:inline-size] ${renderTracksToolbar ? "[&_:is(a,button,input)]:scroll-mb-28" : ""}`}
          aria-label={`${genreName} ${trackNoun.plural}`}
        >
          {tracks.map((track, index) => {
            const artistNames = track.artists?.map((artist) => artist.name).join(", ");
            const isCurrent = playerTrackObject?.track.id === track.uuid;
            const isUnplayable = playable === false || isTrackUnplayable(track);
            // A playing or loading current row has nothing to start: its title link keeps its normal click.
            const isActive = isCurrent && (playState === PlayStates.PLAYING || playState === PlayStates.LOADING);
            const playOrToggle = () => (isCurrent ? handlePlayPauseAction() : play(track.uuid));
            return (
              <li key={track.uuid}>
                <TrackRow
                  uuid={track.uuid}
                  label={artistNames ? `${track.title} — ${artistNames}` : track.title}
                  isCurrent={isCurrent}
                  isUnplayable={isUnplayable}
                  onPlayPause={playOrToggle}
                  onRowTap={isActive ? null : playOrToggle}
                  title={
                    renderSongLink ? (
                      renderSongLink(track)
                    ) : isSong(track) ? (
                      <MusicBrainzRecordingLink song={track} className="hover:underline focus-visible:underline">
                        {track.title}
                      </MusicBrainzRecordingLink>
                    ) : (
                      track.title
                    )
                  }
                  artists={track.artists?.length ? <ArtistNames artists={track.artists} renderArtistLink={renderArtistLink} /> : null}
                  album={track.album?.name ?? null}
                  genreName={track.genre?.name}
                  leading={renderSongLeading?.(track, index)}
                  actions={renderSongActions?.(track)}
                />
              </li>
            );
          })}
          {hasNextPage && <li ref={setSentinel} aria-hidden="true" className="h-4" />}
        </ul>
      )}
      {isError && tracks.length > 0 && (isFetchNextPageError ? (
        <InlineError message={`Couldn't load more ${trackNoun.plural}.`} onRetry={() => void fetchNextPage()} />
      ) : (
        <InlineError message={`Couldn't refresh ${trackNoun.plural}.`} onRetry={() => void refetch()} />
      ))}
      {renderTracksToolbar?.()}
      </div>
    </PanelSection>
  );
}
