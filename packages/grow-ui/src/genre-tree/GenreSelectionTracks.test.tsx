import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, fireEvent, act, waitFor } from "@testing-library/react";
import { render } from "../test-utils";
import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";

const { useTrackListMock, usePlayerMock, playbackMock } = vi.hoisted(() => ({
  playbackMock: vi.fn(),
  useTrackListMock: vi.fn(),
  usePlayerMock: vi.fn(),
}));

vi.mock("@behindthemusictree/grow-core/genre-tree", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useTrackList: useTrackListMock,
}));
vi.mock("@behindthemusictree/grow-core/player", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  usePlayer: usePlayerMock,
}));
vi.mock("@behindthemusictree/grow-core/transport", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  usePlaybackContext: playbackMock,
}));


import { GenreSelectionTracks } from "./GenreSelectionTracks";
import { PlayStates } from "@behindthemusictree/grow-core/player";
import { BackendError, ErrorCode } from "@behindthemusictree/grow-core/transport";
import type { GenreSelection, RenderArtistLink } from "@behindthemusictree/grow-core/genre-tree";
import { makeGenreUuid } from "@behindthemusictree/grow-core/genre-tree/testing";

const genre = makeGenreUuid("g1");
const coverage = { coverage: "genreAndSubgenres" as const, subgenres: "regional" as const };
// A touch tap is a pointerdown of type touch followed by its click; returns false when the click's default was prevented.
const touchTap = (element: Element) => {
  fireEvent.pointerDown(element, { pointerType: "touch" });
  return fireEvent.click(element);
};
const makeTracks = (count: number, prefix: string) =>
  Array.from({ length: count }, (_, i) => ({ uuid: `${prefix}${i}`, title: `Song ${prefix}${i}`, artists: null }));
const songsPage = (tracks: unknown[], { nextPage = null, total = tracks.length }: { nextPage?: string | null; total?: number | null } = {}) => ({
  tracks,
  total,
  nextPage,
});

