"use client";

/**
 * Adapted from grow-the-music-tree-frontend's original `TrackListContext.tsx`: dropped
 * `playNewTrackListFromPlaylist`/`TrackListOriginFromPlaylist` (Spotify-library playlist origin,
 * out of scope — see `models/TrackListOrigin.ts`), and calls into `usePlayer()`'s generalized
 * `loadTrackForPlayer(trackId)` (see `../player/PlayerContext.tsx`) instead of the original
 * `(track, scope)` signature.
 */

import { createContext, useState, useContext, ReactNode, useCallback, useEffect, useMemo, useRef } from "react";
import { z } from "zod";
import { QueryObserver, useQueryClient } from "@tanstack/react-query";
import { genreMusicQueryParams, type GenreMusicSelection } from "./lib/genre-music-selection";
import { usePlaybackContext } from "../transport/PlaybackContext";
import { usePlaybackFetch } from "../transport/usePlaybackFetch";
import { isNotFoundError } from "../transport/app-errors/app-error";
import { readRetry } from "../transport/lib/resource-result";
import { isStalePlaybackRetryable } from "../transport/playback-stale";
import { PaginatedResponseSchema } from "../transport/lib/paginated-response";
import { parseWithLog } from "../transport/lib/parse-with-log";
import { reportBackendFailure } from "../transport/backend-failure-reporter";
import { TrackBase } from "./schemas/track/base";
import { CriteriaPlaylistMinimum } from "./schemas/criteria-playlist/minimum";
import { makeTrackPlaylistRelPageSchema } from "./schemas/track-playlist-rel/without-playlist";
import { genrePlaylistEndpoints } from "./api/genre-playlists";
import { libraryEndpoints } from "./api/library";
import TrackList, { TrackListFromTrack, TrackListFromCriteriaPlaylist, TrackListFromArtist } from "./models/TrackList";
import {
  TrackListOriginFromTrack,
  TrackListOriginFromCriteriaPlaylist,
  TrackListOriginFromArtist,
  TrackListOriginFromGenreCatalogue,
  TrackListOriginFromGenreSelection,
  ArtistTrackListOriginInput,
  ArtistSongsOrdering,
} from "./models/TrackListOrigin";
import { TrackListOriginType } from "./models/TrackListOriginType";
import { usePlayer } from "../player/PlayerContext";
import type { PlayerTrackEndEvent } from "../player/PlayerContext";
import { useTrackListSidebarVisibility } from "./TrackListSidebarVisibilityContext";
import type { GenrePlaylistUuid, GenreUuid } from "./schemas/ids";
import { isSong, songUnplayableReason } from "./schemas/song/detailed";
import { genreSelectionTrackParams, getGenreSelectionCursor, type GenreSelection, type GenreSelectionMode, type GenreSelectionOrdering } from "./lib/genre-selection";
import { assertReferenceScope, type GenreScope } from "./lib/reference-scope";

const TRACKS_PAGE_SIZE = 100;
// Load the next page once the selected track is this close to the end of what's loaded, so
// auto-advance and next-track never run out.
const AUTO_LOAD_REMAINING_TRACKS = 10;
// Keep each blocked embed visible long enough for the row reposition and dim state to register.
const AUTO_SKIP_DELAY_MS = 1_000;
// Transient page failures follow readRetry's budget with exponential backoff from this base (1 s, 2 s, 4 s).
// A stale playback context has its own single immediate retry, as playback queries do.
const PAGE_RETRY_BASE_DELAY_MS = 1_000;

// `nextPage` is a page number for playlist, artist and catalogue origins and a cursor for genre selections.
function requirePageNumber(nextPage: number | string): number {
  if (typeof nextPage !== "number") throw new Error(`Expected a page number, got cursor "${nextPage}"`);
  return nextPage;
}

function requireCursor(nextPage: number | string): string {
  if (typeof nextPage !== "string") throw new Error(`Expected a cursor, got page ${nextPage}`);
  return nextPage;
}

function requireNumberedNextPage(nextPage: number | string | null): number | null {
  if (typeof nextPage === "string") throw new Error(`Expected a page number, got cursor "${nextPage}"`);
  return nextPage;
}

function isTrackPlayable<T extends TrackBase>(
  track: T,
  runtimeUnplayableTrackIds: ReadonlySet<string>,
  hasPlaybackFailure: (videoId: string) => boolean,
) {
  return (
    !runtimeUnplayableTrackIds.has(track.uuid) &&
    (!isSong(track) || (
      songUnplayableReason(track) === null &&
      (!track.youtubeVideo || !hasPlaybackFailure(track.youtubeVideo.id))
    ))
  );
}

export type GenrePlaylistTracksPage<T> = { tracks: T[]; total: number; nextPage: number | null };

// Keys a page by the playing list it belongs to, so replaying identical criteria never reuses an old page.
const originKeys = new WeakMap<object, number>();
let nextOriginKey = 0;
const originKeyOf = (origin: object) => {
  let key = originKeys.get(origin);
  if (key === undefined) {
    key = ++nextOriginKey;
    originKeys.set(origin, key);
  }
  return key;
};

/** `total` is null unless the request asked for it; `nextPage` is the continuation cursor. */
export type GenreSelectionTracksPage<T> = { tracks: T[]; total: number | null; nextPage: string | null };

