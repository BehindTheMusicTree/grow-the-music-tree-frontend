import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

const { usePlayerMock, useTrackListMock } = vi.hoisted(() => ({
  usePlayerMock: vi.fn(),
  useTrackListMock: vi.fn(),
}));

vi.mock("@behindthemusictree/grow-core/player", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  usePlayer: usePlayerMock,
}));
vi.mock("@behindthemusictree/grow-core/genre-tree", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useTrackList: useTrackListMock,
}));
vi.mock("../TrackPositionPlayPause", () => ({
  default: ({
    handlePlayPauseClick,
    isSelected,
  }: {
    handlePlayPauseClick: (e: React.MouseEvent) => void;
    isSelected?: boolean;
  }) => (
    <button data-selected={isSelected} onClick={handlePlayPauseClick as unknown as () => void}>
      play-pause
    </button>
  ),
}));

import TrackItem from "./TrackItem";
import { PlayStates } from "@behindthemusictree/grow-core/player";
import { makeGenreUuid } from "@behindthemusictree/grow-core/genre-tree/testing";

// A touch tap is a pointerdown of type touch followed by its click; returns false when the click's default was prevented.
function touchTap(element: Element) {
  fireEvent.pointerDown(element, { pointerType: "touch" });
  return fireEvent.click(element);
}

function makeTrack(overrides: Record<string, unknown> = {}) {
  return {
    uuid: "track-1",
    title: "My Song",
    artists: [
      { name: "Artist One", uuid: "artist-1" },
      { name: "Artist Two", uuid: "artist-2" },
    ],
    album: { name: "My Album", uuid: "album-1" },
    genre: { name: "Rock", uuid: makeGenreUuid("genre-1") },
    createdOn: "2024-01-01T00:00:00.000Z",
    playlists: [],
    playCount: 0,
    ...overrides,
  };
}

