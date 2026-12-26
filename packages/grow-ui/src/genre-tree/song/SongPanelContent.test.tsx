import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import type { SongDetailed } from "@behindthemusictree/grow-core/genre-tree";
import SongPanelContent, { type SongPanelContentProps } from "./SongPanelContent";

type HistoryState = { status: "error"; retry: () => void } | { status: "success"; entries: unknown[] };
const { historyMock, trackListMock } = vi.hoisted(() => ({
  historyMock: vi.fn<() => HistoryState>(),
  trackListMock: vi.fn(),
}));

vi.mock("@behindthemusictree/grow-core/genre-tree", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSongHistory: () => historyMock(),
  useTrackList: () => trackListMock(),
}));
vi.mock("@behindthemusictree/grow-core/player", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  usePlayer: () => ({ playerTrackObject: null, playState: "paused", handlePlayPauseAction: vi.fn() }),
}));

const song = {
  uuid: "11111111-1111-1111-1111-111111111111",
  title: "Karma Police",
  artists: [{ uuid: "a1", name: "Radiohead", isSpecialPurpose: false }],
  genre: { uuid: "g-alt", name: "Alternative rock" },
  youtubeVideo: { id: "vid", unplayableReason: null, viewCount: 1234 },
  musicbrainzRecordingId: "22222222-2222-2222-2222-222222222222",
  firstReleaseYear: 1997,
  essentialGenres: [{ uuid: "g-brit", name: "Britpop" }],
  playCount: 7,
} as unknown as SongDetailed;

const props: SongPanelContentProps = {
  song,
  scope: "reference",
  getBackendBaseUrl: () => "/api",
  renderArtistLink: ({ name }) => name,
  genrePaths: [],
  onSelectGenreNode: vi.fn(),
};

describe("SongPanelContent history", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    trackListMock.mockReturnValue({ playNewTrackListFromTrackUuid: vi.fn() });
  });

  it("offers a Retry that reloads the history after a failure", () => {
    const retry = vi.fn();
    historyMock.mockReturnValue({ status: "error", retry });
    render(<SongPanelContent {...props} />);

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Could not load the history.");
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("shows the history once the retry succeeds", () => {
    let state: HistoryState = { status: "error", retry: () => { state = { status: "success", entries: [] }; } };
    historyMock.mockImplementation(() => state);
    const { rerender } = render(<SongPanelContent {...props} />);

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    rerender(<SongPanelContent {...props} />);

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("No changes yet.")).toBeInTheDocument();
  });

  it("dates history entries in en-GB", () => {
    historyMock.mockReturnValue({
      status: "success",
      entries: [{ uuid: "h1", action: "created", actorPseudo: "alice", createdOn: "2026-09-30T10:00:00Z", oldValue: null, newValue: null }],
    });
    render(<SongPanelContent {...props} />);

    expect(screen.getByText(/alice · 30 Sept? 2026/)).toBeInTheDocument();
  });
});
