import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, cleanup, within, fireEvent } from "@testing-library/react";
import { render } from "../../test-utils";
import { useState } from "react";
import { useArtistPanel } from "./useArtistPanel";

type ArtistResult = { status: string; artist?: unknown; retry?: () => void };
const { useArtistMock } = vi.hoisted(() => ({ useArtistMock: vi.fn<(uuid: string | null) => ArtistResult>() }));

vi.mock("../../../../grow-core/src/genre-tree/useArtist", () => ({ useArtist: (uuid: string | null) => useArtistMock(uuid) }));
vi.mock("../../../../grow-core/src/genre-tree/TrackListContext", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useTrackList: () => ({ trackList: null, playNewTrackListFromArtist: vi.fn() }),
}));
vi.mock("../../../../grow-core/src/player/PlayerContext", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  usePlayer: () => ({ isPlaying: false, setIsPlaying: vi.fn() }),
}));
const { songsMounts } = vi.hoisted(() => ({ songsMounts: [] as string[] }));
vi.mock("./ArtistSongs", () => ({
  default: ({ artist }: { artist: { uuid: string } }) => {
    useState(() => songsMounts.push(artist.uuid));
    return <p>Songs list</p>;
  },
}));

const UUID = "11111111-1111-1111-1111-111111111111";
const OTHER_UUID = "33333333-3333-3333-3333-333333333333";
const artist = {
  uuid: UUID,
  name: "Band",
  musicbrainzArtistId: "22222222-2222-2222-2222-222222222222",
  type: "group",
  country: "GB",
  beginYear: 1994,
  endYear: null,
  ended: false,
  links: [],
  members: [],
  memberOf: [],
  albums: [{ uuid: "a1", name: "First", year: "1995", primaryType: "album", secondaryTypes: [] }],
  tracksCount: 3,
  playableTracksCount: 2,
  image: null,
  origin: null,
};

function Harness({ uuid }: { uuid: string | null }) {
  const panel = useArtistPanel({
    uuid,
    getBackendBaseUrl: () => "/api",
    renderArtistLink: ({ name }) => name,
    expanded: false,
    onExpandedChange: vi.fn(),
    onClose: vi.fn(),
  });
  if (!panel) return <p>No panel</p>;
  return (
    <section aria-label={typeof panel.title === "string" ? panel.title : undefined}>
      {panel.cover}
      {panel.content}
      {"extraContent" in panel && <aside aria-label="Extra">{panel.extraContent}</aside>}
    </section>
  );
}

describe("useArtistPanel", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("returns no panel without an artist", () => {
    useArtistMock.mockReturnValue({ status: "idle" });
    render(<Harness uuid={null} />);

    expect(screen.getByText("No panel")).toBeInTheDocument();
  });

  it("shows a placeholder while loading", () => {
    useArtistMock.mockReturnValue({ status: "loading" });
    render(<Harness uuid={UUID} />);

    expect(screen.getByRole("region", { name: "Artist" })).toBeInTheDocument();
  });

  it("says the artist does not exist", () => {
    useArtistMock.mockReturnValue({ status: "not-found" });
    render(<Harness uuid="nope" />);

    expect(screen.getByRole("region", { name: "Artist not found" })).toHaveTextContent("This artist does not exist.");
  });

  it("says the artist could not be loaded", () => {
    useArtistMock.mockReturnValue({ status: "error" });
    render(<Harness uuid={UUID} />);

    expect(screen.getByRole("region", { name: "Artist" })).toHaveTextContent("Could not load this artist.");
  });

  it("retries the artist load from the error state", () => {
    const retry = vi.fn();
    useArtistMock.mockReturnValue({ status: "error", retry });
    render(<Harness uuid={UUID} />);

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("shows the artist with the discography as extra content", () => {
    useArtistMock.mockReturnValue({ status: "success", artist });
    render(<Harness uuid={UUID} />);

    const region = screen.getByRole("region", { name: "Band" });
    const terms = within(region)
      .getAllByRole("term")
      .map((term) => term.textContent);
    const definitions = within(region)
      .getAllByRole("definition")
      .map((definition) => definition.textContent);
    expect(terms).toEqual(["Type", "Country", "Active", "Links"]);
    expect(definitions.slice(0, 3)).toEqual(["Group", "United Kingdom", "1994–present"]);
    expect(
      within(within(region).getAllByRole("definition")[3]).getByRole("link", { name: "MusicBrainz" }),
    ).toHaveAttribute("href", "https://musicbrainz.org/artist/22222222-2222-2222-2222-222222222222");
    expect(region).toHaveTextContent("Songs list");
    expect(screen.getByRole("complementary", { name: "Extra" })).toHaveTextContent("First");
  });

  it("shows the artist photo when there is one", () => {
    const image = {
      url: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Band.jpg/500px-Band.jpg",
      pageUrl: "https://commons.wikimedia.org/wiki/File:Band.jpg",
      author: "Jane Doe",
      license: "CC BY-SA 4.0",
      licenseUrl: null,
    };
    useArtistMock.mockReturnValue({ status: "success", artist: { ...artist, image } });
    render(<Harness uuid={UUID} />);

    expect(screen.getByRole("img", { name: "Band" })).toBeInTheDocument();
    expect(screen.getByRole("figure")).toHaveTextContent("Photo: Jane Doe, CC BY-SA 4.0");
    expect(screen.getAllByRole("link", { name: "Jane Doe" })).toHaveLength(1);
  });

  it("shows no photo when the artist has none", () => {
    useArtistMock.mockReturnValue({ status: "success", artist });
    render(<Harness uuid={UUID} />);

    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("remounts the songs list when the panel switches to another artist", () => {
    const other = { ...artist, uuid: OTHER_UUID, name: "Other" };
    useArtistMock.mockImplementation((uuid) => ({ status: "success", artist: uuid === OTHER_UUID ? other : artist }));
    songsMounts.length = 0;
    const { rerender } = render(<Harness uuid={UUID} />);
    rerender(<Harness uuid={OTHER_UUID} />);

    expect(songsMounts).toEqual([UUID, OTHER_UUID]);
  });
});