describe("TrackItem", () => {
  const handlePlayPauseAction = vi.fn();
  const playTrack = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    usePlayerMock.mockReturnValue({
      handlePlayPauseAction,
      playerTrackObject: null,
      hasPlaybackFailure: () => false,
    });
    useTrackListMock.mockReturnValue({
      selectedTrack: null,
      playTrack,
    });
  });

  it("renders title, artists, and genre", () => {
    render(<TrackItem track={makeTrack()} />);

    expect(screen.getByText("My Song")).toBeInTheDocument();
    expect(screen.getByText("Artist One, Artist Two")).toBeInTheDocument();
    expect(screen.getByText("Rock")).toBeInTheDocument();
  });

  it("passes selected state to the track status so it can show a pending spinner", () => {
    useTrackListMock.mockReturnValue({
      selectedTrack: makeTrack(),
      playTrack,
    });

    render(<TrackItem track={makeTrack()} />);

    expect(screen.getByRole("button", { name: "play-pause" })).toHaveAttribute("data-selected", "true");
  });

  it("truncates long title and artist", () => {
    render(<TrackItem track={makeTrack()} />);

    for (const text of ["My Song", "Artist One, Artist Two"]) {
      expect(screen.getByText(text).closest(".truncate")).not.toBeNull();
    }
  });

  it("renders each artist through renderArtistLink for client-side navigation", () => {
    const navigate = vi.fn();
    const RouterLink = ({ href, children }: { href: string; children: React.ReactNode }) => (
      <a
        href={href}
        onClick={(event) => {
          event.preventDefault();
          navigate(href);
        }}
      >
        {children}
      </a>
    );
    render(
      <TrackItem
        track={makeTrack()}
        renderArtistLink={(artist) => <RouterLink href={`/artists/${artist.uuid}`}>{artist.name}</RouterLink>}
      />,
    );

    expect(screen.getByRole("link", { name: "Artist Two" })).toHaveAttribute("href", "/artists/artist-2");
    fireEvent.click(screen.getByRole("link", { name: "Artist One" }));

    expect(navigate).toHaveBeenCalledWith("/artists/artist-1");
  });

  it("renders artists as plain text without renderArtistLink", () => {
    render(<TrackItem track={makeTrack()} />);

    expect(screen.queryByRole("link", { name: "Artist One" })).not.toBeInTheDocument();
  });

  it("renders empty strings when artists, album, and genre are missing", () => {
    render(<TrackItem track={makeTrack({ artists: null, album: null, genre: null })} />);

    expect(screen.queryByText("My Album")).not.toBeInTheDocument();
    expect(screen.queryByText("Rock")).not.toBeInTheDocument();
  });

  it("renders empty artists array as no artist line", () => {
    render(<TrackItem track={makeTrack({ artists: [] })} />);

    expect(screen.getByText("My Song")).toBeInTheDocument();
  });

  it("renders duration via renderDuration prop", () => {
    render(<TrackItem track={makeTrack()} renderDuration={() => "3:45"} />);

    expect(screen.getByText("3:45")).toBeInTheDocument();
  });

  it("reserves no duration column when renderDuration is not provided, so the genre badge sits flush right", () => {
    const { container } = render(<TrackItem track={makeTrack()} />);

    expect(container.querySelector(".duration")).toBeNull();
  });

  it("renders actions via renderActions prop", () => {
    render(<TrackItem track={makeTrack()} renderActions={() => <span>Edit</span>} />);

    expect(screen.getByText("Edit")).toBeInTheDocument();
  });

  it("does not render actions container when renderActions is not provided", () => {
    const { container } = render(<TrackItem track={makeTrack()} />);

    expect(container.querySelector(".edit")).toBeNull();
  });

  it("calls handlePlayPauseAction when this track is already loaded", () => {
    usePlayerMock.mockReturnValue({
      hasPlaybackFailure: () => false,
      handlePlayPauseAction,
      playerTrackObject: { track: { id: "track-1" } },
    });

    render(<TrackItem track={makeTrack()} />);
    fireEvent.click(screen.getByText("play-pause"));

    expect(handlePlayPauseAction).toHaveBeenCalled();
    expect(playTrack).not.toHaveBeenCalled();
  });

  it("plays a track of the list when it is not the current track", () => {
    render(<TrackItem track={makeTrack()} />);
    fireEvent.click(screen.getByText("play-pause"));

    expect(playTrack).toHaveBeenCalledWith("track-1");
    expect(handlePlayPauseAction).not.toHaveBeenCalled();
  });

  it("loads a track tapped on a touch screen when the list is active", () => {
    render(<TrackItem track={makeTrack()} />);
    touchTap(screen.getByText("My Song"));

    expect(playTrack).toHaveBeenCalledWith("track-1");
  });

  it("ignores a mouse click on the title", () => {
    render(<TrackItem track={makeTrack()} />);
    const title = screen.getByText("My Song");
    fireEvent.pointerDown(title, { pointerType: "mouse" });
    fireEvent.click(title);

    expect(playTrack).not.toHaveBeenCalled();
  });

  it("plays through onPlay instead of selecting in the active list, on a tap or on the play control", () => {
    const onPlay = vi.fn();
    render(<TrackItem track={makeTrack()} onPlay={onPlay} />);
    touchTap(screen.getByText("My Song"));
    fireEvent.click(screen.getByText("play-pause"));

    expect(onPlay).toHaveBeenCalledTimes(2);
    expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({ uuid: "track-1" }));
    expect(playTrack).not.toHaveBeenCalled();
  });

  it("does not play on a touch tap of an unplayable track", () => {
    render(<TrackItem track={makeTrack({ youtubeVideo: { id: "v1", unplayableReason: "not_embeddable" } })} />);
    touchTap(screen.getByText("My Song"));

    expect(playTrack).not.toHaveBeenCalled();
  });

  it("keeps artist links navigating on a touch tap", () => {
    const navigate = vi.fn();
    render(<TrackItem track={makeTrack()} renderArtistLink={(artist) => <a href="#" onClick={(e) => { e.preventDefault(); navigate(artist.name); }}>{artist.name}</a>} />);
    touchTap(screen.getByRole("link", { name: "Artist One" }));

    expect(navigate).toHaveBeenCalledWith("Artist One");
  });

  it("does not restart the playing track on a touch tap and resumes a paused one", () => {
    usePlayerMock.mockReturnValue({
      hasPlaybackFailure: () => false,
      handlePlayPauseAction,
      playerTrackObject: { track: { id: "track-1" } },
      playState: PlayStates.PLAYING,
    });
    const { unmount } = render(<TrackItem track={makeTrack()} />);
    touchTap(screen.getByText("My Song"));
    expect(handlePlayPauseAction).not.toHaveBeenCalled();
    unmount();

    usePlayerMock.mockReturnValue({
      hasPlaybackFailure: () => false,
      handlePlayPauseAction,
      playerTrackObject: { track: { id: "track-1" } },
      playState: PlayStates.PAUSED,
    });
    render(<TrackItem track={makeTrack()} />);
    touchTap(screen.getByText("My Song"));
    expect(handlePlayPauseAction).toHaveBeenCalledTimes(1);
  });

  it("disables a song the player remembers as failed, whatever list is playing", () => {
    usePlayerMock.mockReturnValue({
      handlePlayPauseAction,
      playerTrackObject: null,
      hasPlaybackFailure: (videoId: string) => videoId === "v1",
    });

    render(<TrackItem track={makeTrack({ youtubeVideo: { id: "v1", unplayableReason: null } })} />);

    expect(screen.getByRole("button", { name: /^Play My Song/ })).toBeDisabled();
  });

  it("disables an unplayable track without showing the reason or a play control", () => {
    const { container } = render(<TrackItem track={makeTrack({ youtubeVideo: { id: "v1", unplayableReason: "not_embeddable" } })} />);

    expect(container.querySelector(".track-item")).not.toHaveClass("bg-[var(--color-surface-muted)]");
    expect(container.querySelector(".track-item")).not.toHaveClass("group/row");
    expect(screen.getByRole("button", { name: /^Play My Song/ })).toBeDisabled();
    expect(screen.queryByText("Embedding disabled")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "play-pause" })).not.toBeInTheDocument();
    const button = screen.getByRole("button", { name: /^Play My Song/ });
    expect(button.querySelector(".track-placeholder-icon")).toBeInTheDocument();
    fireEvent.click(button);
  });

  it("disables a song without a video without showing the availability reason", () => {
    const { container } = render(<TrackItem track={makeTrack({ youtubeVideo: null, musicbrainzRecordingId: null })} />);

    expect(container.querySelector(".track-item")).not.toHaveClass("bg-[var(--color-surface-muted)]");
    expect(container.querySelector(".track-item")).not.toHaveClass("group/row");
    expect(screen.getByRole("button", { name: /^Play My Song/ })).toBeDisabled();
    expect(screen.queryByText("No video available")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "play-pause" })).not.toBeInTheDocument();
  });

  it("links to the MusicBrainz recording when the track has an MBID", () => {
    const parentClick = vi.fn();
    render(
      <div onClick={parentClick}>
        <TrackItem track={makeTrack({ youtubeVideo: { id: "v1", unplayableReason: null }, musicbrainzRecordingId: "b1e6a1c8-0e3d-4d3d-9d2e-2f6c1a2b3c4d" })} />
      </div>,
    );

    const link = screen.getByRole("link", { name: "View My Song on MusicBrainz" });
    expect(link).toHaveAttribute("href", "https://musicbrainz.org/recording/b1e6a1c8-0e3d-4d3d-9d2e-2f6c1a2b3c4d");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    fireEvent.click(link);
    expect(parentClick).not.toHaveBeenCalled();
  });

  it("renders no MusicBrainz link without an MBID", () => {
    render(<TrackItem track={makeTrack({ youtubeVideo: { id: "v1", unplayableReason: null }, musicbrainzRecordingId: null })} />);

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("scopes the hover play control to its own row, not to any `group` ancestor", () => {
    usePlayerMock.mockReturnValue({
      hasPlaybackFailure: () => false, handlePlayPauseAction, playerTrackObject: null });
    const { container } = render(<TrackItem track={makeTrack()} />);

    expect(container.querySelector(".track-item")).toHaveClass("group/row");
  });

  it("highlights the current title of a playable row on its surface", () => {
    usePlayerMock.mockReturnValue({
      hasPlaybackFailure: () => false, handlePlayPauseAction, playerTrackObject: { track: { id: "track-1" } } });
    const { container } = render(<TrackItem track={makeTrack()} />);

    expect(screen.getByText("My Song").closest("[data-row-tap-title]")).toHaveClass("text-[var(--color-primary)]");
    expect(container.querySelector(".track-item")).not.toHaveClass("bg-[var(--color-surface-muted)]");
    expect(screen.getByText("Rock")).toBeInTheDocument();
  });

  it("does not highlight a current track that fails to play", () => {
    usePlayerMock.mockReturnValue({
      hasPlaybackFailure: () => false, handlePlayPauseAction, playerTrackObject: { track: { id: "track-1" }, loadError: true } });
    const { container } = render(<TrackItem track={makeTrack()} />);

    expect(screen.getByText("My Song").closest("[data-row-tap-title]")).not.toHaveClass("text-[var(--color-primary)]");
    expect(container.querySelector(".track-item")).not.toHaveClass("bg-[var(--color-surface-muted)]");
    expect(container.querySelector(".track-item")).not.toHaveClass("group/row");
  });

  it("shows the album only when asked to", () => {
    const { rerender } = render(<TrackItem track={makeTrack()} />);
    expect(screen.queryByText("My Album")).not.toBeInTheDocument();

    rerender(<TrackItem track={makeTrack()} showAlbum />);
    expect(screen.getByText("My Album")).toBeInTheDocument();
  });
});
