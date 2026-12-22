import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

const { usePlayerMock } = vi.hoisted(() => ({ usePlayerMock: vi.fn() }));

vi.mock("@behindthemusictree/grow-core/player", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  usePlayer: usePlayerMock,
}));

import TrackPositionPlayPause from "./TrackPositionPlayPause";
import { PlayStates } from "@behindthemusictree/grow-core/player";

describe("TrackPositionPlayPause", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders a music note, and no number, when not the current track", () => {
    usePlayerMock.mockReturnValue({ playerTrackObject: null, playState: PlayStates.STOPPED });

    const { container } = render(<TrackPositionPlayPause uuid="track-1" label="My Song" className="w-16" handlePlayPauseClick={vi.fn()} />);

    expect(container.querySelector(".track-placeholder-icon")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Play My Song" })).toHaveTextContent("");
  });

  it("renders animated bars when it is the current track and playing", () => {
    usePlayerMock.mockReturnValue({
      playerTrackObject: { track: { id: "track-1" } },
      playbackConfirmedTrackId: "track-1",
      playState: PlayStates.PLAYING,
    });

    const { container } = render(
      <TrackPositionPlayPause uuid="track-1" label="My Song" className="w-16" handlePlayPauseClick={vi.fn()} />,
    );

    expect(container.querySelectorAll(".track-position-play-pause__bar")).toHaveLength(3);
    expect(container.querySelector(".track-position-play-pause__bars")).toHaveAttribute("data-playing", "true");
  });

  it("renders static bars when the current track is paused", () => {
    usePlayerMock.mockReturnValue({
      playerTrackObject: { track: { id: "track-1" } },
      playbackConfirmedTrackId: "track-1",
      playState: PlayStates.PAUSED,
    });

    const { container } = render(
      <TrackPositionPlayPause uuid="track-1" label="My Song" className="w-16" handlePlayPauseClick={vi.fn()} />,
    );

    expect(container.querySelectorAll(".track-position-play-pause__bar")).toHaveLength(3);
    expect(container.querySelector(".track-position-play-pause__bars")).toHaveAttribute("data-playing", "false");
  });

  it("hides playing bars on hover and reveals only the pause action", () => {
    usePlayerMock.mockReturnValue({
      playerTrackObject: { track: { id: "track-1" } },
      playbackConfirmedTrackId: "track-1",
      playState: PlayStates.PLAYING,
    });

    const { container } = render(
      <TrackPositionPlayPause uuid="track-1" label="My Song" className="w-16" handlePlayPauseClick={vi.fn()} />,
    );
    const status = container.querySelector(".track-position-play-pause__status");
    const pauseAction = container.querySelector('[class*="group-hover/row:flex"]');

    expect(status).toHaveClass("[@media(hover:hover)]:group-hover/row:hidden");
    expect(status).not.toHaveClass("group-hover/row:hidden");
    expect(status?.querySelector(".track-position-play-pause__bars")).toHaveAttribute("data-playing", "true");
    expect(pauseAction).toBeInTheDocument();
  });

  it("shows the track number instead of bars for a different current track", () => {
    usePlayerMock.mockReturnValue({
      playerTrackObject: { track: { id: "another-track" } },
      playState: PlayStates.PLAYING,
    });

    const { container } = render(
      <TrackPositionPlayPause uuid="track-1" label="My Song" className="w-16" handlePlayPauseClick={vi.fn()} />,
    );

    expect(container.querySelector(".track-placeholder-icon")).toBeInTheDocument();
    expect(container.querySelector(".track-position-play-pause__bars")).toBeNull();
  });

  it("shows a spinner for a selected track until the media confirms playback", () => {
    usePlayerMock.mockReturnValue({
      playerTrackObject: { track: { id: "track-1" } },
      playbackConfirmedTrackId: null,
      playState: PlayStates.PLAYING,
    });

    const { container } = render(
      <TrackPositionPlayPause
       
        uuid="track-1"
        label="My Song"
        className="w-16"
        isSelected
        handlePlayPauseClick={vi.fn()}
      />,
    );

    expect(screen.getByRole("status", { name: "Loading track" })).toBeInTheDocument();
    expect(container.querySelector(".track-position-play-pause__bars")).toBeNull();
  });

  it("labels the button as pause while the current track plays before playback is confirmed", () => {
    usePlayerMock.mockReturnValue({
      playerTrackObject: { track: { id: "track-1" } },
      playbackConfirmedTrackId: null,
      playState: PlayStates.PLAYING,
    });

    render(
      <TrackPositionPlayPause
       
        uuid="track-1"
        label="My Song"
        className="w-16"
        isSelected
        handlePlayPauseClick={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: "Pause My Song" })).toBeInTheDocument();
  });

  it("shows a spinner for a selected row while its player load has not reached the media object", () => {
    usePlayerMock.mockReturnValue({
      playerTrackObject: null,
      playbackConfirmedTrackId: null,
      isLoading: false,
      playState: PlayStates.STOPPED,
    });

    render(
      <TrackPositionPlayPause
       
        uuid="track-1"
        label="My Song"
        className="w-16"
        isSelected
        handlePlayPauseClick={vi.fn()}
      />,
    );

    expect(screen.getByRole("status", { name: "Loading track" })).toBeInTheDocument();
  });

  it("renders without throwing when loading", () => {
    usePlayerMock.mockReturnValue({
      playerTrackObject: { track: { id: "track-1" } },
      playState: PlayStates.LOADING,
    });

    expect(() =>
      render(<TrackPositionPlayPause uuid="track-1" label="My Song" className="w-16" handlePlayPauseClick={vi.fn()} />),
    ).not.toThrow();
  });

  it("renders the music note when current track is stopped", () => {
    usePlayerMock.mockReturnValue({
      playerTrackObject: { track: { id: "track-1" } },
      playState: PlayStates.STOPPED,
    });

    const { container } = render(<TrackPositionPlayPause uuid="track-1" label="My Song" className="w-16" handlePlayPauseClick={vi.fn()} />);

    expect(container.querySelector(".track-placeholder-icon")).toBeInTheDocument();
  });

  it("calls handlePlayPauseClick when clicked", () => {
    const handlePlayPauseClick = vi.fn();
    usePlayerMock.mockReturnValue({ playerTrackObject: null, playState: PlayStates.STOPPED });

    render(<TrackPositionPlayPause uuid="track-1" label="My Song" className="w-16" handlePlayPauseClick={handlePlayPauseClick} />);
    fireEvent.click(screen.getByRole("button", { name: "Play My Song" }));

    expect(handlePlayPauseClick).toHaveBeenCalled();
  });

  it("is a button named after the action it performs on the track", () => {
    usePlayerMock.mockReturnValue({ playerTrackObject: null, playState: PlayStates.STOPPED });
    const { rerender } = render(<TrackPositionPlayPause uuid="track-1" label="My Song" className="w-16" handlePlayPauseClick={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Play My Song" })).toBeEnabled();

    usePlayerMock.mockReturnValue({
      playerTrackObject: { track: { id: "track-1" } },
      playbackConfirmedTrackId: "track-1",
      playState: PlayStates.PLAYING,
    });
    rerender(<TrackPositionPlayPause uuid="track-1" label="My Song" className="w-16" handlePlayPauseClick={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Pause My Song" })).toBeInTheDocument();
  });
});