export type PlayGenreSelectionOptions = { label: string; ordering?: GenreSelectionOrdering; startSongUuid?: string };

export type PlayGenrePlaylistOptions = { startSongUuid?: string; selection?: GenreMusicSelection; artistUuid?: string };

export type PlayArtistOptions = { ordering: ArtistSongsOrdering; startSongUuid?: string; genreUuid?: GenreUuid; selection?: GenreMusicSelection };

interface TrackListContextType<T extends TrackBase> {
  trackList: TrackList<T> | null;
  selectedTrack: T | null;
  autoAdvanceScrollRequest: { id: number; trackUuid: string } | null;
  runtimeUnplayableTrackIds: ReadonlySet<string>;
  hasNextTrack: boolean;
  hasPreviousTrack: boolean;
  playNextTrack: () => void;
  playPreviousTrack: () => void;
  playTrack: (trackUuid: string) => void;
  /** Stops playback and drops the list with any playback still pending. */
  closePlayer: () => void;
  playNewTrackListFromTrackUuid: (track: T, scope: GenreScope) => void;
  /**
   * Fetches the playlist's first tracks page and plays its first track. Rejects on fetch/parse failure.
   * With `startSongUuid`, the list starts at that track (`?from=`), so earlier tracks aren't
   * queued; rejects when the playlist doesn't contain it.
   */
  playNewTrackListFromGenrePlaylist: (
    genrePlaylist: CriteriaPlaylistMinimum,
    scope: GenreScope,
    options?: PlayGenrePlaylistOptions,
  ) => Promise<void>;
  /**
   * Fetches the artist's first page of playable songs in `ordering` and plays the first one;
   * later pages load lazily. With `startSongUuid`, the list starts at that song (`?from=`); with
   * `genreUuid`, only the songs in that genre's subtree are queued (`?genre=`).
   * Rejects on fetch/parse failure, or when the artist's playable songs don't contain it.
   */
  playNewTrackListFromArtist: (
    artist: ArtistTrackListOriginInput,
    scope: GenreScope,
    options: PlayArtistOptions,
  ) => Promise<void>;
  /** Plays the selected genre's catalogue, independently of playlist membership. */
  playNewTrackListFromGenreCatalogue: (
    genre: { uuid: GenreUuid; name: string },
    scope: GenreScope,
    options?: { startSongUuid?: string; selection?: GenreMusicSelection },
  ) => Promise<void>;
  /**
   * Plays the selection's playable songs, queued and paged by cursor. `label` names the list. With
   * `startSongUuid` the list starts at that song; rejects when the selection does not contain it.
   */
  playNewTrackListFromGenreSelection: (
    selection: GenreSelection,
    scope: GenreScope,
    options: PlayGenreSelectionOptions,
  ) => Promise<void>;
  /** One page of a genre selection. Mode `catalogue` counts unplayable songs too; `playable` filters them out. */
  fetchGenreSelectionTracksPage: (
    selection: GenreSelection,
    mode: GenreSelectionMode,
    options?: { ordering?: GenreSelectionOrdering; from?: string; cursor?: string; withTotal?: boolean },
  ) => Promise<GenreSelectionTracksPage<T>>;
  /** One page of a genre playlist's tracks, parsed with the provider's track schema; `from` starts the list at that track. */
  fetchGenrePlaylistTracksPage: (
    uuid: GenrePlaylistUuid,
    scope: GenreScope,
    page: number,
    from?: string,
    selection?: GenreMusicSelection,
    artistUuid?: string,
  ) => Promise<GenrePlaylistTracksPage<T>>;
  /** Appends the next tracks page of the current genre-playlist or artist list; no-op when fully loaded or already loading. */
  loadMore: () => Promise<void>;
  /**
   * Swaps in a fresh copy of a listed track (matched by `uuid`), and the selected track if it is
   * that one; no-op when the track isn't listed. Call it from a track mutation's `onSuccess`.
   */
  updateTrack: (track: T) => void;
}

const TrackListContext = createContext<TrackListContextType<TrackBase> | undefined>(undefined);

interface TrackListProviderProps<T extends TrackBase> {
  children: ReactNode;
  getBackendBaseUrl: () => string;
  schema: z.ZodType<T, unknown>;
}

