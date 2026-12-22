import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClientProvider, focusManager, type QueryClient } from "@tanstack/react-query";
import { z } from "zod";
import type { ReactNode } from "react";
import type { GenreUuid } from "./schemas/ids";
import { createQueryClient } from "../transport/query-client";
import { readRetry } from "../transport/lib/resource-result";
import { NetworkError } from "../transport/app-errors/app-error";

const {
  fetchMock,
  useSessionMock,
  useQueryWithParseMock,
  loadTrackForPlayerMock,
  setOnTrackEndMock,
  showTrackListSidebarMock,
  stopMock,
  playbackFetch,
} =
  vi.hoisted(() => ({
    fetchMock: vi.fn(),
    playbackFetch: { unstable: false, fail: false, attempts: 0, rerender: null as null | (() => void) },
    useSessionMock: vi.fn(),
    useQueryWithParseMock: vi.fn(),
    loadTrackForPlayerMock: vi.fn(),
    setOnTrackEndMock: vi.fn(),
    showTrackListSidebarMock: vi.fn(),
    stopMock: vi.fn(),
  }));

vi.mock("../transport/useFetchWrapper", () => ({
  useFetchWrapper: () => ({ fetch: fetchMock }),
}));
vi.mock("../transport/usePlaybackFetch", () => ({
  usePlaybackFetch: () => {
    if (!playbackFetch.unstable) return { fetchBound: fetchMock, fetchLatest: fetchMock };
    // A fresh fetchBound per render, as the real hook gives after a playback state change.
    const fetchBound = (...args: unknown[]) => {
      playbackFetch.attempts += 1;
      if (!playbackFetch.fail || playbackFetch.attempts > 20) return fetchMock(...args);
      // The playback state lands after the failed load has settled, as its setState does in the app.
      const failure = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Unable to check playback location")), 0));
      failure.catch(() => setTimeout(() => playbackFetch.rerender?.(), 0));
      return failure;
    };
    return { fetchBound, fetchLatest: fetchBound };
  },
}));

vi.mock("../auth/SessionContext", () => ({
  useSession: () => useSessionMock(),
}));

vi.mock("../transport/lib/use-query-with-parse", () => ({
  useQueryWithParse: (options: unknown) => useQueryWithParseMock(options),
}));

vi.mock("../player/PlayerContext", () => ({
  usePlayer: () => ({ loadTrackForPlayer: loadTrackForPlayerMock, setOnTrackEnd: setOnTrackEndMock, hasPlaybackFailure: () => false, playerTrackObject: null, stop: stopMock }),
}));

vi.mock("./TrackListSidebarVisibilityContext", () => ({
  useTrackListSidebarVisibility: () => ({ showTrackListSidebar: showTrackListSidebarMock }),
}));

import { TrackListProvider, useTrackList } from "./TrackListContext";
import type { TrackBase } from "./schemas/track/base";
import { TrackListOriginType } from "./models/TrackListOriginType";
import { makeGenrePlaylistUuid, makeGenreUuid } from "./testing";

const playback = vi.hoisted(() => ({ key: null as string | null, ready: true, snapshot: () => ({ key: playback.key, country: null }) }));
vi.mock("../transport/PlaybackContext", () => ({ usePlaybackContext: () => playback }));
import { BackendError } from "../transport/app-errors/app-error";
import { ErrorCode } from "../transport/app-errors/app-error-codes";
import { PlaybackCountryMismatch } from "../transport/playback-stale";
import { recordBackendFailureContext } from "../transport/backend-failure";
import { setBackendFailureReporter } from "../transport/backend-failure-reporter";

const getBackendBaseUrl = () => "https://backend.example.com";
const schema = z.custom<TrackBase>();

function makeTrack(uuid: string, title: string, overrides: Partial<TrackBase> = {}): TrackBase {
  return {
    uuid,
    title,
    artists: null,
    album: null,
    trackNumber: null,
    genre: { uuid: "g1", name: "Jazz" } as unknown as TrackBase["genre"],
    rating: null,
    language: null,
    playCount: 0,
    createdOn: "2024-01-01T00:00:00.000Z",
    updatedOn: null,
    ...overrides,
  } as TrackBase;
}

type RenderedTrackList = { current: ReturnType<typeof useTrackList> };

function makePage(tracks: TrackBase[], { page = 1, next = false, total = tracks.length } = {}) {
  return {
    overallTotal: total,
    next: next ? `https://backend.example.com/genre-playlists/p1/tracks/?page=${page + 1}` : null,
    previous: null,
    results: tracks.map((track, index) => ({ position: index + 1, track })),
    page,
    pageSize: 100,
    totalPages: 1,
  };
}

function makeArtistPage(tracks: TrackBase[], { page = 1, next = false, total = tracks.length } = {}) {
  return {
    overallTotal: total,
    next: next ? `https://backend.example.com/library/songs/?page=${page + 1}` : null,
    previous: null,
    results: tracks,
    page,
    pageSize: 100,
    totalPages: 1,
  };
}

function makeTracks(count: number, prefix = "t") {
  return Array.from({ length: count }, (_, index) => makeTrack(`${prefix}${index}`, `Track ${index}`));
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const genrePlaylist = { uuid: makeGenrePlaylistUuid("p1"), name: "My Playlist" };

async function playGenre(result: RenderedTrackList, page: ReturnType<typeof makePage>, scope: "reference" = "reference") {
  fetchMock.mockResolvedValueOnce(page);
  await act(async () => {
    await result.current.playNewTrackListFromGenrePlaylist(genrePlaylist, scope);
  });
}

/** Starts a list whose first page is held back; the returned function delivers it. */
function startSlowList(result: RenderedTrackList) {
  const slow = deferred<unknown>();
  fetchMock.mockReturnValueOnce(slow.promise);
  let pending!: Promise<void>;
  act(() => {
    pending = result.current.playNewTrackListFromGenrePlaylist(
      { uuid: makeGenrePlaylistUuid("slow"), name: "Slow" },
      "reference",
    );
  });
  return async () => {
    await act(async () => {
      slow.resolve(makePage(makeTracks(1, "slow")));
      await pending;
    });
  };
}

let queryClient: QueryClient;
const onFallbackError = vi.fn();

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <TrackListProvider getBackendBaseUrl={getBackendBaseUrl} schema={schema}>
        {children}
      </TrackListProvider>
    </QueryClientProvider>
  );
}

