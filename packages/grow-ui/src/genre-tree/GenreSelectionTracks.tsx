"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useInfiniteQuery, useMutation } from "@tanstack/react-query";
import { FaPlay, FaPause } from "react-icons/fa";
import { PanelSection, RingLoader, Skeleton } from "@behindthemusictree/ui";

import { INLINE_ERROR_META, isNotFoundError, usePlaybackContext } from "@behindthemusictree/grow-core/transport";
import InlineError from "../feedback/InlineError";
import { usePlayer } from "@behindthemusictree/grow-core/player";
import { PlayStates } from "@behindthemusictree/grow-core/player";
import {
  genreSelectionTrackQueryKey, useTrackList,
  type GenreScope, type GenreSelection, type GenreSelectionOrdering,
} from "@behindthemusictree/grow-core/genre-tree";
import { isSong, songUnplayableReason, type TrackBase } from "@behindthemusictree/grow-core/genre-tree";
import { MusicBrainzRecordingLink } from "./MusicBrainzRecordingLink";
import { ArtistNames, RenderArtistLink, type RenderSongLink } from "@behindthemusictree/grow-core/genre-tree";
import { capitalize, useTrackNoun } from "@behindthemusictree/grow-core/track-noun";
import { useTouchRowTap } from "./useTouchRowTap";

// Artist lists are read and queued by title; the genre's own lists use the backend's order.
const ARTIST_ORDERING: GenreSelectionOrdering = "title";

// Container query on the list (arbitrary variant: Tailwind 3 core has no `@container`): once the
// list is wide (expanded info panel), title, artist and album become columns instead of one line.
// Class names stay literal so Tailwind's scanner sees them.
const TEXT_CELL = "min-w-0 flex-1 truncate [@container(min-width:40rem)]:flex [@container(min-width:40rem)]:gap-2";
const TITLE_CELL = "[@container(min-width:40rem)]:flex-[2] [@container(min-width:40rem)]:truncate";
const COLUMN_CELL = "[@container(min-width:40rem)]:flex-1 [@container(min-width:40rem)]:truncate";
const ALBUM_CELL = `hidden [@container(min-width:40rem)]:block ${COLUMN_CELL}`;
const SEPARATOR = "[@container(min-width:40rem)]:hidden";

type PlayableTrackRowProps = {
  isCurrent: boolean;
  onRowTap: (() => void) | null;
  leading: ReactNode;
  control: ReactNode;
  text: ReactNode;
  actions: ReactNode;
};

// On a touch screen the whole row plays; the play control is hidden there and kept for screen readers.
function PlayableTrackRow({ isCurrent, onRowTap, leading, control, text, actions }: PlayableTrackRowProps) {
  const rowTap = useTouchRowTap(onRowTap);
  return (
    <li
      className={`group flex min-h-8 items-center gap-1 rounded px-1 hover:bg-[var(--color-neutral-100)] ${isCurrent ? "font-medium text-[var(--color-primary)]" : ""}`}
      onPointerDown={rowTap.onPointerDown}
      onPointerCancel={rowTap.onPointerCancel}
      onClickCapture={rowTap.onClickCapture}
    >
      <span data-row-tap-ignore className="contents">{leading}</span>
      {control}
      {text}
      <span data-row-tap-ignore className="contents">{actions}</span>
    </li>
  );
}

export type GenreSelectionTracksSlots = {
  /** Rendered first in each row, e.g. a selection checkbox. `index` is the row's position in the loaded list. */
  renderSongLeading?: (song: TrackBase, index: number) => ReactNode;
  /** Rendered last in each row. The song's own genre is `song.genre`. */
  renderSongActions?: (song: TrackBase) => ReactNode;
  /** Rendered between the title and the list, e.g. a "+ Link" button or a selection bar. */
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
 * Lists the selection's catalogue (unplayable songs included, greyed out) page by page. Playing a row queues the
 * selection's playable songs from that row, through the same selection endpoint that serves the list.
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
    retry: (failureCount, error) => failureCount < 1 && error instanceof DOMException && error.name === "AbortError",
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
      {renderTracksToolbar?.()}
      {isPending ? (
        <Skeleton className="h-4 w-3/4" aria-busy="true" />
      ) : isError && tracks.length === 0 ? (
        <InlineError message={`Couldn't load ${trackNoun.plural}.`} onRetry={() => void refetch()} />
      ) : tracks.length === 0 ? (
        <p>—</p>
      ) : (
        <ul className="mt-1 text-body [container-type:inline-size]" aria-label={`${genreName} ${trackNoun.plural}`}>
          {tracks.map((track, index) => {
            const label = track.artists?.length
              ? `${track.title} — ${track.artists.map((artist) => artist.name).join(", ")}`
              : track.title;
            const isCurrent = playerTrackObject?.track.id === track.uuid;
            const isPlaying = isCurrent && playState === PlayStates.PLAYING;
            const text = (
              <span className={TEXT_CELL}>
                <span data-row-tap-title className={TITLE_CELL}>
                  {renderSongLink ? (
                    renderSongLink(track)
                  ) : isSong(track) ? (
                    <MusicBrainzRecordingLink song={track} className="hover:underline focus-visible:underline">
                      {track.title}
                    </MusicBrainzRecordingLink>
                  ) : (
                    track.title
                  )}
                </span>
                {track.artists?.length ? <span className={SEPARATOR}>{" — "}</span> : null}
                <span className={COLUMN_CELL}>
                  {track.artists?.length ? (
                    <ArtistNames artists={track.artists} renderArtistLink={renderArtistLink} />
                  ) : null}
                </span>
                {track.album && <span className={ALBUM_CELL}>{track.album.name}</span>}
              </span>
            );
            const leading = renderSongLeading?.(track, index);
            const actions = renderSongActions?.(track);
            const isUnplayable = playable === false || (isSong(track) && songUnplayableReason(track) !== null);
            if (isUnplayable) {
              return (
                <li key={track.uuid} className="flex min-h-8 items-center gap-1 px-1 opacity-50">
                  {leading}
                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    aria-label={label}
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full opacity-0 cursor-not-allowed [@media(any-hover:none)]:hidden"
                  >
                    <FaPlay size={10} />
                  </button>
                  {text}
                  {actions}
                </li>
              );
            }
            const control = (
              <button
                type="button"
                aria-label={`${isPlaying ? "Pause" : "Play"} ${label}`}
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full cursor-pointer group-hover:opacity-100 focus-visible:opacity-100 [@media(any-hover:none)]:sr-only ${isCurrent && playState !== PlayStates.STOPPED ? "opacity-100" : "opacity-0"}`}
                onClick={() => (isCurrent ? handlePlayPauseAction() : play(track.uuid))}
              >
                {isCurrent && playState === PlayStates.LOADING ? (
                  <RingLoader size={10} />
                ) : isPlaying ? (
                  <FaPause size={10} />
                ) : (
                  <FaPlay size={10} />
                )}
              </button>
            );
            // A playing or loading current row has nothing to start: its title link keeps its normal click.
            const isActive = isCurrent && (playState === PlayStates.PLAYING || playState === PlayStates.LOADING);
            const onRowTap = isActive
              ? null
              : () => {
                  if (!isCurrent) play(track.uuid);
                  else handlePlayPauseAction();
                };
            return (
              <PlayableTrackRow
                key={track.uuid}
                isCurrent={isCurrent}
                onRowTap={onRowTap}
                leading={leading}
                control={control}
                text={text}
                actions={actions}
              />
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
      </div>
    </PanelSection>
  );
}