export function TrackListProvider<T extends TrackBase>({
  children,
  getBackendBaseUrl,
  schema,
}: TrackListProviderProps<T>) {
  const queryClient = useQueryClient();
  const [trackList, setTrackList] = useState<TrackList<T> | null>(null);
  const [selectedTrack, setSelectedTrack] = useState<T | null>(null);
  const [autoAdvanceScrollRequest, setAutoAdvanceScrollRequest] = useState<{
    id: number;
    trackUuid: string;
  } | null>(null);
  const { loadTrackForPlayer, setOnTrackEnd, hasPlaybackFailure, playerTrackObject, stop } = usePlayer();
  const [failureClock, setFailureClock] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setFailureClock((tick) => tick + 1), 30_000);
    return () => clearInterval(timer);
  }, []);
  const runtimeUnplayableTrackIds = useMemo<ReadonlySet<string>>(() => new Set(
    (trackList?.tracks ?? []).filter((track) => isSong(track) && track.youtubeVideo && hasPlaybackFailure(track.youtubeVideo.id)).map((track) => track.uuid),
  ), [trackList, hasPlaybackFailure, playerTrackObject, failureClock]);
  const { showTrackListSidebar } = useTrackListSidebarVisibility();
  const playback = usePlaybackContext();
  const { fetchBound, fetchLatest } = usePlaybackFetch(getBackendBaseUrl);
  const pageSchema = useMemo(() => makeTrackPlaylistRelPageSchema(schema), [schema]);
  // Identifies the latest play request / in-flight page load, so late responses for a list that's
  // no longer current are dropped.
  const latestPlayRequestRef = useRef(0);
  const startingPlaybackRef = useRef(false);
  const loadedContextRef = useRef(playback.key);
  const autoAdvanceScrollRequestIdRef = useRef(0);
  const delayedTrackLoadRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadingOriginRef = useRef<TrackListOriginFromCriteriaPlaylist | TrackListOriginFromArtist | TrackListOriginFromGenreCatalogue | TrackListOriginFromGenreSelection | null>(null);
  const loadObserverRef = useRef<QueryObserver<GenreSelectionTracksPage<T> | GenrePlaylistTracksPage<T>> | null>(null);
  // Destroying the observer of a replaced list keeps its late failure from toasting over the new one.
  useEffect(
    () => () => {
      loadObserverRef.current?.destroy();
      loadObserverRef.current = null;
    },
    [trackList?.origin],
  );
  const pendingAdvanceRef = useRef<{
    trackId: string;
    origin: TrackList<T>["origin"];
    delayLoad: boolean;
  } | null>(null);

  const clearDelayedTrackLoad = useCallback(() => {
    if (delayedTrackLoadRef.current !== null) {
      clearTimeout(delayedTrackLoadRef.current);
      delayedTrackLoadRef.current = null;
    }
  }, []);

  // The latest action wins over a list still loading; its superseded request never resets the flag itself.
  const dropLoadingList = useCallback(() => {
    latestPlayRequestRef.current++;
    startingPlaybackRef.current = false;
  }, []);

  const requestAutoAdvanceScroll = useCallback((trackUuid: string) => {
    setAutoAdvanceScrollRequest({ id: ++autoAdvanceScrollRequestIdRef.current, trackUuid });
  }, []);

  const loadTrackAfterSkipDelay = useCallback(
    (trackUuid: string) => {
      clearDelayedTrackLoad();
      delayedTrackLoadRef.current = setTimeout(() => {
        delayedTrackLoadRef.current = null;
        loadTrackForPlayer(trackUuid);
      }, AUTO_SKIP_DELAY_MS);
    },
    [clearDelayedTrackLoad, loadTrackForPlayer],
  );

  const fetchTracksPage = useCallback(
    async (uuid: GenrePlaylistUuid, scope: GenreScope, page: number, from?: string, selection?: GenreMusicSelection, artistUuid?: string): Promise<GenrePlaylistTracksPage<T>> => {
      assertReferenceScope(scope);
      const endpoint = genrePlaylistEndpoints.reference.tracks(uuid);
      const params = { page, pageSize: TRACKS_PAGE_SIZE, ...(from && { from }), ...genreMusicQueryParams(selection), ...(artistUuid && { artist: artistUuid }) };
      const response = await (page === 1 ? fetchLatest : fetchBound)(endpoint, true, false, {}, params, false);
      const parsed = parseWithLog(pageSchema, response, "fetchGenrePlaylistTracksPage");
      return {
        tracks: parsed.results.map((rel) => rel.track as T),
        total: parsed.overallTotal,
        nextPage: parsed.next ? parsed.page + 1 : null,
      };
    },
    [fetchBound, fetchLatest, pageSchema],
  );

  const cataloguePageSchema = useMemo(() => PaginatedResponseSchema(schema), [schema]);

  const fetchCatalogueTracksPage = useCallback(
    async (origin: TrackListOriginFromArtist | TrackListOriginFromGenreCatalogue, page: number): Promise<GenrePlaylistTracksPage<T>> => {
      const params = {
        ...(origin instanceof TrackListOriginFromArtist && { artist: origin.uuid }),
        playable: true,
        ordering: origin.ordering,
        page,
        pageSize: TRACKS_PAGE_SIZE,
        ...(origin.from && { from: origin.from }),
        ...(origin.genreUuid && { genre: origin.genreUuid }),
        ...genreMusicQueryParams(origin.selection),
      };
      const response = await (page === 1 ? fetchLatest : fetchBound)(
        libraryEndpoints.reference.songs.list(),
        true,
        false,
        {},
        params,
        false,
      );
      const parsed = parseWithLog(cataloguePageSchema, response, "fetchCatalogueTracksPage");
      return { tracks: parsed.results, total: parsed.overallTotal, nextPage: parsed.next ? parsed.page + 1 : null };
    },
    [fetchBound, fetchLatest, cataloguePageSchema],
  );

  const advanceAfterTrackEnd = useCallback(
    (event?: PlayerTrackEndEvent) => {
      const completedTrackId = event?.trackId ?? selectedTrack?.uuid;
      if (!completedTrackId || !trackList) return;
      // Ignore late media events from a track that is no longer selected.
      if (selectedTrack && selectedTrack.uuid !== completedTrackId) return;

      const isEmbeddingBlocked = event?.error?.code === 100 || event?.error?.code === 101 || event?.error?.code === 150;
      if (event?.error) {
        if (!isEmbeddingBlocked) return;
      }

      const currentIndex = trackList.tracks.findIndex((track) => track.uuid === completedTrackId);
      if (currentIndex === -1) return;
      const nextTrack = trackList.tracks
        .slice(currentIndex + 1)
        .find((track) => isTrackPlayable(track, runtimeUnplayableTrackIds, hasPlaybackFailure));
      if (!nextTrack) {
        pendingAdvanceRef.current = trackList.nextPage === null
          ? null
          : { trackId: completedTrackId, origin: trackList.origin, delayLoad: isEmbeddingBlocked };
        return;
      }

      pendingAdvanceRef.current = null;
      requestAutoAdvanceScroll(nextTrack.uuid);
      setSelectedTrack(nextTrack);
      if (isEmbeddingBlocked) loadTrackAfterSkipDelay(nextTrack.uuid);
      else loadTrackForPlayer(nextTrack.uuid);
    },
    [
      trackList,
      loadTrackAfterSkipDelay,
      loadTrackForPlayer,
      requestAutoAdvanceScroll,
      runtimeUnplayableTrackIds,
      hasPlaybackFailure,
      selectedTrack,
    ],
  );

  useEffect(() => {
    setOnTrackEnd(trackList && selectedTrack ? advanceAfterTrackEnd : null);
    return () => setOnTrackEnd(null);
  }, [advanceAfterTrackEnd, trackList, selectedTrack, setOnTrackEnd]);

  const playTrack = useCallback(
    (trackUuid: string) => {
      const track = trackList?.tracks.find((candidate) => candidate.uuid === trackUuid);
      if (!track) return;
      dropLoadingList();
      clearDelayedTrackLoad();
      pendingAdvanceRef.current = null;
      setAutoAdvanceScrollRequest(null);
      setSelectedTrack(track);
      loadTrackForPlayer(track.uuid);
    },
    [dropLoadingList, clearDelayedTrackLoad, loadTrackForPlayer, trackList],
  );

  const closePlayer = useCallback(() => {
    dropLoadingList();
    clearDelayedTrackLoad();
    pendingAdvanceRef.current = null;
    setAutoAdvanceScrollRequest(null);
    setTrackList(null);
    setSelectedTrack(null);
    stop();
  }, [dropLoadingList, clearDelayedTrackLoad, stop]);

  const playNewTrackListFromTrackUuid = useCallback(
    (track: T, scope: GenreScope) => {
      assertReferenceScope(scope);
      dropLoadingList();
      loadedContextRef.current = playback.snapshot().key;
      clearDelayedTrackLoad();
      setAutoAdvanceScrollRequest(null);
      const origin = new TrackListOriginFromTrack(track, scope);
      const newTrackList = new TrackListFromTrack([track], origin);

      setTrackList(newTrackList);
      setSelectedTrack(track);
      showTrackListSidebar();
      loadTrackForPlayer(track.uuid);
    },
    [dropLoadingList, clearDelayedTrackLoad, showTrackListSidebar, loadTrackForPlayer],
  );

  const playNewTrackListFromGenrePlaylist = useCallback(
    async (genrePlaylist: CriteriaPlaylistMinimum, scope: GenreScope, options?: PlayGenrePlaylistOptions) => {
      clearDelayedTrackLoad();
      const request = ++latestPlayRequestRef.current;
      startingPlaybackRef.current = true;
      const from = options?.startSongUuid;
      let page: GenrePlaylistTracksPage<T>;
      try {
        page = await fetchTracksPage(genrePlaylist.uuid, scope, 1, from, options?.selection, options?.artistUuid);
      } catch (error) {
        if (request !== latestPlayRequestRef.current) {
          // Returning hides the error from the caller, so nothing else can report it.
          reportBackendFailure(error, "query");
          return;
        }
        startingPlaybackRef.current = false;
        throw error;
      }
      if (request !== latestPlayRequestRef.current) return;
      startingPlaybackRef.current = false;
      loadedContextRef.current = playback.snapshot().key;

      const startTrack = page.tracks[0];
      if (from && startTrack?.uuid !== from) {
        throw new Error(`Genre playlist ${genrePlaylist.uuid} did not start at track ${from}`);
      }
      if (!startTrack) {
        console.warn("No playable tracks found in genre playlist");
        return;
      }

      const origin = new TrackListOriginFromCriteriaPlaylist(genrePlaylist, scope, from, options?.selection, options?.artistUuid);
      setAutoAdvanceScrollRequest(null);
      setTrackList(new TrackListFromCriteriaPlaylist(page.tracks, origin, page.total, page.nextPage));
      setSelectedTrack(startTrack);
      showTrackListSidebar();
      loadTrackForPlayer(startTrack.uuid);
    },
    [clearDelayedTrackLoad, fetchTracksPage, showTrackListSidebar, loadTrackForPlayer],
  );

  const playCatalogue = useCallback(
    async (origin: TrackListOriginFromArtist | TrackListOriginFromGenreCatalogue) => {
      clearDelayedTrackLoad();
      const request = ++latestPlayRequestRef.current;
      startingPlaybackRef.current = true;
      const from = origin.from;
      let page: GenrePlaylistTracksPage<T>;
      try {
        page = await fetchCatalogueTracksPage(origin, 1);
      } catch (error) {
        if (request !== latestPlayRequestRef.current) {
          // Returning hides the error from the caller, so nothing else can report it.
          reportBackendFailure(error, "query");
          return;
        }
        startingPlaybackRef.current = false;
        throw error;
      }
      if (request !== latestPlayRequestRef.current) return;
      startingPlaybackRef.current = false;
      loadedContextRef.current = playback.snapshot().key;

      const startTrack = page.tracks[0];
      if (from && startTrack?.uuid !== from) {
        throw new Error(`${origin instanceof TrackListOriginFromArtist ? "Artist" : "Catalogue"} ${origin.uuid} did not start at song ${from}`);
      }
      if (!startTrack) {
        console.warn("No playable songs found in catalogue");
        return;
      }

      setTrackList(origin instanceof TrackListOriginFromArtist
        ? new TrackListFromArtist(page.tracks, origin, page.total, page.nextPage)
        : new TrackList(page.tracks, origin, page.total, page.nextPage));
      setAutoAdvanceScrollRequest(null);
      setSelectedTrack(startTrack);
      showTrackListSidebar();
      loadTrackForPlayer(startTrack.uuid);
    },
    [clearDelayedTrackLoad, fetchCatalogueTracksPage, showTrackListSidebar, loadTrackForPlayer],
  );

  const genreSelectionPageSchema = useMemo(
    () => z.object({ overallTotal: z.number().nullable(), next: z.string().url().nullable(), results: z.array(schema) }),
    [schema],
  );

  const fetchGenreSelectionTracksPage = useCallback(
    async (
      selection: GenreSelection,
      mode: GenreSelectionMode,
      options: { ordering?: GenreSelectionOrdering; from?: string; cursor?: string; withTotal?: boolean } = {},
    ): Promise<GenreSelectionTracksPage<T>> => {
      const params = genreSelectionTrackParams(selection, mode, { pageSize: TRACKS_PAGE_SIZE, ...options });
      const isFirstPage = options.cursor === undefined;
      const response = await (isFirstPage ? fetchLatest : fetchBound)(
        libraryEndpoints.reference.songs.selection(),
        true,
        false,
        {},
        params,
        false,
      );
      const parsed = parseWithLog(genreSelectionPageSchema, response, "fetchGenreSelectionTracksPage");
      if (options.withTotal && parsed.overallTotal === null) throw new Error("Genre selection response has no total");
      return { tracks: parsed.results, total: parsed.overallTotal, nextPage: getGenreSelectionCursor(parsed.next) };
    },
    [fetchBound, fetchLatest, genreSelectionPageSchema],
  );

  const playGenreSelection = useCallback(
    async (origin: TrackListOriginFromGenreSelection) => {
      clearDelayedTrackLoad();
      const request = ++latestPlayRequestRef.current;
      startingPlaybackRef.current = true;
      const from = origin.from;
      let page: GenreSelectionTracksPage<T>;
      try {
        page = await fetchGenreSelectionTracksPage(origin.selection, origin.mode, { ordering: origin.ordering, from, withTotal: true });
      } catch (error) {
        if (request !== latestPlayRequestRef.current) {
          // Returning hides the error from the caller, so nothing else can report it.
          reportBackendFailure(error, "query");
          return;
        }
        startingPlaybackRef.current = false;
        throw error;
      }
      if (request !== latestPlayRequestRef.current) return;
      startingPlaybackRef.current = false;
      loadedContextRef.current = playback.snapshot().key;

      const startTrack = page.tracks[0];
      if (from && startTrack?.uuid !== from) {
        throw new Error(`Genre selection ${origin.uuid} did not start at song ${from}`);
      }
      if (!startTrack) {
        console.warn("No playable songs found in genre selection");
        return;
      }
      if (page.total === null) throw new Error("Genre selection response has no total");

      setTrackList(new TrackList(page.tracks, origin, page.total, page.nextPage));
      setAutoAdvanceScrollRequest(null);
      setSelectedTrack(startTrack);
      showTrackListSidebar();
      loadTrackForPlayer(startTrack.uuid);
    },
    [clearDelayedTrackLoad, fetchGenreSelectionTracksPage, showTrackListSidebar, loadTrackForPlayer],
  );

  const playNewTrackListFromGenreSelection = useCallback(
    async (selection: GenreSelection, scope: GenreScope, options: PlayGenreSelectionOptions) => {
      assertReferenceScope(scope);
      return playGenreSelection(new TrackListOriginFromGenreSelection(selection, scope, "playable", options.label, options.ordering, options.startSongUuid));
    },
    [playGenreSelection],
  );

  const playNewTrackListFromArtist = useCallback(
    async (artist: ArtistTrackListOriginInput, scope: GenreScope, options: PlayArtistOptions) => {
      if (scope !== "reference") throw new Error("Artist track lists only support the reference scope");
      if (options.selection && !options.genreUuid) throw new Error("A genre selection requires a genre");
      return playCatalogue(new TrackListOriginFromArtist(artist, scope, options.ordering, options.startSongUuid, options.genreUuid, options.selection));
    },
    [playCatalogue],
  );

  const playNewTrackListFromGenreCatalogue = useCallback(
    async (genre: { uuid: GenreUuid; name: string }, scope: GenreScope, options?: { startSongUuid?: string; selection?: GenreMusicSelection }) => {
      assertReferenceScope(scope);
      return playCatalogue(new TrackListOriginFromGenreCatalogue(genre, scope, options?.startSongUuid, options?.selection));
    },
    [playCatalogue],
  );

  const contextKeyRef = useRef(playback.key);
  useEffect(() => {
    if (contextKeyRef.current === playback.key) return;
    contextKeyRef.current = playback.key;
    if (loadedContextRef.current === playback.key) return;
    if (startingPlaybackRef.current) {
      pendingAdvanceRef.current = null;
      clearDelayedTrackLoad();
      setTrackList(null);
      setSelectedTrack(null);
      return;
    }
    const origin = trackList?.origin;
    const selected = selectedTrack;
    latestPlayRequestRef.current++;
    pendingAdvanceRef.current = null;
    clearDelayedTrackLoad();
    setTrackList(null);
    setSelectedTrack(null);
    // A missing start song replays from the list head; any other failure has no caller left to report it.
    const restore = async (replay: (startSongUuid?: string) => Promise<void>) => {
      try {
        await replay(selected?.uuid).catch((error: unknown) => {
          if (!isNotFoundError(error)) throw error;
          return replay();
        });
      } catch (error) {
        reportBackendFailure(error, "query");
      }
    };
    if (origin instanceof TrackListOriginFromCriteriaPlaylist) {
      void restore((startSongUuid) =>
        playNewTrackListFromGenrePlaylist(origin.criteriaPlaylist, origin.scope, { startSongUuid, selection: origin.selection, artistUuid: origin.artistUuid }),
      );
    } else if (origin instanceof TrackListOriginFromArtist) {
      const options = { ordering: origin.ordering, genreUuid: origin.genreUuid, selection: origin.selection };
      void restore((startSongUuid) => playNewTrackListFromArtist(origin.artist, origin.scope, { ...options, startSongUuid }));
    } else if (origin instanceof TrackListOriginFromGenreSelection) {
      void restore((from) => playGenreSelection(new TrackListOriginFromGenreSelection(origin.selection, origin.scope, origin.mode, origin.label, origin.ordering, from)));
    } else if (origin instanceof TrackListOriginFromGenreCatalogue) {
      const options = { selection: origin.selection };
      void restore((startSongUuid) => playNewTrackListFromGenreCatalogue(origin.genre, origin.scope, { ...options, startSongUuid }));
    } else if (origin instanceof TrackListOriginFromTrack && selected) {
      // The player revalidates its media independently; keep its single-track list in sync without another play request.
      const request = latestPlayRequestRef.current;
      void (async () => {
        const track = isSong(selected) && origin.scope === "reference"
          ? parseWithLog(schema, await fetchBound(libraryEndpoints.reference.songs.detail(selected.uuid), true, false), "refreshSelectedTrack")
          : selected;
        if (request !== latestPlayRequestRef.current) return;
        setTrackList(new TrackListFromTrack([track], new TrackListOriginFromTrack(track, origin.scope)));
        setSelectedTrack(track);
      })().catch((error: unknown) => {
        reportBackendFailure(error, "query");
      });
    }
  }, [playback.key, trackList, selectedTrack, clearDelayedTrackLoad, playNewTrackListFromGenrePlaylist, playNewTrackListFromArtist, playNewTrackListFromGenreCatalogue, playGenreSelection, schema, fetchBound]);

  const updateTrack = useCallback((track: T) => {
    setTrackList((prev) => {
      if (!prev || !prev.tracks.some((listed) => listed.uuid === track.uuid)) return prev;
      const tracks = prev.tracks.map((listed) => (listed.uuid === track.uuid ? track : listed));
      return new TrackList(tracks, prev.origin, prev.total, prev.nextPage);
    });
    setSelectedTrack((prev) => (prev?.uuid === track.uuid ? track : prev));
  }, []);

  // loadMore reads the fetchers through a ref so its identity survives playback refreshes: a changed loadMore
  // re-runs every automatic caller (auto-load, pending advance, sidebar sentinel) after each failed refresh.
  const pageFetchersRef = useRef({ fetchTracksPage, fetchCatalogueTracksPage, fetchGenreSelectionTracksPage });
  useEffect(() => {
    pageFetchersRef.current = { fetchTracksPage, fetchCatalogueTracksPage, fetchGenreSelectionTracksPage };
  }, [fetchTracksPage, fetchCatalogueTracksPage, fetchGenreSelectionTracksPage]);

  const loadMore = useCallback(async () => {
    if (!trackList || trackList.nextPage === null) return;
    const origin = trackList.origin;
    if (!(origin instanceof TrackListOriginFromCriteriaPlaylist || origin instanceof TrackListOriginFromArtist || origin instanceof TrackListOriginFromGenreCatalogue || origin instanceof TrackListOriginFromGenreSelection)) return;
    if (loadingOriginRef.current === origin) return;

    const requestedPage = trackList.nextPage;
    loadingOriginRef.current = origin;
    const fetchRequestedPage = (fetchers: typeof pageFetchersRef.current) =>
      origin instanceof TrackListOriginFromGenreSelection
        ? fetchers.fetchGenreSelectionTracksPage(origin.selection, origin.mode, { ordering: origin.ordering, cursor: requireCursor(requestedPage) })
        : origin instanceof TrackListOriginFromArtist || origin instanceof TrackListOriginFromGenreCatalogue
          ? fetchers.fetchCatalogueTracksPage(origin, requirePageNumber(requestedPage))
          : fetchers.fetchTracksPage(origin.criteriaPlaylist.uuid, origin.scope, requirePageNumber(requestedPage), origin.from, origin.selection, origin.artistUuid);
    // The observer puts the page in the query cache, so a terminal failure reaches the shared fallback notifier.
    const observer = new QueryObserver<GenreSelectionTracksPage<T> | GenrePlaylistTracksPage<T>>(queryClient, {
      queryKey: ["genre-tracks-page", originKeyOf(origin), requestedPage],
      queryFn: async () => {
        let staleRetried = false;
        let transientFailures = 0;
        for (;;) {
          try {
            return await fetchRequestedPage(pageFetchersRef.current);
          } catch (error) {
            if (loadObserverRef.current !== observer || !(error instanceof Error)) throw error;
            if (isStalePlaybackRetryable(error)) {
              if (staleRetried) throw error;
              staleRetried = true;
            } else {
              if (!readRetry(transientFailures, error)) throw error;
              await new Promise((resolve) => setTimeout(resolve, PAGE_RETRY_BASE_DELAY_MS * 2 ** transientFailures));
              transientFailures++;
            }
            // The list was replaced while waiting: its observer is destroyed, so stop without another request.
            if (loadObserverRef.current !== observer) throw error;
          }
        }
      },
      enabled: false,
      // TanStack's retryer pauses in a hidden tab and would hold the in-flight guard, so retries run in queryFn.
      retry: false,
      gcTime: 0,
      networkMode: "always",
    });
    loadObserverRef.current = observer;
    try {
      // A subscribed observer is what lets the query cache report a failure; destroy() releases it.
      observer.subscribe(() => undefined);
      const { data: page } = await observer.refetch({ throwOnError: true, cancelRefetch: false });
      if (page === undefined) return;
      setTrackList((prev) => {
        // A stale loadMore closure can refetch a page that was already appended.
        if (prev?.origin !== origin || prev.nextPage !== requestedPage) return prev;
        // ponytail: page-number paging skips a track when an earlier one is removed server-side
        // between fetches; switch to cursor paging if that matters. Insertions only duplicate, filtered here.
        const loaded = new Set(prev.tracks.map((track) => track.uuid));
        const tracks = [...prev.tracks, ...page.tracks.filter((track) => !loaded.has(track.uuid))];
        const total = page.total ?? prev.total;
        return origin instanceof TrackListOriginFromArtist
          ? new TrackListFromArtist(tracks, origin, total, requireNumberedNextPage(page.nextPage))
          : origin instanceof TrackListOriginFromGenreCatalogue || origin instanceof TrackListOriginFromGenreSelection
            ? new TrackList(tracks, origin, total, page.nextPage)
            : new TrackListFromCriteriaPlaylist(tracks, origin, total, requireNumberedNextPage(page.nextPage));
      });
    } catch (error) {
      // Also covers a pending advance that joined this load: its own loadMore returned early without failing.
      if (pendingAdvanceRef.current?.origin === origin) pendingAdvanceRef.current = null;
      throw error;
    } finally {
      observer.destroy();
      if (loadObserverRef.current === observer) loadObserverRef.current = null;
      if (loadingOriginRef.current === origin) loadingOriginRef.current = null;
    }
  }, [trackList, queryClient]);

  const selectedTrackIndex = trackList?.tracks.findIndex((track) => track.uuid === selectedTrack?.uuid) ?? -1;
  const nextTrack =
    trackList && selectedTrackIndex >= 0
      ? trackList.tracks
          .slice(selectedTrackIndex + 1)
          .find((track) => isTrackPlayable(track, runtimeUnplayableTrackIds, hasPlaybackFailure)) ?? null
      : null;
  const previousTrack =
    trackList && selectedTrackIndex > 0
      ? trackList.tracks
          .slice(0, selectedTrackIndex)
          .reverse()
          .find((track) => isTrackPlayable(track, runtimeUnplayableTrackIds, hasPlaybackFailure)) ?? null
      : null;
  const hasNextTrack = nextTrack !== null || (selectedTrackIndex >= 0 && trackList?.nextPage != null);
  const hasPreviousTrack = previousTrack !== null;

  const playNextTrack = useCallback(() => {
    if (!trackList || !selectedTrack || selectedTrackIndex < 0) return;
    if (!nextTrack && trackList.nextPage === null) return;
    dropLoadingList();
    clearDelayedTrackLoad();
    if (nextTrack) {
      pendingAdvanceRef.current = null;
      requestAutoAdvanceScroll(nextTrack.uuid);
      setSelectedTrack(nextTrack);
      loadTrackForPlayer(nextTrack.uuid);
      return;
    }

    const origin = trackList.origin;
    pendingAdvanceRef.current = { trackId: selectedTrack.uuid, origin, delayLoad: false };
    loadMore().catch((error) => {
      if (pendingAdvanceRef.current?.origin === origin) pendingAdvanceRef.current = null;
      console.error("Failed to load more tracks:", error);
    });
  }, [dropLoadingList, clearDelayedTrackLoad, trackList, loadMore, loadTrackForPlayer, nextTrack, selectedTrack, selectedTrackIndex]);

  const playPreviousTrack = useCallback(() => {
    if (!previousTrack) return;
    dropLoadingList();
    clearDelayedTrackLoad();
    pendingAdvanceRef.current = null;
    requestAutoAdvanceScroll(previousTrack.uuid);
    setSelectedTrack(previousTrack);
    loadTrackForPlayer(previousTrack.uuid);
  }, [dropLoadingList, clearDelayedTrackLoad, loadTrackForPlayer, previousTrack, requestAutoAdvanceScroll]);

  useEffect(() => {
    const pending = pendingAdvanceRef.current;
    if (!pending) return;
    if (
      !trackList ||
      trackList.origin !== pending.origin ||
      selectedTrack?.uuid !== pending.trackId
    ) {
      pendingAdvanceRef.current = null;
      return;
    }

    const currentIndex = trackList.tracks.findIndex((track) => track.uuid === pending.trackId);
    if (currentIndex === -1) {
      pendingAdvanceRef.current = null;
      return;
    }
    const nextTrack = trackList.tracks
      .slice(currentIndex + 1)
      .find((track) => isTrackPlayable(track, runtimeUnplayableTrackIds, hasPlaybackFailure));
    if (nextTrack) {
      pendingAdvanceRef.current = null;
      requestAutoAdvanceScroll(nextTrack.uuid);
      setSelectedTrack(nextTrack);
      if (pending.delayLoad) loadTrackAfterSkipDelay(nextTrack.uuid);
      else loadTrackForPlayer(nextTrack.uuid);
    } else if (trackList.nextPage === null) {
      pendingAdvanceRef.current = null;
    } else {
      loadMore().catch((error) => console.error("Failed to load more tracks:", error));
    }
  }, [
    trackList,
    loadMore,
    loadTrackAfterSkipDelay,
    loadTrackForPlayer,
    requestAutoAdvanceScroll,
    runtimeUnplayableTrackIds,
    hasPlaybackFailure,
    selectedTrack,
  ]);

  useEffect(() => clearDelayedTrackLoad, [clearDelayedTrackLoad]);

  // A failed auto-load is not replayed when only the callbacks change (a failed playback refresh re-renders them);
  // a track change retries it.
  const failedAutoLoadRef = useRef<{ origin: unknown; page: number | string; trackUuid: string } | null>(null);
  useEffect(() => {
    if (!trackList || trackList.nextPage === null || !selectedTrack) return;
    const index = trackList.tracks.findIndex((track) => track.uuid === selectedTrack.uuid);
    if (index === -1 || trackList.tracks.length - index > AUTO_LOAD_REMAINING_TRACKS) return;
    const { origin, nextPage } = trackList;
    const trackUuid = selectedTrack.uuid;
    const failed = failedAutoLoadRef.current;
    if (failed?.origin === origin && failed.page === nextPage && failed.trackUuid === trackUuid) return;
    loadMore().catch((error) => {
      failedAutoLoadRef.current = { origin, page: nextPage, trackUuid };
      console.error("Failed to load more tracks:", error);
    });
  }, [trackList, selectedTrack, loadMore]);

  const value = useMemo(
    () => ({
      trackList: trackList,
      selectedTrack,
      autoAdvanceScrollRequest,
      runtimeUnplayableTrackIds,
      hasNextTrack,
      hasPreviousTrack,
      playNextTrack,
      playPreviousTrack,
      playTrack,
      closePlayer,
      playNewTrackListFromTrackUuid,
      playNewTrackListFromGenrePlaylist,
      playNewTrackListFromArtist,
      playNewTrackListFromGenreCatalogue,
      playNewTrackListFromGenreSelection,
      fetchGenreSelectionTracksPage,
      fetchGenrePlaylistTracksPage: fetchTracksPage,
      loadMore,
      updateTrack,
    }),
    [
      trackList,
      selectedTrack,
      autoAdvanceScrollRequest,
      runtimeUnplayableTrackIds,
      hasNextTrack,
      hasPreviousTrack,
      playNextTrack,
      playPreviousTrack,
      playTrack,
      closePlayer,
      playNewTrackListFromTrackUuid,
      playNewTrackListFromGenrePlaylist,
      playNewTrackListFromArtist,
      playNewTrackListFromGenreCatalogue,
      playNewTrackListFromGenreSelection,
      fetchGenreSelectionTracksPage,
      fetchTracksPage,
      loadMore,
      updateTrack,
    ],
  );

  return (
    <TrackListContext.Provider value={value as unknown as TrackListContextType<TrackBase>}>
      {children}
    </TrackListContext.Provider>
  );
}

export function useTrackList<T extends TrackBase = TrackBase>() {
  const context = useContext(TrackListContext);
  if (!context) {
    throw new Error("useTrackList must be used within a TrackListProvider");
  }
  return context as unknown as TrackListContextType<T>;
}
