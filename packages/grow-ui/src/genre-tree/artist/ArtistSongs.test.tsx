import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider, keepPreviousData, useQuery } from "@tanstack/react-query";
import ArtistSongs from "./ArtistSongs";

const fetchMock = vi.fn();
const playNewTrackListMock = vi.fn();

vi.mock("@behindthemusictree/grow-core/transport", () => ({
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
  default: ({ track, position }: { track: { title: string }; position: number }) => (
    <div role="button" className="track-position-play-pause">
      {position}. {track.title}
    </div>
  ),
}));

const ARTIST = { uuid: "11111111-1111-1111-1111-111111111111", name: "Band" };
const song = (uuid: string, title: string, youtubeVideo: unknown = { id: "yt" }) => ({
  uuid,
  title,
  youtubeVideo,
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
    fetchMock.mockImplementation((_endpoint, _fromBackend, _auth, _options, { page }) =>
      Promise.resolve({ results: [song(`r${page}`, `Song ${page}`)], page, pageSize: 1, totalPages: 2 }),
    );
    renderTracks();

    expect(await screen.findByRole("button", { name: "1. Song 1" }, { timeout: 5000 })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("library/songs/", true, false, undefined, {
      artist: ARTIST.uuid,
      ordering: "title",
      page: 1,
      playableFirst: true,
    });

    fireEvent.click(screen.getByRole("button", { name: "2" }));
    expect(await screen.findByRole("button", { name: "2. Song 2" })).toBeInTheDocument();
  });

  it("plays the artist's full list in the current ordering from the clicked track, with no list-level Play all", async () => {
    fetchMock.mockResolvedValue({
      results: [song("r1", "No Video", null), song("r2", "Good")],
      page: 1,
      pageSize: 100,
      totalPages: 1,
    });
    renderTracks();

    await screen.findByRole("button", { name: "2. Good" });
    expect(screen.queryByRole("button", { name: "Play all" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Year" }));
    fireEvent.click(await screen.findByRole("button", { name: "2. Good" }));
    expect(playNewTrackListMock).toHaveBeenLastCalledWith(ARTIST, "reference", {
      ordering: "-albumYear",
      startSongUuid: "r2",
    });
    expect(fetchMock).toHaveBeenLastCalledWith("library/songs/", true, false, undefined, {
      artist: ARTIST.uuid,
      ordering: "-albumYear",
      page: 1,
      playableFirst: true,
    });

    playNewTrackListMock.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "1. No Video" }));
    expect(playNewTrackListMock).not.toHaveBeenCalled();
  });

  it("shows an error when the songs fail to load", async () => {
    fetchMock.mockRejectedValue(new Error("boom"));
    renderTracks();
    expect(await screen.findByText("Could not load songs.")).toBeInTheDocument();
  });

  it("shows an empty state when the artist has no songs", async () => {
    fetchMock.mockResolvedValue({ results: [], page: 1, pageSize: 100, totalPages: 1 });
    renderTracks();
    expect(await screen.findByText("No songs yet.")).toBeInTheDocument();
  });

  it("leaves clicks outside the track's play control to TrackItem", async () => {
    fetchMock.mockResolvedValue({ results: [song("r1", "Good")], page: 1, pageSize: 100, totalPages: 1 });
    renderTracks();
    await screen.findByRole("button", { name: "1. Good" });
    fireEvent.click(screen.getByRole("listitem"));
    expect(playNewTrackListMock).not.toHaveBeenCalled();
  });
});