describe("TrackListContext", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Unconsumed `mockXxxOnce` values would leak into the next test; clearAllMocks keeps them.
    fetchMock.mockReset();
    playback.key = null;
    useSessionMock.mockReturnValue({ session: { accessToken: "token" }, sessionRestored: true });
    useQueryWithParseMock.mockReturnValue({ data: undefined });
    queryClient = createQueryClient({ onFallbackError });
    queryClient.setDefaultOptions({ queries: { retry: false } });
  });

  describe("useTrackList", () => {
    it("throws when used outside a TrackListProvider", () => {
      expect(() => renderHook(() => useTrackList())).toThrow(
        "useTrackList must be used within a TrackListProvider",
      );
    });

    it("starts with no track list and no selected track", () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });

      expect(result.current.trackList).toBeNull();
      expect(result.current.selectedTrack).toBeNull();
    });
  });

  describe("playNewTrackListFromTrackUuid", () => {
    it("sets the track list and selected track, shows the sidebar, and loads the track", () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      const track = makeTrack("t1", "Song One");

      act(() => {
        result.current.playNewTrackListFromTrackUuid(track, "reference");
      });

      expect(result.current.selectedTrack).toEqual(track);
      expect(result.current.trackList?.tracks).toEqual([track]);
      expect(showTrackListSidebarMock).toHaveBeenCalled();
      expect(loadTrackForPlayerMock).toHaveBeenCalledWith("t1");
    });

    it("rejects an invalid scope before replacing the list or loading the track", () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      const current = result.current.trackList;
      loadTrackForPlayerMock.mockClear();

      expect(() => act(() => {
        result.current.playNewTrackListFromTrackUuid(makeTrack("t2", "Song Two"), "invalid" as never);
      })).toThrow(/reference scope/);
      expect(result.current.trackList).toBe(current);
      expect(loadTrackForPlayerMock).not.toHaveBeenCalled();
    });
  });

  it("rejects with the typed AppError when the first-page request fails", async () => {
    const { result } = renderHook(() => useTrackList(), { wrapper });
    const failure = new BackendError(ErrorCode.BACKEND_UNAUTHORIZED);
    fetchMock.mockRejectedValueOnce(failure);
    await act(async () => {
      await expect(result.current.playNewTrackListFromGenrePlaylist(genrePlaylist, "reference")).rejects.toBe(failure);
    });
  });

  it("rejects when the first-page response is empty instead of playing nothing", async () => {
    const { result } = renderHook(() => useTrackList(), { wrapper });
    fetchMock.mockResolvedValueOnce(null);
    await act(async () => {
      await expect(result.current.playNewTrackListFromGenrePlaylist(genrePlaylist, "reference")).rejects.toThrow();
    });
  });

  it("keeps the first play request when its preflight changes country", async () => {
    playback.key = "FR:1";
    const { result, rerender } = renderHook(() => useTrackList(), { wrapper });
    await playGenre(result, makePage([makeTrack("old", "Old")]));
    let resolve!: (page: ReturnType<typeof makePage>) => void;
    fetchMock.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    let request!: Promise<void>;
    act(() => { request = result.current.playNewTrackListFromGenrePlaylist(genrePlaylist, "reference"); });
    playback.key = "AL:2";
    rerender();
    expect(result.current.trackList).toBeNull();
    await act(async () => {
      resolve(makePage([makeTrack("new", "New")]));
      await request;
    });
    expect(result.current.selectedTrack?.uuid).toBe("new");
    expect(loadTrackForPlayerMock).toHaveBeenLastCalledWith("new");
  });

  it("preserves the selected song when country changes and drops old pages", async () => {
    playback.key = "FR:1";
    const { result, rerender } = renderHook(() => useTrackList(), { wrapper });
    await playGenre(result, makePage(makeTracks(3)));
    act(() => result.current.playNextTrack());
    fetchMock.mockResolvedValueOnce(makePage([makeTrack("t1", "Refreshed"), makeTrack("t2", "Next")]));
    playback.key = "AL:2";
    rerender();
    await waitFor(() => expect(result.current.selectedTrack?.title).toBe("Refreshed"));
    expect(result.current.trackList?.tracks.map((track) => track.uuid)).toEqual(["t1", "t2"]);
    expect(fetchMock).toHaveBeenLastCalledWith(expect.any(String), true, false, {}, {
      page: 1, pageSize: 100, from: "t1",
    }, false);
  });

  it("restarts at the list head when the selected anchor becomes blocked", async () => {
    playback.key = "FR:1";
    const { result, rerender } = renderHook(() => useTrackList(), { wrapper });
    await playGenre(result, makePage(makeTracks(3)));
    fetchMock.mockRejectedValueOnce(new BackendError(ErrorCode.BACKEND_NOT_FOUND))
      .mockResolvedValueOnce(makePage([makeTrack("t2", "Available")]));
    playback.key = "AL:2";
    rerender();
    await waitFor(() => expect(result.current.selectedTrack?.uuid).toBe("t2"));
    expect(fetchMock).toHaveBeenLastCalledWith(expect.any(String), true, false, {}, { page: 1, pageSize: 100 }, false);
  });

  it("keeps a single audio track listed across country changes", async () => {
    playback.key = "FR:1";
    const { result, rerender } = renderHook(() => useTrackList(), { wrapper });
    act(() => result.current.playNewTrackListFromTrackUuid(makeTrack("audio", "Audio"), "reference"));
    playback.key = "AL:2";
    rerender();
    await waitFor(() => expect(result.current.selectedTrack?.uuid).toBe("audio"));
    expect(loadTrackForPlayerMock).toHaveBeenCalledTimes(1);
  });

  describe("reporting a failed restore after a country change", () => {
    const report = vi.fn();

    beforeEach(() => {
      setBackendFailureReporter(report);
      playback.key = "FR:1";
    });
    afterEach(() => setBackendFailureReporter(undefined));

    const unavailable = () => {
      const error = new BackendError(ErrorCode.BACKEND_UNAVAILABLE);
      recordBackendFailureContext(error, { status: 503, route: "library/songs/" });
      return error;
    };

    const origins: [string, (result: RenderedTrackList) => Promise<unknown>][] = [
      ["genre playlist", (result) => playGenre(result, makePage(makeTracks(1)))],
      ["artist", async (result) => {
        fetchMock.mockResolvedValueOnce(makeArtistPage(makeTracks(1)));
        await act(() => result.current.playNewTrackListFromArtist({ uuid: "a1", name: "Artist" }, "reference", { ordering: "title" }));
      }],
      ["genre selection", async (result) => {
        fetchMock.mockResolvedValueOnce({ ...makeArtistPage(makeTracks(1)), next: null });
        await act(() => result.current.playNewTrackListFromGenreSelection({ genre: makeGenreUuid("g1") }, "reference", { label: "Jazz" }));
      }],
      ["genre catalogue", async (result) => {
        fetchMock.mockResolvedValueOnce(makeArtistPage(makeTracks(1)));
        await act(() => result.current.playNewTrackListFromGenreCatalogue({ uuid: makeGenreUuid("g1"), name: "Jazz" }, "reference"));
      }],
    ];

    async function changeCountryAfter(start: (result: RenderedTrackList) => Promise<unknown>, ...responses: unknown[]) {
      const { result, rerender } = renderHook(() => useTrackList(), { wrapper });
      await start(result);
      fetchMock.mockClear();
      for (const response of responses) {
        if (response instanceof Error) fetchMock.mockRejectedValueOnce(response);
        else fetchMock.mockResolvedValueOnce(response);
      }
      await act(async () => {
        playback.key = "AL:2";
        rerender();
      });
      return result;
    }

    it.each(origins)("reports a failed %s restore once", async (_origin, start) => {
      const failure = unavailable();
      await changeCountryAfter(start, failure);
      await waitFor(() => expect(report).toHaveBeenCalledTimes(1));
      expect(report).toHaveBeenCalledWith(expect.objectContaining({ kind: "server", status: 503 }));
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it.each(origins)("reports only the failure of the %s head replay after a missing anchor", async (_origin, start) => {
      const failure = unavailable();
      await changeCountryAfter(start, new BackendError(ErrorCode.BACKEND_NOT_FOUND), failure);
      await waitFor(() => expect(report).toHaveBeenCalledTimes(1));
      expect(report).toHaveBeenCalledWith(expect.objectContaining({ kind: "server", status: 503 }));
    });

    it.each(origins)("reports nothing when the %s head replay succeeds", async (_origin, start) => {
      const result = await changeCountryAfter(start, new BackendError(ErrorCode.BACKEND_NOT_FOUND), {
        ...makePage(makeTracks(1)),
        ...(_origin === "genre playlist" ? {} : { results: makeTracks(1) }),
        next: null,
      });
      await waitFor(() => expect(result.current.selectedTrack?.uuid).toBe("t0"));
      expect(report).not.toHaveBeenCalled();
    });

    const song = () => makeTrack("audio", "Audio", { youtubeVideo: { id: "v1" }, youtubeUnplayableReason: null } as unknown as Partial<TrackBase>);
    const playSong = async (result: RenderedTrackList) => {
      act(() => result.current.playNewTrackListFromTrackUuid(song(), "reference"));
    };

    it("reports a failed single-track refresh once", async () => {
      await changeCountryAfter(playSong, unavailable());
      await waitFor(() => expect(report).toHaveBeenCalledTimes(1));
    });

    it("reports a single-track refresh that another play supersedes", async () => {
      const refresh = deferred<never>();
      fetchMock.mockReturnValue(refresh.promise);
      const result = await changeCountryAfter(playSong);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      act(() => result.current.playNewTrackListFromTrackUuid(makeTrack("other", "Other"), "reference"));
      await act(async () => refresh.reject(unavailable()));
      expect(report).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["genre playlist", (actions: ReturnType<typeof useTrackList>) => actions.playNewTrackListFromGenrePlaylist(genrePlaylist, "reference")],
      ["artist", (actions: ReturnType<typeof useTrackList>) => actions.playNewTrackListFromArtist({ uuid: "a1", name: "Artist" }, "reference", { ordering: "title" })],
      ["genre selection", (actions: ReturnType<typeof useTrackList>) => actions.playNewTrackListFromGenreSelection({ genre: makeGenreUuid("g1") }, "reference", { label: "Jazz" })],
    ])("reports a %s play that fails after another play superseded it", async (_name, play) => {
      const page = deferred<never>();
      fetchMock.mockReturnValueOnce(page.promise);
      const { result } = renderHook(() => useTrackList(), { wrapper });
      let request!: Promise<unknown>;
      act(() => { request = play(result.current); });
      act(() => result.current.playNewTrackListFromTrackUuid(makeTrack("other", "Other"), "reference"));
      await act(async () => {
        page.reject(unavailable());
        await request;
      });
      expect(report).toHaveBeenCalledTimes(1);
    });
  });

  describe("track navigation", () => {
    it("moves between tracks and keeps transient failures retryable", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      const tracks = makeTracks(3);
      await playGenre(result, makePage(tracks));

      expect(result.current.hasPreviousTrack).toBe(false);
      expect(result.current.hasNextTrack).toBe(true);
      loadTrackForPlayerMock.mockClear();

      act(() => result.current.playNextTrack());
      expect(result.current.selectedTrack?.uuid).toBe("t1");
      expect(result.current.hasPreviousTrack).toBe(true);
      expect(loadTrackForPlayerMock).toHaveBeenCalledWith("t1");
      expect(result.current.autoAdvanceScrollRequest).toMatchObject({ trackUuid: "t1" });

      const trackEndHandler = setOnTrackEndMock.mock.lastCall?.[0] as
        | ((event: { trackId: string; error: { code: number; message: string } }) => void)
        | undefined;
      expect(trackEndHandler).toBeTypeOf("function");
      act(() => trackEndHandler?.({ trackId: "t1", error: { code: 2, message: "playback error" } }));

      loadTrackForPlayerMock.mockClear();
      act(() => result.current.playPreviousTrack());
      expect(result.current.selectedTrack?.uuid).toBe("t0");
      expect(result.current.hasPreviousTrack).toBe(false);
      expect(loadTrackForPlayerMock).toHaveBeenCalledWith("t0");

      loadTrackForPlayerMock.mockClear();
      act(() => result.current.playNextTrack());
      expect(result.current.selectedTrack?.uuid).toBe("t1");
      expect(result.current.hasNextTrack).toBe(true);
      expect(loadTrackForPlayerMock).toHaveBeenCalledWith("t1");
    });

    it.each([
      { button: "Next", play: "playNextTrack", expected: "t2" },
      { button: "Previous", play: "playPreviousTrack", expected: "t0" },
    ] as const)("drops a list that is still loading on $button", async ({ play, expected }) => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      await playGenre(result, makePage(makeTracks(3)));
      act(() => result.current.playTrack("t1"));
      const deliverSlowList = startSlowList(result);

      act(() => result.current[play]());
      await deliverSlowList();

      expect(result.current.trackList?.origin.uuid).toBe(makeGenrePlaylistUuid("p1"));
      expect(result.current.selectedTrack?.uuid).toBe(expected);
      expect(loadTrackForPlayerMock).toHaveBeenLastCalledWith(expected);
    });

    it("drops a list that is still loading on Next while it waits for the next page", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      const page = deferred<ReturnType<typeof makePage>>();
      fetchMock.mockResolvedValueOnce(makePage(makeTracks(1), { next: true, total: 2 })).mockReturnValueOnce(page.promise);
      await act(async () => { await result.current.playNewTrackListFromGenrePlaylist(genrePlaylist, "reference"); });
      const deliverSlowList = startSlowList(result);

      act(() => result.current.playNextTrack());
      await deliverSlowList();

      expect(result.current.trackList?.origin.uuid).toBe(makeGenrePlaylistUuid("p1"));
      expect(result.current.selectedTrack?.uuid).toBe("t0");

      await act(async () => { page.resolve(makePage([makeTrack("t1", "Next")], { page: 2, total: 2 })); await page.promise; });
      expect(result.current.selectedTrack?.uuid).toBe("t1");
      expect(loadTrackForPlayerMock).toHaveBeenLastCalledWith("t1");
    });

    it("restores the current list when the country changes after Next dropped a loading one", async () => {
      playback.key = "FR:1";
      const { result, rerender } = renderHook(() => useTrackList(), { wrapper });
      await playGenre(result, makePage(makeTracks(3)));
      const deliverSlowList = startSlowList(result);
      act(() => result.current.playNextTrack());

      fetchMock.mockResolvedValueOnce(makePage([makeTrack("t1", "Refreshed")]));
      playback.key = "AL:2";
      rerender();
      await deliverSlowList();

      await waitFor(() => expect(result.current.selectedTrack?.title).toBe("Refreshed"));
      expect(result.current.trackList?.origin.uuid).toBe(makeGenrePlaylistUuid("p1"));
    });

    it("keeps a loading list when Next and Previous have nowhere to go", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      await playGenre(result, makePage(makeTracks(1)));
      const deliverSlowList = startSlowList(result);

      act(() => result.current.playNextTrack());
      act(() => result.current.playPreviousTrack());
      await deliverSlowList();

      expect(result.current.trackList?.origin.uuid).toBe(makeGenrePlaylistUuid("slow"));
      expect(result.current.selectedTrack?.uuid).toBe("slow0");
      expect(loadTrackForPlayerMock).toHaveBeenLastCalledWith("slow0");
    });

    it("keeps a loading list when the current track ends", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      await playGenre(result, makePage(makeTracks(2)));
      const deliverSlowList = startSlowList(result);
      const handler = setOnTrackEndMock.mock.lastCall?.[0] as (event: { trackId: string }) => void;

      act(() => handler({ trackId: "t0" }));
      expect(result.current.selectedTrack?.uuid).toBe("t1");
      await deliverSlowList();

      expect(result.current.trackList?.origin.uuid).toBe(makeGenrePlaylistUuid("slow"));
      expect(result.current.selectedTrack?.uuid).toBe("slow0");
      expect(loadTrackForPlayerMock).toHaveBeenLastCalledWith("slow0");
    });

    it("advances on completion and ignores stale or terminal events", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      await playGenre(result, makePage(makeTracks(2)));
      const handler = () => setOnTrackEndMock.mock.lastCall?.[0] as (event?: { trackId: string }) => void;
      act(() => handler()({ trackId: "stale" }));
      expect(result.current.selectedTrack?.uuid).toBe("t0");
      act(() => handler()());
      expect(result.current.selectedTrack?.uuid).toBe("t1");
      expect(loadTrackForPlayerMock).toHaveBeenCalledWith("t1");
      act(() => handler()({ trackId: "t1" }));
      expect(result.current.hasNextTrack).toBe(false);
    });

    it("advances into the next page after completion", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      const page = deferred<ReturnType<typeof makePage>>();
      fetchMock.mockResolvedValueOnce(makePage(makeTracks(1), { next: true, total: 2 })).mockReturnValueOnce(page.promise);
      await act(async () => { await result.current.playNewTrackListFromGenrePlaylist(genrePlaylist, "reference"); });
      const handler = setOnTrackEndMock.mock.lastCall?.[0] as (event: { trackId: string }) => void;
      act(() => handler({ trackId: "t0" }));
      await act(async () => { page.resolve(makePage([makeTrack("t1", "Next")], { page: 2, total: 2 })); await page.promise; });
      expect(result.current.selectedTrack?.uuid).toBe("t1");
      expect(loadTrackForPlayerMock).toHaveBeenCalledWith("t1");
    });

    it("keeps playing after a transient page failure at a natural track end", async () => {
      vi.useFakeTimers();
      try {
        const { result } = renderHook(() => useTrackList(), { wrapper });
        const page = deferred<unknown>();
        fetchMock.mockResolvedValueOnce(makePage(makeTracks(1), { next: true, total: 2 })).mockReturnValueOnce(page.promise);
        await act(async () => { await result.current.playNewTrackListFromGenrePlaylist(genrePlaylist, "reference"); });
        const handler = setOnTrackEndMock.mock.lastCall?.[0] as (event: { trackId: string }) => void;
        act(() => handler({ trackId: "t0" }));
        fetchMock.mockResolvedValueOnce(makePage([makeTrack("t1", "Next")], { page: 2, total: 2 }));
        await act(async () => {
          page.reject(new BackendError(ErrorCode.BACKEND_INTERNAL_ERROR));
          await vi.advanceTimersByTimeAsync(1000);
        });

        expect(result.current.selectedTrack?.uuid).toBe("t1");
        expect(loadTrackForPlayerMock).toHaveBeenCalledWith("t1");
        expect(onFallbackError).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it("requests the next row move to the top when an embedded video is skipped", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      await playGenre(result, makePage(makeTracks(2)));

      const trackEndHandler = setOnTrackEndMock.mock.lastCall?.[0] as
        | ((event: { trackId: string; error: { code: number; message: string } }) => void)
        | undefined;
      expect(trackEndHandler).toBeTypeOf("function");

      act(() => trackEndHandler?.({
        trackId: "t0",
        error: { code: 101, message: "Embedding disabled by the video owner" },
      }));

      expect(result.current.selectedTrack?.uuid).toBe("t1");
      expect(result.current.autoAdvanceScrollRequest?.trackUuid).toBe("t1");
    });

    it("waits for the skipped video row to reposition before loading the next track", async () => {
      vi.useFakeTimers();
      try {
        const { result } = renderHook(() => useTrackList(), { wrapper });
        await playGenre(result, makePage(makeTracks(3)));
        loadTrackForPlayerMock.mockClear();

        const trackEndHandler = setOnTrackEndMock.mock.lastCall?.[0] as
          | ((event: { trackId: string; error: { code: number; message: string } }) => void)
          | undefined;
        expect(trackEndHandler).toBeTypeOf("function");

        act(() => trackEndHandler?.({
          trackId: "t0",
          error: { code: 150, message: "Embedding disabled by the video owner" },
        }));

        expect(result.current.selectedTrack?.uuid).toBe("t1");
        expect(result.current.autoAdvanceScrollRequest?.trackUuid).toBe("t1");
        expect(loadTrackForPlayerMock).not.toHaveBeenCalled();

        await act(async () => vi.advanceTimersByTimeAsync(999));
        expect(loadTrackForPlayerMock).not.toHaveBeenCalled();

        await act(async () => vi.advanceTimersByTimeAsync(1));
        expect(loadTrackForPlayerMock).toHaveBeenCalledWith("t1");

        loadTrackForPlayerMock.mockClear();
        const nextTrackEndHandler = setOnTrackEndMock.mock.lastCall?.[0] as
          | ((event: { trackId: string; error: { code: number; message: string } }) => void)
          | undefined;
        expect(nextTrackEndHandler).toBeTypeOf("function");
        act(() => nextTrackEndHandler?.({
          trackId: "t1",
          error: { code: 101, message: "Embedding disabled by the video owner" },
        }));

        expect(result.current.selectedTrack?.uuid).toBe("t2");
        expect(result.current.autoAdvanceScrollRequest?.trackUuid).toBe("t2");
        expect(loadTrackForPlayerMock).not.toHaveBeenCalled();

        await act(async () => vi.advanceTimersByTimeAsync(999));
        expect(loadTrackForPlayerMock).not.toHaveBeenCalled();

        await act(async () => vi.advanceTimersByTimeAsync(1));
        expect(loadTrackForPlayerMock).toHaveBeenCalledWith("t2");
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe("closePlayer", () => {
    type TrackEndHandler = (event: { trackId: string; error?: { code: number; message: string } }) => void;
    const endHandler = () => setOnTrackEndMock.mock.lastCall?.[0] as TrackEndHandler;

    function close(result: RenderedTrackList) {
      loadTrackForPlayerMock.mockClear();
      act(() => result.current.closePlayer());
    }

    function expectNothingPlaying(result: RenderedTrackList) {
      expect(stopMock).toHaveBeenCalledOnce();
      expect(loadTrackForPlayerMock).not.toHaveBeenCalled();
      expect(result.current.trackList).toBeNull();
      expect(result.current.selectedTrack).toBeNull();
    }

    it("does not play a list that was still loading", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      await playGenre(result, makePage(makeTracks(3)));
      const deliverSlowList = startSlowList(result);
      close(result);
      await deliverSlowList();
      expectNothingPlaying(result);
    });

    it("does not advance when the pending next page arrives", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      const page = deferred<ReturnType<typeof makePage>>();
      fetchMock.mockResolvedValueOnce(makePage(makeTracks(1), { next: true, total: 2 })).mockReturnValueOnce(page.promise);
      await act(async () => { await result.current.playNewTrackListFromGenrePlaylist(genrePlaylist, "reference"); });
      act(() => endHandler()({ trackId: "t0" }));
      close(result);
      await act(async () => { page.resolve(makePage([makeTrack("t1", "Next")], { page: 2, total: 2 })); await page.promise; });
      expectNothingPlaying(result);
    });

    it("cancels the delayed skip of a blocked video", async () => {
      vi.useFakeTimers();
      try {
        const { result } = renderHook(() => useTrackList(), { wrapper });
        await playGenre(result, makePage(makeTracks(3)));
        act(() => endHandler()({ trackId: "t0", error: { code: 150, message: "Embedding disabled by the video owner" } }));
        close(result);
        await act(async () => vi.advanceTimersByTimeAsync(1000));
        expectNothingPlaying(result);
        expect(result.current.autoAdvanceScrollRequest).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it("does not replay the closed list when the country changes", async () => {
      playback.key = "FR:1";
      const { result, rerender } = renderHook(() => useTrackList(), { wrapper });
      await playGenre(result, makePage(makeTracks(3)));
      close(result);
      fetchMock.mockClear();
      fetchMock.mockResolvedValueOnce(makePage(makeTracks(3)));
      playback.key = "AL:2";
      await act(async () => rerender());
      expect(fetchMock).not.toHaveBeenCalled();
      expectNothingPlaying(result);
    });

    it("plays again after a close", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      await playGenre(result, makePage(makeTracks(2)));
      close(result);
      await playGenre(result, makePage(makeTracks(2)));
      expect(stopMock).toHaveBeenCalledOnce();
      expect(result.current.trackList?.tracks).toHaveLength(2);
      expect(loadTrackForPlayerMock).toHaveBeenCalledWith("t0");
    });
  });

  describe("playNewTrackListFromArtist", () => {
    const artist = { uuid: "a1", name: "Miles Davis" };

    it("fetches the first playable page, starts the artist origin, and loads lazily", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      const tracks = makeTracks(3);
      fetchMock.mockResolvedValueOnce(makeArtistPage(tracks, { next: true, total: 5 }));

      await act(async () => {
        await result.current.playNewTrackListFromArtist(artist, "reference", { ordering: "-albumYear" });
      });

      expect(fetchMock).toHaveBeenCalledWith(
        "library/songs/",
        true,
        false,
        {},
        { artist: "a1", playable: true, ordering: "-albumYear", page: 1, pageSize: 100 },
        false,
      );
      expect(result.current.trackList?.tracks).toEqual(tracks);
      expect(result.current.trackList?.total).toBe(5);
      expect(result.current.trackList?.nextPage).toBe(2);
      expect(result.current.trackList?.origin).toMatchObject({
        type: TrackListOriginType.ARTIST,
        label: "Miles Davis",
        uuid: "a1",
        scope: "reference",
        ordering: "-albumYear",
      });
      expect(result.current.selectedTrack).toEqual(tracks[0]);
      expect(showTrackListSidebarMock).toHaveBeenCalled();
      expect(loadTrackForPlayerMock).toHaveBeenCalledWith("t0");
    });

    it("starts at the requested song with ?from= and keeps it for later pages", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      fetchMock.mockResolvedValueOnce(makeArtistPage(makeTracks(2).slice(1), { next: true }));

      await act(async () => {
        await result.current.playNewTrackListFromArtist(artist, "reference", {
          ordering: "title",
          startSongUuid: "t1",
        });
      });
      fetchMock.mockResolvedValueOnce(makeArtistPage(makeTracks(1, "u"), { page: 2 }));
      await act(async () => {
        await result.current.loadMore();
      });

      expect(fetchMock.mock.calls[0][4]).toMatchObject({ from: "t1", page: 1 });
      expect(fetchMock.mock.calls[1][4]).toMatchObject({ from: "t1", page: 2, artist: "a1", ordering: "title" });
      expect(loadTrackForPlayerMock).toHaveBeenCalledWith("t1");
    });

    it("scopes the list to a genre with ?genre= and keeps it for later pages", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      const genreUuid = "g1" as GenreUuid;
      fetchMock.mockResolvedValueOnce(makeArtistPage(makeTracks(20), { next: true, total: 21 }));

      await act(async () => {
        await result.current.playNewTrackListFromArtist(artist, "reference", { ordering: "title", genreUuid });
      });
      fetchMock.mockResolvedValueOnce(makeArtistPage(makeTracks(1, "u"), { page: 2, total: 21 }));
      await act(async () => {
        await result.current.loadMore();
      });

      expect(fetchMock.mock.calls[0][4]).toMatchObject({ artist: "a1", genre: "g1", playable: true, page: 1 });
      expect(fetchMock.mock.calls[1][4]).toMatchObject({ artist: "a1", genre: "g1", page: 2 });
      expect(result.current.trackList?.origin).toMatchObject({ type: TrackListOriginType.ARTIST, genreUuid });
    });

    it("loadMore appends page 2 and finishes paging", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      fetchMock.mockResolvedValueOnce(makeArtistPage(makeTracks(20), { next: true, total: 21 }));
      await act(async () => {
        await result.current.playNewTrackListFromArtist(artist, "reference", { ordering: "title" });
      });
      const page2 = makeTracks(1, "u");
      fetchMock.mockResolvedValueOnce(makeArtistPage(page2, { page: 2, total: 21 }));

      await act(async () => {
        await result.current.loadMore();
      });

      expect(result.current.trackList?.tracks).toHaveLength(21);
      expect(result.current.trackList?.tracks[20]).toEqual(page2[0]);
      expect(result.current.trackList?.nextPage).toBeNull();
      expect(result.current.trackList?.origin.type).toBe(TrackListOriginType.ARTIST);
    });

    it("rejects when the list does not start at the requested song", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      fetchMock.mockResolvedValueOnce(makeArtistPage(makeTracks(2)));

      await act(async () => {
        await expect(
          result.current.playNewTrackListFromArtist(artist, "reference", { ordering: "title", startSongUuid: "t1" }),
        ).rejects.toThrow("Artist a1 did not start at song t1");
      });
      expect(loadTrackForPlayerMock).not.toHaveBeenCalled();
    });

    it("drops an artist response that arrives after a newer play request", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      const slow = deferred<unknown>();
      fetchMock.mockReturnValueOnce(slow.promise);
      let first!: Promise<void>;
      act(() => {
        first = result.current.playNewTrackListFromArtist(artist, "reference", { ordering: "-albumYear" });
      });

      await playGenre(result, makePage(makeTracks(1, "new")));
      await act(async () => {
        slow.resolve(makeArtistPage(makeTracks(1, "old")));
        await first;
      });

      expect(result.current.selectedTrack?.uuid).toBe("new0");
      expect(loadTrackForPlayerMock).toHaveBeenCalledTimes(1);
    });

    it("swallows the failure of an artist request superseded by a newer play", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      const slow = deferred<unknown>();
      fetchMock.mockReturnValueOnce(slow.promise);
      let first!: Promise<void>;
      act(() => {
        first = result.current.playNewTrackListFromArtist(artist, "reference", { ordering: "-albumYear" });
      });

      await playGenre(result, makePage(makeTracks(1, "new")));
      await act(async () => {
        slow.reject(new Error("offline"));
        await expect(first).resolves.toBeUndefined();
      });

      expect(result.current.selectedTrack?.uuid).toBe("new0");
    });

    it("rejects when the first artist page fails and the request is current", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      fetchMock.mockRejectedValueOnce(new Error("offline"));

      await act(async () => {
        await expect(result.current.playNewTrackListFromArtist(artist, "reference", { ordering: "-albumYear" })).rejects.toThrow("offline");
      });
    });

    it("warns and does nothing when the artist has no playable songs", async () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const { result } = renderHook(() => useTrackList(), { wrapper });
      fetchMock.mockResolvedValueOnce(makeArtistPage([]));

      await act(async () => {
        await result.current.playNewTrackListFromArtist(artist, "reference", { ordering: "-albumYear" });
      });

      expect(warnSpy).toHaveBeenCalledWith("No playable songs found in catalogue");
      expect(result.current.trackList).toBeNull();

      warnSpy.mockRestore();
    });

    it("rejects an invalid scope without fetching", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });

      await act(async () => {
        await expect(
          // @ts-expect-error invalid scope is not a genre scope
          result.current.playNewTrackListFromArtist(artist, "invalid", { ordering: "title" }),
        ).rejects.toThrow("Artist track lists only support the reference scope");
      });
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe("playNewTrackListFromGenreCatalogue", () => {
    it("uses catalogue pages for songs absent from playlist membership, preserving scope and anchor", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      const genre = { uuid: makeGenreUuid("g1"), name: "Jazz" };
      const selection = { coverage: "genreAndSubgenres" as const, subgenres: "regional" as const };
      fetchMock
        .mockResolvedValueOnce(makeArtistPage(makeTracks(20), { next: true, total: 21 }))
        .mockResolvedValueOnce(makeArtistPage(makeTracks(1, "u"), { page: 2, total: 21 }));
      await act(async () => {
        await result.current.playNewTrackListFromGenreCatalogue(genre, "reference", { startSongUuid: "t0", selection });
      });
      await act(async () => { await result.current.loadMore(); });
      expect(result.current.trackList?.tracks).toHaveLength(21);
      expect(result.current.trackList?.origin).toMatchObject({ type: TrackListOriginType.GENRE_CATALOGUE, genre, selection, from: "t0" });
      for (const [index, call] of fetchMock.mock.calls.entries()) {
        expect(call[0]).toBe("library/songs/");
        expect(call[4]).toEqual({ genre: genre.uuid, playable: true, ordering: "title", page: index + 1, pageSize: 100, from: "t0", coverage: "genre_and_subgenres", subgenres: "regional" });
      }
      expect(loadTrackForPlayerMock).toHaveBeenCalledWith("t0");
    });

    it("retains catalogue selection when a country change excludes the current anchor", async () => {
      playback.key = "FR:1";
      const { result, rerender } = renderHook(() => useTrackList(), { wrapper });
      const genre = { uuid: makeGenreUuid("g1"), name: "Jazz" };
      const selection = { coverage: "genreAndSubgenres" as const, subgenres: "regional" as const };
      fetchMock.mockResolvedValueOnce(makeArtistPage(makeTracks(1)));
      await act(async () => { await result.current.playNewTrackListFromGenreCatalogue(genre, "reference", { selection }); });
      fetchMock.mockRejectedValueOnce(new BackendError(ErrorCode.BACKEND_NOT_FOUND))
        .mockResolvedValueOnce(makeArtistPage([makeTrack("t2", "Available")]));
      playback.key = "AL:2";
      rerender();
      await waitFor(() => expect(result.current.selectedTrack?.uuid).toBe("t2"));
      expect(fetchMock.mock.calls[1][4]).toMatchObject({ from: "t0", coverage: "genre_and_subgenres", subgenres: "regional" });
      expect(fetchMock).toHaveBeenLastCalledWith("library/songs/", true, false, {}, {
        genre: genre.uuid, playable: true, ordering: "title", page: 1, pageSize: 100,
        coverage: "genre_and_subgenres", subgenres: "regional",
      }, false);
    });

    it("rejects an invalid scope before fetching and leaves the current list in place", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      const genre = { uuid: makeGenreUuid("g1"), name: "Jazz" };
      fetchMock.mockResolvedValueOnce(makeArtistPage(makeTracks(1)));
      await act(async () => { await result.current.playNewTrackListFromGenreCatalogue(genre, "reference"); });
      const current = result.current.trackList;
      fetchMock.mockClear();
      // @ts-expect-error invalid scope is not a genre scope
      await expect(result.current.playNewTrackListFromGenreCatalogue(genre, "invalid")).rejects.toThrow("reference scope");
      // @ts-expect-error invalid scope is not a genre scope
      await expect(result.current.playNewTrackListFromGenreSelection({ genre: genre.uuid }, "invalid", { label: "Jazz" })).rejects.toThrow("reference scope");
      expect(fetchMock).not.toHaveBeenCalled();
      expect(result.current.trackList).toBe(current);
    });
  });

  describe("playNewTrackListFromGenreSelection", () => {
    const selection = { genre: makeGenreUuid("g1") };
    const selectionPage = (tracks: TrackBase[], { next = null, total = tracks.length }: { next?: string | null; total?: number } = {}) => ({
      overallTotal: total,
      next,
      previous: null,
      results: tracks,
      page: 1,
      pageSize: 100,
      totalPages: 1,
    });

    it("pages with the next cursor decoded, without from or a changed base, and stops at next null", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      // More than AUTO_LOAD_REMAINING_TRACKS ahead, so the auto-load does not fetch the next page first.
      fetchMock.mockResolvedValueOnce(selectionPage(makeTracks(12, "a"), {
        next: "https://backend.example.com/library/songs/selection/?cursor=a%2Bb&page_size=100&playable=true",
        total: 13,
      }));
      await act(async () => {
        await result.current.playNewTrackListFromGenreSelection(selection, "reference", { label: "Jazz" });
      });
      expect(fetchMock.mock.calls[0][0]).toBe("library/songs/selection/");
      expect(fetchMock.mock.calls[0][4]).toEqual(expect.objectContaining({ playable: true, with_total: true }));
      expect(result.current.trackList?.nextPage).toBe("a+b");

      fetchMock.mockResolvedValueOnce(selectionPage(makeTracks(1, "b"), { total: 13 }));
      await act(async () => {
        await result.current.loadMore();
      });

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(fetchMock.mock.calls[1][0]).toBe("library/songs/selection/");
      expect(fetchMock.mock.calls[1][4]).toEqual(expect.objectContaining({ cursor: "a+b", playable: true, page_size: 100 }));
      expect(fetchMock.mock.calls[1][4]).not.toHaveProperty("from");
      expect(fetchMock.mock.calls[1][4]).not.toHaveProperty("with_total");
      expect(result.current.trackList?.tracks.map((track) => track.uuid)).toEqual([...makeTracks(12, "a").map((track) => track.uuid), "b0"]);
      expect(result.current.trackList?.total).toBe(13);
      expect(result.current.trackList?.nextPage).toBeNull();

      await act(async () => {
        await result.current.loadMore();
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("rejects a continuation without exactly one cursor and leaves no queue behind", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      fetchMock.mockResolvedValueOnce(selectionPage(makeTracks(1), {
        next: "https://backend.example.com/library/songs/selection/?cursor=a&cursor=b",
      }));
      await act(async () => {
        await expect(result.current.playNewTrackListFromGenreSelection(selection, "reference", { label: "Jazz" }))
          .rejects.toThrow("Invalid continuation");
      });
      expect(result.current.trackList).toBeNull();
    });

    it("selects and loads the start song, so the track list shows it as current", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      fetchMock.mockResolvedValueOnce(selectionPage(makeTracks(2, "a")));
      await act(async () => {
        await result.current.playNewTrackListFromGenreSelection(selection, "reference", { label: "Jazz", startSongUuid: "a0" });
      });
      expect(result.current.selectedTrack?.uuid).toBe("a0");
      expect(loadTrackForPlayerMock).toHaveBeenCalledWith("a0");
    });

    it("rejects a start song the selection does not begin with", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      fetchMock.mockResolvedValueOnce(selectionPage(makeTracks(2, "a")));
      await act(async () => {
        await expect(result.current.playNewTrackListFromGenreSelection(selection, "reference", { label: "Jazz", startSongUuid: "x9" }))
          .rejects.toThrow("did not start at song x9");
      });
      expect(result.current.trackList).toBeNull();
    });
  });

  describe("playNewTrackListFromGenrePlaylist", () => {
    it("keeps selection, artist and anchor on every membership page", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      fetchMock
        .mockResolvedValueOnce(makePage(makeTracks(3, "b"), { page: 1, next: true, total: 250 }))
        .mockResolvedValueOnce(makePage(makeTracks(1, "u"), { page: 2, total: 250 }));
      const selection = { coverage: "genreAndSubgenres" as const, subgenres: "regional" as const };
      await act(async () => {
        await result.current.playNewTrackListFromGenrePlaylist(genrePlaylist, "reference", { startSongUuid: "b0", selection, artistUuid: "a1" });
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      for (const [index, call] of fetchMock.mock.calls.entries()) {
        expect(call[0]).toBe(`genre-playlists/${genrePlaylist.uuid}/tracks/`);
        expect(call[4]).toEqual({ page: index + 1, pageSize: 100, from: "b0", artist: "a1", coverage: "genre_and_subgenres", subgenres: "regional" });
      }
      expect(result.current.trackList?.origin).toMatchObject({ selection, artistUuid: "a1", from: "b0" });
    });

    it("rejects selection parameters with an invalid scope", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      await act(async () => {
        await expect(
          // @ts-expect-error invalid scope is not a genre scope
          result.current.playNewTrackListFromGenrePlaylist(genrePlaylist, "invalid", { selection: { coverage: "genreOnly" } }),
        ).rejects.toThrow("reference scope");
      });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("fetches the first reference page, selects the first track, shows the sidebar, and loads it", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      const [trackA, trackB] = makeTracks(2);

      await playGenre(result, makePage([trackA, trackB], { next: true, total: 250 }), "reference");

      expect(fetchMock).toHaveBeenCalledWith(`genre-playlists/${makeGenrePlaylistUuid("p1")}/tracks/`, true, false, {}, { page: 1, pageSize: 100 }, false);
      expect(result.current.trackList?.tracks).toEqual([trackA, trackB]);
      expect(result.current.trackList?.total).toBe(250);
      expect(result.current.trackList?.nextPage).toBe(2);
      expect(result.current.selectedTrack).toEqual(trackA);
      expect(showTrackListSidebarMock).toHaveBeenCalled();
      expect(loadTrackForPlayerMock).toHaveBeenCalledWith("t0");
    });

    it("fetches the me-scoped endpoint with auth and has no next page on the last page", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });

      await playGenre(result, makePage(makeTracks(1)), "reference");

      expect(fetchMock).toHaveBeenCalledWith(`genre-playlists/${makeGenrePlaylistUuid("p1")}/tracks/`, true, false, {}, { page: 1, pageSize: 100 }, false);
      expect(result.current.trackList?.nextPage).toBeNull();
    });

    it("starts the list at startSongUuid in one request and keeps `from` for later pages", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      const first = makeTracks(3, "b");
      fetchMock
        .mockResolvedValueOnce(makePage(first, { page: 1, next: true, total: 250 }))
        .mockResolvedValueOnce(makePage(makeTracks(1, "u"), { page: 2, total: 250 }));

      await act(async () => {
        await result.current.playNewTrackListFromGenrePlaylist(genrePlaylist, "reference", { startSongUuid: "b0" });
      });

      expect(fetchMock).toHaveBeenNthCalledWith(1, `genre-playlists/${makeGenrePlaylistUuid("p1")}/tracks/`, true, false, {}, {
        page: 1,
        pageSize: 100,
        from: "b0",
      }, false);
      expect(result.current.selectedTrack).toEqual(first[0]);
      expect(loadTrackForPlayerMock).toHaveBeenCalledWith("b0");
      // The start track is near the end of the loaded page, so auto-load fetches page 2 with the same `from`.
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(fetchMock).toHaveBeenLastCalledWith(`genre-playlists/${makeGenrePlaylistUuid("p1")}/tracks/`, true, false, {}, {
        page: 2,
        pageSize: 100,
        from: "b0",
      }, false);
      expect(result.current.trackList?.tracks.map((track) => track.uuid)).toEqual(["b0", "b1", "b2", "u0"]);
    });

    it("rejects when the first returned track is not startSongUuid", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      fetchMock.mockResolvedValueOnce(makePage(makeTracks(2, "a")));

      await expect(
        act(async () => {
          await result.current.playNewTrackListFromGenrePlaylist(genrePlaylist, "reference", { startSongUuid: "b0" });
        }),
      ).rejects.toThrow("did not start at track b0");

      expect(result.current.trackList).toBeNull();
      expect(loadTrackForPlayerMock).not.toHaveBeenCalled();
    });

    it("rejects when the playlist doesn't contain startSongUuid (404)", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      // The fetch wrapper rethrows a backend 404 to its caller.
      const notFound = new BackendError(ErrorCode.BACKEND_NOT_FOUND);
      fetchMock.mockRejectedValueOnce(notFound);

      await expect(
        act(async () => {
          await result.current.playNewTrackListFromGenrePlaylist(genrePlaylist, "reference", { startSongUuid: "b0" });
        }),
      ).rejects.toBe(notFound);

      expect(loadTrackForPlayerMock).not.toHaveBeenCalled();
    });

    it("warns and does nothing when the playlist has no tracks", async () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const { result } = renderHook(() => useTrackList(), { wrapper });

      await playGenre(result, makePage([]));

      expect(warnSpy).toHaveBeenCalledWith("No playable tracks found in genre playlist");
      expect(result.current.trackList).toBeNull();
      expect(showTrackListSidebarMock).not.toHaveBeenCalled();
      expect(loadTrackForPlayerMock).not.toHaveBeenCalled();

      warnSpy.mockRestore();
    });

    it("drops a response that arrives after a newer play request", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      const slow = deferred<unknown>();
      fetchMock.mockReturnValueOnce(slow.promise);
      let first!: Promise<void>;
      act(() => {
        first = result.current.playNewTrackListFromGenrePlaylist({ uuid: makeGenrePlaylistUuid("old"), name: "Old" }, "reference");
      });

      await playGenre(result, makePage(makeTracks(1, "new")));
      await act(async () => {
        slow.resolve(makePage(makeTracks(1, "old")));
        await first;
      });

      expect(result.current.trackList?.origin.uuid).toBe(makeGenrePlaylistUuid("p1"));
      expect(result.current.selectedTrack?.uuid).toBe("new0");
      expect(loadTrackForPlayerMock).toHaveBeenCalledTimes(1);
    });

    it("drops a response that arrives after a single track started playing", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      const slow = deferred<unknown>();
      fetchMock.mockReturnValueOnce(slow.promise);
      let genrePlay!: Promise<void>;
      act(() => {
        genrePlay = result.current.playNewTrackListFromGenrePlaylist(genrePlaylist, "reference");
      });

      const single = makeTrack("x", "X");
      act(() => {
        result.current.playNewTrackListFromTrackUuid(single, "reference");
      });
      await act(async () => {
        slow.resolve(makePage(makeTracks(1)));
        await genrePlay;
      });

      expect(result.current.trackList?.tracks).toEqual([single]);
      expect(loadTrackForPlayerMock).toHaveBeenCalledTimes(1);
    });

    it("swallows the failure of a request superseded by a newer play", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      const slow = deferred<unknown>();
      fetchMock.mockReturnValueOnce(slow.promise);
      let first!: Promise<void>;
      act(() => {
        first = result.current.playNewTrackListFromGenrePlaylist({ uuid: makeGenrePlaylistUuid("old"), name: "Old" }, "reference");
      });

      await playGenre(result, makePage(makeTracks(1, "new")));
      await act(async () => {
        slow.reject(new Error("offline"));
        await expect(first).resolves.toBeUndefined();
      });

      expect(result.current.selectedTrack?.uuid).toBe("new0");
    });

    it("rejects when the page fails schema validation", async () => {
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const { result } = renderHook(() => useTrackList(), { wrapper });
      fetchMock.mockResolvedValueOnce({ results: "nope" });

      await act(async () => {
        await expect(result.current.playNewTrackListFromGenrePlaylist(genrePlaylist, "reference")).rejects.toBeDefined();
      });

      expect(result.current.trackList).toBeNull();
      consoleErrorSpy.mockRestore();
    });
  });

  describe("loadMore", () => {
    it("does nothing without a track list", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });

      await act(async () => {
        await result.current.loadMore();
      });

      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("does nothing when there is no next page", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      act(() => {
        result.current.playNewTrackListFromTrackUuid(makeTrack("a", "A"), "reference");
      });

      await act(async () => {
        await result.current.loadMore();
      });

      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("appends the next page, skipping tracks already loaded, and updates total and next page", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      const firstPage = makeTracks(20);
      await playGenre(result, makePage(firstPage, { next: true, total: 40 }));
      const secondPage = [firstPage[19], ...makeTracks(3, "u")];
      fetchMock.mockResolvedValueOnce(makePage(secondPage, { page: 2, total: 41 }));

      await act(async () => {
        await result.current.loadMore();
      });

      expect(fetchMock).toHaveBeenLastCalledWith(`genre-playlists/${makeGenrePlaylistUuid("p1")}/tracks/`, true, false, {}, { page: 2, pageSize: 100 }, false);
      expect(result.current.trackList?.tracks.map((track) => track.uuid)).toEqual([
        ...firstPage.map((track) => track.uuid),
        "u0",
        "u1",
        "u2",
      ]);
      expect(result.current.trackList?.total).toBe(41);
      expect(result.current.trackList?.nextPage).toBeNull();
    });

    it("fetches a page only once while a load is in flight", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      await playGenre(result, makePage(makeTracks(20), { next: true }));
      const pending = deferred<unknown>();
      fetchMock.mockReturnValueOnce(pending.promise);

      let first!: Promise<void>;
      await act(async () => {
        first = result.current.loadMore();
        await result.current.loadMore();
      });
      await act(async () => {
        pending.resolve(makePage(makeTracks(1, "u"), { page: 2 }));
        await first;
      });

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(result.current.trackList?.tracks).toHaveLength(21);
    });

    it("ignores a page refetched by a stale loadMore after it was already appended", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      await playGenre(result, makePage(makeTracks(20), { next: true }));
      const staleLoadMore = result.current.loadMore;
      fetchMock.mockResolvedValueOnce(makePage(makeTracks(1, "u"), { page: 2, next: true }));
      await act(async () => {
        await result.current.loadMore();
      });

      fetchMock.mockResolvedValueOnce(makePage(makeTracks(1, "v"), { page: 2 }));
      await act(async () => {
        await staleLoadMore();
      });

      expect(result.current.trackList?.tracks).toHaveLength(21);
      expect(result.current.trackList?.nextPage).toBe(3);
    });

    it("discards a page that lands after a different list started playing", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      await playGenre(result, makePage(makeTracks(20), { next: true }));
      const pending = deferred<unknown>();
      fetchMock.mockReturnValueOnce(pending.promise);
      let load!: Promise<void>;
      act(() => {
        load = result.current.loadMore();
      });

      const other = makeTrack("x", "X");
      act(() => {
        result.current.playNewTrackListFromTrackUuid(other, "reference");
      });
      await act(async () => {
        pending.resolve(makePage(makeTracks(1, "u"), { page: 2 }));
        await load;
      });

      expect(result.current.trackList?.tracks).toEqual([other]);
    });

    it("retries a country mismatch once without delay, then appends the page", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      await playGenre(result, makePage(makeTracks(20), { next: true }));
      fetchMock
        .mockRejectedValueOnce(new PlaybackCountryMismatch())
        .mockResolvedValueOnce(makePage(makeTracks(1, "u"), { page: 2 }));

      await act(async () => {
        await result.current.loadMore();
      });

      expect(result.current.trackList?.tracks).toHaveLength(21);
      expect(onFallbackError).not.toHaveBeenCalled();
    });

    it("reports a page failure once, after three retries, and keeps the list", async () => {
      vi.useFakeTimers();
      try {
        const { result } = renderHook(() => useTrackList(), { wrapper });
        await playGenre(result, makePage(makeTracks(20), { next: true }));
        const callsBefore = fetchMock.mock.calls.length;
        const failure = new BackendError(ErrorCode.BACKEND_INTERNAL_ERROR);
        fetchMock.mockRejectedValueOnce(failure).mockRejectedValueOnce(failure).mockRejectedValueOnce(failure).mockRejectedValueOnce(failure);
        let rejection: unknown;
        const load = result.current.loadMore().catch((error: unknown) => {
          rejection = error;
        });

        await act(async () => { await vi.advanceTimersByTimeAsync(7000); });
        await load;

        expect(rejection).toBe(failure);
        expect(fetchMock.mock.calls.length - callsBefore).toBe(4);
        expect(onFallbackError).toHaveBeenCalledTimes(1);
        expect(result.current.trackList?.tracks).toHaveLength(20);
      } finally {
        vi.useRealTimers();
      }
    });

    it("retries a persistent country mismatch on a page only once, like a playback query", async () => {
      vi.useFakeTimers();
      try {
        const { result } = renderHook(() => useTrackList(), { wrapper });
        await playGenre(result, makePage(makeTracks(20), { next: true }));
        const callsBefore = fetchMock.mock.calls.length;
        fetchMock.mockRejectedValue(new PlaybackCountryMismatch());
        let rejection: unknown;
        const load = result.current.loadMore().catch((error: unknown) => {
          rejection = error;
        });

        await act(async () => { await vi.advanceTimersByTimeAsync(7000); });
        await load;

        expect(rejection).toBeInstanceOf(PlaybackCountryMismatch);
        expect(fetchMock.mock.calls.length - callsBefore).toBe(2);
        expect(onFallbackError).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it("retries a stale playback context after a transient failure on the same page", async () => {
      vi.useFakeTimers();
      try {
        const { result } = renderHook(() => useTrackList(), { wrapper });
        await playGenre(result, makePage(makeTracks(20), { next: true }));
        fetchMock
          .mockRejectedValueOnce(new BackendError(ErrorCode.BACKEND_INTERNAL_ERROR))
          .mockRejectedValueOnce(new PlaybackCountryMismatch())
          .mockResolvedValueOnce(makePage(makeTracks(1, "u"), { page: 2 }));
        let load!: Promise<void>;
        act(() => {
          load = result.current.loadMore();
        });

        await act(async () => {
          await vi.advanceTimersByTimeAsync(7000);
          await load;
        });

        expect(result.current.trackList?.tracks).toHaveLength(21);
        expect(onFallbackError).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it("does not retry a page that is not found", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      await playGenre(result, makePage(makeTracks(20), { next: true }));
      const callsBefore = fetchMock.mock.calls.length;
      fetchMock.mockRejectedValueOnce(new BackendError(ErrorCode.BACKEND_NOT_FOUND));

      await act(async () => {
        await expect(result.current.loadMore()).rejects.toThrow();
      });

      expect(fetchMock.mock.calls.length - callsBefore).toBe(1);
    });

    it("stops retrying a page once the list was replaced", async () => {
      vi.useFakeTimers();
      try {
        const { result } = renderHook(() => useTrackList(), { wrapper });
        await playGenre(result, makePage(makeTracks(20), { next: true }));
        fetchMock.mockRejectedValueOnce(new BackendError(ErrorCode.BACKEND_INTERNAL_ERROR));
        act(() => {
          void result.current.loadMore().catch(() => undefined);
        });
        await act(async () => { await vi.advanceTimersByTimeAsync(0); });
        act(() => {
          result.current.playNewTrackListFromTrackUuid(makeTrack("x", "X"), "reference");
        });
        await act(async () => { await vi.advanceTimersByTimeAsync(0); });
        const callsAfterReplace = fetchMock.mock.calls.length;

        await act(async () => { await vi.advanceTimersByTimeAsync(7000); });

        expect(fetchMock.mock.calls.length).toBe(callsAfterReplace);
        expect(onFallbackError).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it("does not toast a network failure, the offline banner owns it", async () => {
      vi.useFakeTimers();
      try {
        const { result } = renderHook(() => useTrackList(), { wrapper });
        await playGenre(result, makePage(makeTracks(20), { next: true }));
        fetchMock.mockRejectedValue(new NetworkError(ErrorCode.NETWORK_OFFLINE));
        let load!: Promise<unknown>;
        act(() => {
          load = result.current.loadMore().catch((error: unknown) => error);
        });

        await act(async () => { await vi.advanceTimersByTimeAsync(7000); });

        expect(await load).toBeInstanceOf(NetworkError);
        expect(onFallbackError).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it("does not toast a page failure from a list that was replaced", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      await playGenre(result, makePage(makeTracks(20), { next: true }));
      const pending = deferred<unknown>();
      fetchMock.mockReturnValueOnce(pending.promise);
      let load!: Promise<void>;
      act(() => {
        load = result.current.loadMore();
      });

      act(() => {
        result.current.playNewTrackListFromTrackUuid(makeTrack("x", "X"), "reference");
      });
      await act(async () => {
        pending.reject(new BackendError(ErrorCode.BACKEND_INTERNAL_ERROR));
        await expect(load).rejects.toThrow();
      });

      expect(onFallbackError).not.toHaveBeenCalled();
    });

    it("does not hold the in-flight guard while a retry is paused in a hidden tab", async () => {
      queryClient.setDefaultOptions({ queries: { retry: readRetry } });
      focusManager.setFocused(false);
      vi.useFakeTimers();
      try {
        const { result } = renderHook(() => useTrackList(), { wrapper });
        await playGenre(result, makePage(makeTracks(20), { next: true }));
        fetchMock.mockRejectedValue(new BackendError(ErrorCode.BACKEND_INTERNAL_ERROR));
        let load!: Promise<unknown>;
        act(() => {
          load = result.current.loadMore().catch((error: unknown) => error);
        });
        await act(async () => { await vi.advanceTimersByTimeAsync(7000); });
        expect(await load).toBeInstanceOf(BackendError);

        fetchMock.mockResolvedValueOnce(makePage(makeTracks(1, "u"), { page: 2 }));
        await act(async () => {
          await result.current.loadMore();
        });

        expect(result.current.trackList?.tracks).toHaveLength(21);
      } finally {
        vi.useRealTimers();
        focusManager.setFocused(undefined);
      }
    });

    it("releases the in-flight guard when the fetch fails", async () => {
      vi.useFakeTimers();
      try {
        const { result } = renderHook(() => useTrackList(), { wrapper });
        await playGenre(result, makePage(makeTracks(20), { next: true }));
        fetchMock.mockRejectedValue(new Error("offline"));
        let load!: Promise<unknown>;
        act(() => {
          load = result.current.loadMore().catch((error: unknown) => error);
        });
        await act(async () => { await vi.advanceTimersByTimeAsync(7000); });
        expect(await load).toEqual(new Error("offline"));

        fetchMock.mockResolvedValueOnce(makePage(makeTracks(1, "u"), { page: 2 }));
        await act(async () => {
          await result.current.loadMore();
        });

        expect(result.current.trackList?.tracks).toHaveLength(21);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe("auto-load", () => {
    it("loads the next page once the selected track is within 10 of the end", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      await playGenre(result, makePage(makeTracks(15), { next: true }));
      expect(fetchMock).toHaveBeenCalledTimes(1);

      fetchMock.mockResolvedValueOnce(makePage(makeTracks(1, "u"), { page: 2 }));
      await act(async () => {
        result.current.playTrack("t5");
      });

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(result.current.trackList?.tracks).toHaveLength(16);
    });

    it("does not retry the same auto-load page when only the playback identity changes", async () => {
      const { result, rerender } = renderHook(() => useTrackList(), { wrapper });
      await playGenre(result, makePage(makeTracks(15), { next: true }));
      Object.assign(playbackFetch, { unstable: true, fail: true, attempts: 0, rerender: () => rerender() });
      try {
        act(() => {
          result.current.playTrack("t5");
        });
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 50));
        });

        expect(playbackFetch.attempts).toBeLessThanOrEqual(2);

        Object.assign(playbackFetch, { fail: false });
        fetchMock.mockResolvedValueOnce(makePage(makeTracks(1, "u"), { page: 2 }));
        // The automatic load retries on its own backoff, so the page lands without a new loadMore call.
        await waitFor(() => expect(result.current.trackList?.tracks).toHaveLength(16), { timeout: 3000 });
      } finally {
        Object.assign(playbackFetch, { unstable: false, fail: false, rerender: null });
      }
    });

    it("keeps loadMore's identity when only the playback identity changes", async () => {
      const { result, rerender } = renderHook(() => useTrackList(), { wrapper });
      await playGenre(result, makePage(makeTracks(15), { next: true }));
      const loadMore = result.current.loadMore;
      Object.assign(playbackFetch, { unstable: true });
      try {
        rerender();
        expect(result.current.loadMore).toBe(loadMore);
      } finally {
        Object.assign(playbackFetch, { unstable: false });
      }
    });

    it("drops a pending advance that joined an automatic load which then fails", async () => {
      const { result, rerender } = renderHook(() => useTrackList(), { wrapper });
      await playGenre(result, makePage(makeTracks(15), { next: true }));
      vi.useFakeTimers();
      let rejectPage: (error: unknown) => void = () => undefined;
      fetchMock.mockImplementationOnce(() => new Promise((_, reject) => {
        rejectPage = reject;
      }));
      fetchMock.mockRejectedValueOnce(new Error("offline")).mockRejectedValueOnce(new Error("offline")).mockRejectedValueOnce(new Error("offline"));
      act(() => {
        result.current.playTrack("t5");
      });
      act(() => {
        result.current.playTrack("t14");
      });
      act(() => {
        result.current.playNextTrack();
      });
      await act(async () => {
        rejectPage(new Error("offline"));
        await vi.advanceTimersByTimeAsync(7000);
      });
      vi.useRealTimers();
      Object.assign(playbackFetch, { unstable: true });
      const callsAfterFailure = fetchMock.mock.calls.length;
      try {
        rerender();
        expect(fetchMock).toHaveBeenCalledTimes(callsAfterFailure);
      } finally {
        Object.assign(playbackFetch, { unstable: false });
      }
    });

    it("logs when the automatic load fails", async () => {
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const { result } = renderHook(() => useTrackList(), { wrapper });
      const error = new Error("offline");
      fetchMock.mockResolvedValueOnce(makePage(makeTracks(5), { next: true })).mockRejectedValue(error);
      vi.useFakeTimers();
      try {
        await act(async () => {
          await result.current.playNewTrackListFromGenrePlaylist(genrePlaylist, "reference");
        });
        await act(async () => { await vi.advanceTimersByTimeAsync(7000); });

        expect(consoleErrorSpy).toHaveBeenCalledWith("Failed to load more tracks:", error);
      } finally {
        vi.useRealTimers();
        consoleErrorSpy.mockRestore();
      }
    });
  });

  describe("playTrack", () => {
    it("selects and loads the given track of the list", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      const trackA = makeTrack("a", "Track A");
      const trackB = makeTrack("b", "Track B");
      await playGenre(result, makePage([trackA, trackB]));

      act(() => {
        result.current.playTrack("b");
      });

      expect(result.current.selectedTrack).toEqual(trackB);
      expect(loadTrackForPlayerMock).toHaveBeenLastCalledWith("b");
    });

    it("does nothing for a track that isn't in the list", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      const trackA = makeTrack("a", "Track A");
      await playGenre(result, makePage([trackA]));
      loadTrackForPlayerMock.mockClear();

      act(() => {
        result.current.playTrack("elsewhere");
      });

      expect(result.current.selectedTrack).toEqual(trackA);
      expect(loadTrackForPlayerMock).not.toHaveBeenCalled();
    });

    it("does nothing when there is no current track list", () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      loadTrackForPlayerMock.mockClear();

      act(() => {
        result.current.playTrack("a");
      });

      expect(result.current.selectedTrack).toBeNull();
      expect(loadTrackForPlayerMock).not.toHaveBeenCalled();
    });

    it("drops a list that is still loading", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      await playGenre(result, makePage(makeTracks(2)));
      const deliverSlowList = startSlowList(result);

      act(() => {
        result.current.playTrack("t1");
      });
      await deliverSlowList();

      expect(result.current.trackList?.origin.uuid).toBe(makeGenrePlaylistUuid("p1"));
      expect(result.current.selectedTrack?.uuid).toBe("t1");
      expect(loadTrackForPlayerMock).toHaveBeenLastCalledWith("t1");
    });
  });

  describe("list query", () => {
    it("never runs a list query when a genre playlist or artist list starts", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });

      await playGenre(result, makePage([makeTrack("a", "Track A")]));
      fetchMock.mockResolvedValueOnce(makeArtistPage([makeTrack("b", "Track B")]));
      await act(async () => {
        await result.current.playNewTrackListFromArtist({ uuid: "ar1", name: "Artist" }, "reference", {
          ordering: "title",
        });
      });

      expect(useQueryWithParseMock).not.toHaveBeenCalled();
    });
  });

  describe("updateTrack", () => {
    it("replaces a matching track on a later page and the selected track", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      const firstPage = makeTracks(20);
      await playGenre(result, makePage(firstPage, { next: true, total: 23 }));
      const secondPage = makeTracks(3, "u");
      fetchMock.mockResolvedValueOnce(makePage(secondPage, { page: 2, total: 23 }));
      await act(async () => {
        await result.current.loadMore();
      });
      act(() => {
        result.current.playTrack("u1");
      });
      const updated = makeTrack("u1", "Updated");

      act(() => {
        result.current.updateTrack(updated);
      });

      expect(result.current.trackList?.tracks[21]).toEqual(updated);
      expect(result.current.trackList?.tracks).toHaveLength(23);
      expect(result.current.trackList?.total).toBe(23);
      expect(result.current.selectedTrack).toEqual(updated);
    });

    it("keeps the same track list when no track matches", async () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });
      await playGenre(result, makePage([makeTrack("a", "Track A")]));
      const before = result.current.trackList;

      act(() => {
        result.current.updateTrack(makeTrack("unknown", "Unknown"));
      });

      expect(result.current.trackList).toBe(before);
    });

    it("does nothing without a track list", () => {
      const { result } = renderHook(() => useTrackList(), { wrapper });

      act(() => {
        result.current.updateTrack(makeTrack("a", "Track A"));
      });

      expect(result.current.trackList).toBeNull();
      expect(result.current.selectedTrack).toBeNull();
    });
  });
});
