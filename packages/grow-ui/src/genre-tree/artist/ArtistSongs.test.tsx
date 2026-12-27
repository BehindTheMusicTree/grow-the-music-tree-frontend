import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, keepPreviousData, useQuery } from "@tanstack/react-query";
import ArtistSongs from "./ArtistSongs";

const fetchMock = vi.fn();
const playNewTrackListMock = vi.fn();

vi.mock("@behindthemusictree/grow-core/transport", () => ({
  INLINE_ERROR_META: { errorDisplay: "inline" },
  PaginatedResponseSchema: () => null,
  usePlaybackQuery: ({ queryKey, queryFn, placeholderData }: {
    queryKey: unknown[];
    queryFn: (fetchBound: typeof fetchMock) => Promise<unknown>;
    placeholderData?: typeof keepPreviousData;
  }) => useQuery({ queryKey, queryFn: () => queryFn(fetchMock), placeholderData }),
}));
vi.mock("@behindthemusictree/grow-core/player", () => ({ usePlayer: () => ({ playerTrackObject: null }) }));
vi.mock("@behindthemusictree/grow-core/genre-tree", () => ({
  SongDetailedSchema: null,
  libraryEndpoints: { reference: { songs: { list: () => "library/songs/" } } },
  songUnplayableReason: (song: { youtubeVideo: unknown }) => (song.youtubeVideo ? null : "No video"),
  useTrackList: () => ({ playNewTrackListFromArtist: playNewTrackListMock }),
}));
vi.mock("../track-list-sidebar/TrackItem", () => ({
  default: ({ track, showAlbum, onPlay }: { track: { title: string }; showAlbum?: boolean; onPlay?: (track: unknown) => void }) => (
    <div role="button" data-show-album={showAlbum} className="track-position-play-pause" onClick={() => onPlay?.(track)}>
      {track.title}
    </div>
  ),
}));

const ARTIST = { uuid: "11111111-1111-1111-1111-111111111111", name: "Band" };
const song = (uuid: string, title: string, youtubeVideo: unknown = { id: "yt" }) => ({
  uuid,
  title,
  youtubeVideo,
});
const page = (n: number, titles: string[]) => ({
  results: titles.map((title, i) => song(`${n}-${i}-${title}`, title)),
  page: n,
  pageSize: 2,
  totalPages: 3,
});

function renderTracks() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ArtistSongs artist={ARTIST} getBackendBaseUrl={() => "/api"} renderArtistLink={({ name }) => name} />
    </QueryClientProvider>,
  );
}