describe("GenreSelectionTracks", () => {
  let observerCallback: IntersectionObserverCallback;
  const observe = vi.fn();
  const fetchGenreSelectionTracksPage = vi.fn();
  const playNewTrackListFromGenreSelection = vi.fn().mockResolvedValue(undefined);
  const handlePlayPauseAction = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    playbackMock.mockReturnValue({ key: null, ready: true });
    useTrackListMock.mockReturnValue({ fetchGenreSelectionTracksPage, playNewTrackListFromGenreSelection });
    usePlayerMock.mockReturnValue({
      playerTrackObject: null,
      playState: PlayStates.STOPPED,
      handlePlayPauseAction,
      hasPlaybackFailure: () => false,
    });
    vi.stubGlobal(
      "IntersectionObserver",
      vi.fn(function (this: unknown, callback: IntersectionObserverCallback) {
        observerCallback = callback;
        return { observe, disconnect: vi.fn() };
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const renderTracks = (
    selection: GenreSelection = { genre },
    renderArtistLink?: RenderArtistLink,
    playable?: boolean,
  ) =>
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <GenreSelectionTracks
          selection={selection}
          genreName="Jazz"
          scope="reference"
          getBackendBaseUrl={() => "https://b"}
          renderArtistLink={renderArtistLink}
          playable={playable}
        />
      </QueryClientProvider>,
    );

  it("greys out the current song that failed and a song the player remembers as failed", async () => {
    usePlayerMock.mockReturnValue({
      playerTrackObject: { track: { id: "current" }, loadError: "Video unavailable" },
      playState: PlayStates.STOPPED,
      handlePlayPauseAction,
      hasPlaybackFailure: (videoId: string) => videoId === "v-failed",
    });
    const song = (uuid: string) => ({ uuid, title: uuid, artists: null, youtubeVideo: { id: `v-${uuid}`, unplayableReason: null } });
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage([song("current"), song("failed"), song("fine")]));
    renderTracks();

    expect(await screen.findByRole("button", { name: "Play current" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Play failed" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Play fine" })).toBeEnabled();
  });

  it("lists the selection's catalogue page by page and queues from the clicked song", async () => {
    fetchGenreSelectionTracksPage
      .mockResolvedValueOnce(songsPage(makeTracks(2, "a"), { nextPage: "CUR2", total: 250 }))
      .mockResolvedValueOnce(songsPage(makeTracks(2, "b"), { total: 250 }));

    renderTracks();

    expect(await screen.findByRole("button", { name: "Play Song a1" })).toBeInTheDocument();
    expect(screen.getByText("Tracks (250)")).toBeInTheDocument();
    expect(fetchGenreSelectionTracksPage).toHaveBeenNthCalledWith(1, { genre }, "catalogue", {});

    await act(async () => {
      observerCallback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    });
    fireEvent.click(await screen.findByRole("button", { name: "Play Song b0" }));

    expect(fetchGenreSelectionTracksPage).toHaveBeenNthCalledWith(2, { genre }, "catalogue", { cursor: "CUR2" });
    await waitFor(() => expect(playNewTrackListFromGenreSelection).toHaveBeenCalled());
    expect(playNewTrackListFromGenreSelection).toHaveBeenCalledWith({ genre }, "reference", { label: "Jazz", startSongUuid: "b0" });
  });

  it("lists and queues a genre with its coverage and no playlist", async () => {
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage(makeTracks(1, "regional")));
    renderTracks({ genre, selection: coverage });

    expect(await screen.findByRole("list", { name: "Jazz tracks" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Play Song regional0" }));

    expect(fetchGenreSelectionTracksPage).toHaveBeenCalledWith({ genre, selection: coverage }, "catalogue", {});
    await waitFor(() => expect(playNewTrackListFromGenreSelection).toHaveBeenCalled());
    expect(playNewTrackListFromGenreSelection).toHaveBeenCalledWith(
      { genre, selection: coverage }, "reference", { label: "Jazz", startSongUuid: "regional0" },
    );
  });

  it("restarts the catalogue when playback context changes", async () => {
    playbackMock.mockReturnValue({ key: "FR:1", ready: true });
    fetchGenreSelectionTracksPage
      .mockResolvedValueOnce(songsPage(makeTracks(1, "old")))
      .mockResolvedValueOnce(songsPage(makeTracks(1, "new")));
    const { rerender } = renderTracks();
    expect(await screen.findByRole("button", { name: "Play Song old0" })).toBeInTheDocument();
    playbackMock.mockReturnValue({ key: "AL:2", ready: true });
    rerender(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <GenreSelectionTracks selection={{ genre }} scope="reference" getBackendBaseUrl={() => "https://b"} />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("button", { name: "Play Song new0" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Play Song old0" })).not.toBeInTheDocument();
  });

  it("watches the row five from the end, so the next page loads before the bottom", async () => {
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage(makeTracks(30, "a"), { nextPage: "CUR2", total: 250 }));

    renderTracks();
    await screen.findByRole("button", { name: "Play Song a29" });

    expect(observe.mock.calls[0][0]).toHaveTextContent("Song a25");
  });

  it("keeps loading further pages after the section is collapsed and reopened", async () => {
    fetchGenreSelectionTracksPage
      .mockResolvedValueOnce(songsPage(makeTracks(2, "a"), { nextPage: "CUR2", total: 250 }))
      .mockResolvedValueOnce(songsPage(makeTracks(2, "b"), { total: 250 }));

    renderTracks();
    await screen.findByRole("button", { name: "Play Song a1" });

    const toggle = screen.getByRole("button", { name: "Tracks (250)" });
    fireEvent.click(toggle);
    fireEvent.click(toggle);
    await screen.findByRole("button", { name: "Play Song a1" });

    const observed = observe.mock.calls.at(-1)?.[0] as HTMLElement;
    expect(observed.isConnected).toBe(true);

    await act(async () => {
      observerCallback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    });
    expect(await screen.findByRole("button", { name: "Play Song b0" })).toBeInTheDocument();
  });

  it("does not re-request a failed next page while its sentinel stays visible, and Retry loads that page", async () => {
    fetchGenreSelectionTracksPage
      .mockResolvedValueOnce(songsPage(makeTracks(2, "a"), { nextPage: "CUR2", total: 250 }))
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce(songsPage(makeTracks(2, "b"), { total: 250 }));

    renderTracks();
    await screen.findByRole("button", { name: "Play Song a1" });
    const observedBeforeFailure = observe.mock.calls.length;

    await act(async () => {
      observerCallback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load more tracks.");
    await act(async () => {});
    expect(observe).toHaveBeenCalledTimes(observedBeforeFailure);

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("button", { name: "Play Song b0" })).toBeInTheDocument();
    expect(fetchGenreSelectionTracksPage).toHaveBeenLastCalledWith({ genre }, "catalogue", expect.objectContaining({ cursor: "CUR2" }));
  });

  it("lists and queues an artist's songs in the genre by title", async () => {
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage(makeTracks(1, "x")));
    const selection = { genre, artistUuid: "a1", selection: { coverage: "genreAndSubgenres" as const, subgenres: "regional" as const } };

    renderTracks(selection);

    fireEvent.click(await screen.findByRole("button", { name: "Play Song x0" }));

    expect(fetchGenreSelectionTracksPage).toHaveBeenCalledWith(selection, "catalogue", { ordering: "title" });
    await waitFor(() => expect(playNewTrackListFromGenreSelection).toHaveBeenCalled());
    expect(playNewTrackListFromGenreSelection).toHaveBeenCalledWith(selection, "reference", {
      label: "Jazz", ordering: "title", startSongUuid: "x0",
    });
  });

  it("shows a dash for an empty catalogue and no count when the total is null", async () => {
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage([], { total: null }));

    renderTracks();

    expect(await screen.findByText("—")).toBeInTheDocument();
    expect(screen.getByText("Tracks")).toBeInTheDocument();
  });

  it("shows an error with a retry instead of a dash when the request fails", async () => {
    fetchGenreSelectionTracksPage.mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce(songsPage(makeTracks(1, "a")));

    renderTracks();

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load tracks.");
    expect(screen.queryByText("—")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByRole("button", { name: "Play Song a0" })).toBeInTheDocument();
  });

  it("refreshes the loaded list, not the next page, when a refetch fails", async () => {
    fetchGenreSelectionTracksPage
      .mockResolvedValueOnce(songsPage(makeTracks(1, "a")))
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce(songsPage(makeTracks(1, "b")));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <GenreSelectionTracks selection={{ genre }} genreName="Jazz" scope="reference" getBackendBaseUrl={() => "https://b"} />
      </QueryClientProvider>,
    );
    await screen.findByRole("button", { name: "Play Song a0" });

    await act(async () => {
      await queryClient.refetchQueries();
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't refresh tracks.");
    expect(screen.queryByText("Couldn't load more tracks.")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("button", { name: "Play Song b0" })).toBeInTheDocument();
    expect(fetchGenreSelectionTracksPage).toHaveBeenCalledTimes(3);
  });

  it("starts playback while offline instead of waiting for reconnection", async () => {
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage(makeTracks(1, "x")));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <GenreSelectionTracks selection={{ genre }} genreName="Jazz" scope="reference" getBackendBaseUrl={() => "https://b"} />
      </QueryClientProvider>,
    );
    await screen.findByRole("button", { name: "Play Song x0" });

    onlineManager.setOnline(false);
    try {
      fireEvent.click(screen.getByRole("button", { name: "Play Song x0" }));
      await waitFor(() => expect(playNewTrackListFromGenreSelection).toHaveBeenCalled());
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it("does not load a next page on its own while a refresh has failed or is retrying", async () => {
    fetchGenreSelectionTracksPage
      .mockResolvedValueOnce(songsPage(makeTracks(1, "a"), { nextPage: "CUR2", total: 250 }))
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce(songsPage(makeTracks(1, "b"), { total: 250 }));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <GenreSelectionTracks selection={{ genre }} genreName="Jazz" scope="reference" getBackendBaseUrl={() => "https://b"} />
      </QueryClientProvider>,
    );
    await screen.findByRole("button", { name: "Play Song a0" });
    const observedBeforeRefresh = observe.mock.calls.length;

    await act(async () => {
      await queryClient.refetchQueries();
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't refresh tracks.");
    await act(async () => {});
    expect(observe).toHaveBeenCalledTimes(observedBeforeRefresh);

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("button", { name: "Play Song b0" })).toBeInTheDocument();
    expect(fetchGenreSelectionTracksPage).toHaveBeenCalledTimes(3);
  });

  it("does not let a queued next-page callback cancel a refresh in progress", async () => {
    let resolveRefresh!: (page: unknown) => void;
    fetchGenreSelectionTracksPage
      .mockResolvedValueOnce(songsPage(makeTracks(1, "a"), { nextPage: "CUR2", total: 250 }))
      .mockImplementationOnce(() => new Promise((resolve) => (resolveRefresh = resolve)));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <GenreSelectionTracks selection={{ genre }} genreName="Jazz" scope="reference" getBackendBaseUrl={() => "https://b"} />
      </QueryClientProvider>,
    );
    await screen.findByRole("button", { name: "Play Song a0" });
    const queuedCallback = observerCallback;

    void queryClient.refetchQueries();
    await waitFor(() => expect(fetchGenreSelectionTracksPage).toHaveBeenCalledTimes(2));
    await act(async () => {
      queuedCallback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    });
    await act(async () => {
      resolveRefresh(songsPage(makeTracks(1, "b"), { nextPage: "CUR2", total: 250 }));
    });

    expect(await screen.findByRole("button", { name: "Play Song b0" })).toBeInTheDocument();
    expect(fetchGenreSelectionTracksPage).toHaveBeenCalledTimes(2);
  });

  it("plays without the blocking overlay", async () => {
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage(makeTracks(1, "x")));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <GenreSelectionTracks selection={{ genre }} genreName="Jazz" scope="reference" getBackendBaseUrl={() => "https://b"} />
      </QueryClientProvider>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Play Song x0" }));

    await waitFor(() => expect(playNewTrackListFromGenreSelection).toHaveBeenCalled());
    expect(queryClient.getMutationCache().getAll()[0]?.options.meta).toEqual({ blocking: false });
  });

  it("plays the list from its top when the start song is no longer in it", async () => {
    playNewTrackListFromGenreSelection.mockRejectedValueOnce(new BackendError(ErrorCode.BACKEND_NOT_FOUND));
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage([{ uuid: "t1", title: "Song", artists: [{ uuid: "x", name: "A" }, { uuid: "y", name: "B" }] }]));

    renderTracks();
    fireEvent.click(await screen.findByRole("button", { name: "Play Song — A, B" }));

    await waitFor(() => expect(playNewTrackListFromGenreSelection).toHaveBeenCalledTimes(2));
    expect(playNewTrackListFromGenreSelection).toHaveBeenLastCalledWith({ genre }, "reference", { label: "Jazz" });
  });

  it("sends a failed queueing to the mutation fallback instead of a popup", async () => {
    playNewTrackListFromGenreSelection.mockRejectedValueOnce(new Error("boom"));
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage([{ uuid: "t1", title: "Song", artists: [{ uuid: "x", name: "A" }, { uuid: "y", name: "B" }] }]));

    renderTracks();
    fireEvent.click(await screen.findByRole("button", { name: "Play Song — A, B" }));

    await waitFor(() => expect(playNewTrackListFromGenreSelection).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("links artist names when renderArtistLink is set", async () => {
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage([{ uuid: "t1", title: "Song", artists: [{ uuid: "x", name: "A" }] }]));

    renderTracks({ genre }, (artist) => <a href={`/artists/${artist.uuid}`}>{artist.name}</a>);

    expect(await screen.findByRole("link", { name: "A" })).toHaveAttribute("href", "/artists/x");
  });

  it("does not play when the row text is clicked with a mouse", async () => {
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage(makeTracks(1, "a")));

    renderTracks();
    const text = await screen.findByText("Song a0");
    fireEvent.pointerDown(text, { pointerType: "mouse" });
    fireEvent.click(text);

    expect(playNewTrackListFromGenreSelection).not.toHaveBeenCalled();
  });

  it("plays a playable row tapped on a touch screen", async () => {
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage(makeTracks(2, "a")));

    renderTracks();
    touchTap(await screen.findByText("Song a0"));

    await waitFor(() => expect(playNewTrackListFromGenreSelection).toHaveBeenCalledWith({ genre }, "reference", { label: "Jazz", startSongUuid: "a0" }));
  });

  it("plays from the title link on a touch tap without following it", async () => {
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage(makeTracks(1, "a")));

    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <GenreSelectionTracks
          selection={{ genre }}
          genreName="Jazz"
          scope="reference"
          getBackendBaseUrl={() => "https://b"}
          renderSongLink={(song) => <a href={`/songs/${song.uuid}`}>{song.title}</a>}
        />
      </QueryClientProvider>,
    );
    const link = await screen.findByRole("link", { name: "Song a0" });
    const notFollowed = touchTap(link);

    expect(notFollowed).toBe(false);
    await waitFor(() => expect(playNewTrackListFromGenreSelection).toHaveBeenCalledWith({ genre }, "reference", { label: "Jazz", startSongUuid: "a0" }));
  });

  it("keeps artist links navigating on a touch tap", async () => {
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage([{ uuid: "a0", title: "Song a0", artists: [{ name: "Band", uuid: "b1" }], youtubeVideo: { id: "v1", unplayableReason: null } }]));

    renderTracks({ genre }, (artist) => <a href={`/artists/${artist.uuid}`}>{artist.name}</a>);
    touchTap(await screen.findByRole("link", { name: "Band" }));

    expect(playNewTrackListFromGenreSelection).not.toHaveBeenCalled();
  });

  it("does not play an unplayable row tapped on a touch screen", async () => {
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage([{ uuid: "x", title: "Blocked", artists: null, youtubeVideo: { id: "v1", unplayableReason: "private" }, musicbrainzRecordingId: null }]));

    renderTracks();
    touchTap(await screen.findByText("Blocked"));

    expect(playNewTrackListFromGenreSelection).not.toHaveBeenCalled();
  });

  it("does not restart the playing row on a touch tap and resumes a paused one", async () => {
    fetchGenreSelectionTracksPage.mockResolvedValue(songsPage(makeTracks(1, "a")));
    usePlayerMock.mockReturnValue({ playerTrackObject: { track: { id: "a0" } }, playState: PlayStates.PLAYING, handlePlayPauseAction });

    const { unmount } = renderTracks();
    touchTap(await screen.findByText("Song a0"));
    expect(handlePlayPauseAction).not.toHaveBeenCalled();
    expect(playNewTrackListFromGenreSelection).not.toHaveBeenCalled();
    unmount();

    usePlayerMock.mockReturnValue({ playerTrackObject: { track: { id: "a0" } }, playState: PlayStates.PAUSED, handlePlayPauseAction });
    renderTracks();
    touchTap(await screen.findByText("Song a0"));
    expect(handlePlayPauseAction).toHaveBeenCalledTimes(1);
    expect(playNewTrackListFromGenreSelection).not.toHaveBeenCalled();
  });

  it("does not prevent the title link of the playing track on a touch tap", async () => {
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage(makeTracks(1, "a")));
    usePlayerMock.mockReturnValue({ playerTrackObject: { track: { id: "a0" } }, playState: PlayStates.PLAYING, handlePlayPauseAction });

    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <GenreSelectionTracks
          selection={{ genre }}
          genreName="Jazz"
          scope="reference"
          getBackendBaseUrl={() => "https://b"}
          renderSongLink={(song) => <a href={`/songs/${song.uuid}`}>{song.title}</a>}
        />
      </QueryClientProvider>,
    );
    const notFollowed = touchTap(await screen.findByRole("link", { name: "Song a0" }));

    expect(notFollowed).toBe(true);
    expect(handlePlayPauseAction).not.toHaveBeenCalled();
    expect(playNewTrackListFromGenreSelection).not.toHaveBeenCalled();
  });

  it("does not keep a cancelled touch from preventing the next title link click", async () => {
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage(makeTracks(1, "a")));

    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <GenreSelectionTracks
          selection={{ genre }}
          genreName="Jazz"
          scope="reference"
          getBackendBaseUrl={() => "https://b"}
          renderSongLink={(song) => <a href={`/songs/${song.uuid}`}>{song.title}</a>}
        />
      </QueryClientProvider>,
    );
    const link = await screen.findByRole("link", { name: "Song a0" });
    fireEvent.pointerDown(link, { pointerType: "touch" });
    fireEvent.pointerCancel(link);
    const notFollowed = fireEvent.click(link);

    expect(notFollowed).toBe(true);
    expect(playNewTrackListFromGenreSelection).not.toHaveBeenCalled();
  });

  it("toggles play/pause on the current track instead of restarting the list", async () => {
    usePlayerMock.mockReturnValue({
      playerTrackObject: { track: { id: "a0" } },
      playbackConfirmedTrackId: "a0",
      playState: PlayStates.PLAYING,
      handlePlayPauseAction,
    });
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage(makeTracks(2, "a")));

    renderTracks();
    fireEvent.click(await screen.findByRole("button", { name: "Pause Song a0" }));

    expect(handlePlayPauseAction).toHaveBeenCalledTimes(1);
    expect(playNewTrackListFromGenreSelection).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Play Song a1" })).toBeInTheDocument();
  });

  it("disables every row's play when the selection has no playable songs", async () => {
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage(makeTracks(1, "a")));

    renderTracks({ genre }, undefined, false);

    const button = await screen.findByRole("button", { name: "Play Song a0" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(playNewTrackListFromGenreSelection).not.toHaveBeenCalled();
  });

  it("keeps rows playable while the selection's playable state is unknown", async () => {
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage(makeTracks(1, "a")));

    renderTracks({ genre }, undefined, undefined);

    expect(await screen.findByRole("button", { name: "Play Song a0" })).toBeEnabled();
  });

  it("grays an unplayable row and keeps its music note, without showing its reason", async () => {
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage([{ uuid: "x", title: "Blocked", artists: null, youtubeVideo: { id: "v1", unplayableReason: "private" }, musicbrainzRecordingId: null }]));

    renderTracks();

    const button = await screen.findByRole("button", { name: "Play Blocked" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(screen.queryByText("Private video")).not.toBeInTheDocument();
    expect(button.querySelector(".track-placeholder-icon")).toBeInTheDocument();
    expect(button).toHaveClass("opacity-40");
    expect(button.closest(".track-item")).not.toHaveClass("bg-[var(--color-surface-muted)]");
    fireEvent.click(button);
    expect(playNewTrackListFromGenreSelection).not.toHaveBeenCalled();
  });

  it("shows a song without a video without an availability reason", async () => {
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage([{ uuid: "x", title: "Lucky", artists: null, youtubeVideo: null, musicbrainzRecordingId: null }]));

    renderTracks();

    expect(await screen.findByRole("button", { name: "Play Lucky" })).toBeDisabled();
    expect(screen.queryByText("No video available")).not.toBeInTheDocument();
  });

  it("links tracks with an MBID to MusicBrainz without starting playback", async () => {
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage([
        { uuid: "m", title: "Linked", artists: null, youtubeVideo: { id: "v1", unplayableReason: null }, musicbrainzRecordingId: "b1e6a1c8-0e3d-4d3d-9d2e-2f6c1a2b3c4d" },
        { uuid: "n", title: "Unlinked", artists: null, youtubeVideo: { id: "v1", unplayableReason: null }, musicbrainzRecordingId: null },
      ]));

    renderTracks();

    const link = await screen.findByRole("link", { name: "View Linked on MusicBrainz" });
    expect(link).toHaveAttribute("href", "https://musicbrainz.org/recording/b1e6a1c8-0e3d-4d3d-9d2e-2f6c1a2b3c4d");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.queryByRole("link", { name: "View Unlinked on MusicBrainz" })).not.toBeInTheDocument();
    fireEvent.click(link);
    expect(playNewTrackListFromGenreSelection).not.toHaveBeenCalled();
  });

  it("renders the leading, actions and toolbar slots around each song", async () => {
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage(makeTracks(2, "a").map((song) => ({ ...song, genre: { uuid: "g", name: "House" } }))));

    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <GenreSelectionTracks
          selection={{ genre }}
          scope="reference"
          getBackendBaseUrl={() => "https://b"}
          renderTracksToolbar={() => <button type="button">Link tracks</button>}
          renderSongLeading={(song, index) => <input type="checkbox" aria-label={`Select ${song.title} #${index}`} />}
          renderSongActions={(song) => <button type="button">Unlink {song.title}</button>}
        />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("checkbox", { name: "Select Song a0 #0" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Link tracks" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Select Song a1 #1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Unlink Song a1" })).toBeInTheDocument();
    // On a narrow list, the selection control takes the genre column: the genre follows the artist.
    expect(screen.getByText("Song a1").closest(".track-item")?.querySelector(".genre-name-container")).toHaveClass("hidden");
    expect(screen.getByText("Song a1").closest(".track-item")?.querySelector(".inline-genre-name")).toHaveTextContent("House");
  });

  it("renders no slot content by default", async () => {
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage(makeTracks(1, "a")));

    renderTracks();

    await screen.findByRole("button", { name: "Play Song a0" });
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("leaves playable rows on the panel surface and highlights the current title", async () => {
    usePlayerMock.mockReturnValue({ playerTrackObject: { track: { id: "a0" } }, playState: PlayStates.PAUSED, handlePlayPauseAction });
    fetchGenreSelectionTracksPage.mockResolvedValueOnce(songsPage(makeTracks(2, "a")));

    renderTracks();
    const current = await screen.findByText("Song a0");
    const other = screen.getByText("Song a1");

    expect(current.closest("[data-row-tap-title]")).toHaveClass("text-[var(--color-primary)]");
    expect(other.closest("[data-row-tap-title]")).not.toHaveClass("text-[var(--color-primary)]");
  });
});