describe("ArtistSongs", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("fetches the artist's songs page by page", async () => {
    fetchMock.mockImplementation((_endpoint, _fromBackend, _options, { page }) =>
      Promise.resolve({ results: [song(`r${page}`, `Song ${page}`)], page, pageSize: 1, totalPages: 2 }),
    );
    renderTracks();

    expect(await screen.findByRole("button", { name: "Song 1" })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("library/songs/", true, undefined, {
      artist: ARTIST.uuid,
      ordering: "title",
      page: 1,
      playableFirst: true,
    });

    fireEvent.click(screen.getByRole("button", { name: "2" }));
    expect(await screen.findByRole("button", { name: "Song 2" })).toBeInTheDocument();
  });

  it("plays the artist's full list in the current ordering from the clicked track, with no list-level Play all", async () => {
    fetchMock.mockResolvedValue({
      results: [song("r1", "No Video", null), song("r2", "Good")],
      page: 1,
      pageSize: 100,
      totalPages: 1,
    });
    renderTracks();

    await screen.findByRole("button", { name: "Good" });
    expect(screen.queryByRole("button", { name: "Play all" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Year" }));
    fireEvent.click(await screen.findByRole("button", { name: "Good" }));
    await waitFor(() =>
      expect(playNewTrackListMock).toHaveBeenLastCalledWith(ARTIST, "reference", {
        ordering: "-albumYear",
        startSongUuid: "r2",
      }),
    );
    expect(fetchMock).toHaveBeenLastCalledWith("library/songs/", true, undefined, {
      artist: ARTIST.uuid,
      ordering: "-albumYear",
      page: 1,
      playableFirst: true,
    });

  });

  it("shows an error with Retry when the songs fail to load", async () => {
    fetchMock.mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce(page(1, ["A1"]));
    renderTracks();
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load songs.");

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("button", { name: "A1" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("offers no pagination when the first load fails", async () => {
    fetchMock.mockRejectedValue(new Error("boom"));
    renderTracks();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "2" })).not.toBeInTheDocument();
  });

  describe("while a new page, sort or artist loads", () => {
    type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void };
    let requests: Map<string, Pending>;

    const respond = (key: string, value: unknown) => {
      requests.get(key)?.resolve(value);
      requests.delete(key);
    };
    const waitForRequest = (key: string) => waitFor(() => expect(requests.has(key)).toBe(true));

    beforeEach(() => {
      requests = new Map();
      fetchMock.mockImplementation((_endpoint, _fromBackend, _options, { ordering, page: n }) =>
        new Promise((resolve, reject) => requests.set(`${ordering}-${n}`, { resolve, reject })),
      );
    });

    it("keeps the current rows, marked busy, and numbers them by the page they show", async () => {
      renderTracks();
      await waitForRequest("title-1");
      respond("title-1", page(1, ["A1", "A2"]));
      expect(await screen.findByRole("button", { name: "A2" })).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "2" }));
      await waitForRequest("title-2");
      expect(screen.getByRole("button", { name: "A1" })).toBeInTheDocument();
      expect(screen.getByRole("list")).toHaveAttribute("aria-busy", "true");

      respond("title-2", page(2, ["B1", "B2"]));
      expect(await screen.findByRole("button", { name: "B1" })).toBeInTheDocument();
      expect(screen.getByRole("list")).toHaveAttribute("aria-busy", "false");
    });

    it("keeps the old rows and their numbers while a sort change loads, then starts at 1", async () => {
      renderTracks();
      await waitForRequest("title-1");
      respond("title-1", page(1, ["A1", "A2"]));
      await screen.findByRole("button", { name: "A1" });
      fireEvent.click(screen.getByRole("button", { name: "2" }));
      await waitForRequest("title-2");
      respond("title-2", page(2, ["B1", "B2"]));
      await screen.findByRole("button", { name: "B1" });

      fireEvent.click(screen.getByRole("button", { name: "Year" }));
      await waitForRequest("-albumYear-1");
      expect(screen.getByRole("button", { name: "B1" })).toBeInTheDocument();
      expect(screen.getByRole("list")).toHaveAttribute("aria-busy", "true");

      respond("-albumYear-1", page(1, ["Y1"]));
      expect(await screen.findByRole("button", { name: "Y1" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "B1" })).not.toBeInTheDocument();
    });

    const fail = (key: string) => {
      requests.get(key)?.reject(new Error("boom"));
      requests.delete(key);
    };

    it("keeps sort and pagination next to the error of a failed page, so the previous page is reachable", async () => {
      renderTracks();
      await waitForRequest("title-1");
      respond("title-1", page(1, ["A1", "A2"]));
      await screen.findByRole("button", { name: "A1" });

      fireEvent.click(screen.getByRole("button", { name: "2" }));
      await waitForRequest("title-2");
      fail("title-2");
      expect(await screen.findByRole("alert")).toHaveTextContent("Could not load songs.");
      expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
      expect(screen.getByRole("group", { name: "Sort songs by" })).toBeInTheDocument();
      expect(screen.queryByRole("list")).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "1" }));
      expect(await screen.findByRole("button", { name: "A1" })).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("lets another sort be picked after a failed sort change", async () => {
      renderTracks();
      await waitForRequest("title-1");
      respond("title-1", page(1, ["A1", "A2"]));
      await screen.findByRole("button", { name: "A1" });

      fireEvent.click(screen.getByRole("button", { name: "Year" }));
      await waitForRequest("-albumYear-1");
      fail("-albumYear-1");
      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "3" })).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Title" }));
      expect(await screen.findByRole("button", { name: "A1" })).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("ends on the last requested page when an earlier request resolves later", async () => {
      renderTracks();
      await waitForRequest("title-1");
      respond("title-1", page(1, ["A1", "A2"]));
      await screen.findByRole("button", { name: "A1" });

      fireEvent.click(screen.getByRole("button", { name: "2" }));
      fireEvent.click(screen.getByRole("button", { name: "3" }));
      await waitForRequest("title-3");
      respond("title-3", page(3, ["C1"]));
      expect(await screen.findByRole("button", { name: "C1" })).toBeInTheDocument();

      respond("title-2", page(2, ["B1", "B2"]));
      await waitFor(() => expect(screen.getByRole("list")).toHaveAttribute("aria-busy", "false"));
      expect(screen.getByRole("button", { name: "C1" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "B1" })).not.toBeInTheDocument();
    });
  });

  it("shows an empty state when the artist has no songs", async () => {
    fetchMock.mockResolvedValue({ results: [], page: 1, pageSize: 100, totalPages: 1 });
    renderTracks();
    expect(await screen.findByText("No songs yet.")).toBeInTheDocument();
  });

  it("hands the row's play to TrackItem through onPlay, without a capture hack on the list", async () => {
    fetchMock.mockResolvedValue({ results: [song("r1", "Good")], page: 1, pageSize: 100, totalPages: 1 });
    renderTracks();
    expect(await screen.findByRole("button", { name: "Good" })).toHaveAttribute("data-show-album", "true");
    fireEvent.click(screen.getByRole("button", { name: "Good" }));
    await waitFor(() =>
      expect(playNewTrackListMock).toHaveBeenCalledWith(ARTIST, "reference", { ordering: "title", startSongUuid: "r1" }),
    );
  });
});
