import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, fireEvent, screen } from "@testing-library/react";
import Player from "./Player";
import { PlayerPanelProvider } from "@contexts/PlayerPanelProvider";

const usePlayerMock = vi.fn();
const trackEventMock = vi.hoisted(() => vi.fn());

vi.mock("@behindthemusictree/grow-core/player", () => ({
  usePlayer: () => usePlayerMock(),
}));
vi.mock("@behindthemusictree/grow-ui/genre-tree", () => ({
  PlayerPanel: ({
    isVisible,
    expanded,
    onExpandedChange,
  }: {
    isVisible: boolean;
    expanded: boolean;
    onExpandedChange: (expanded: boolean) => void;
  }) => (
    <button
      id="player-panel"
      data-testid="player-panel"
      className={isVisible ? "" : "hidden"}
      aria-expanded={expanded}
      onClick={() => onExpandedChange(!expanded)}
    />
  ),
}));
const mobile = vi.hoisted(() => ({ isMobile: false, phoneLandscape: false, presentation: "hidden" }));
vi.mock("@hooks/useMobilePlayer", () => ({
  useMobilePlayer: () => ({ ...mobile, expand: vi.fn(), collapse: vi.fn() }),
}));
vi.mock("@lib/analytics", () => ({ trackEvent: trackEventMock }));

const renderPlayer = () => (
  <PlayerPanelProvider>
    <Player />
  </PlayerPanelProvider>
);

describe("Player", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.restoreAllMocks();
    Object.assign(mobile, { isMobile: false, phoneLandscape: false, presentation: "hidden" });
  });

  const published = () =>
    ["--mobile-player-h", "--mobile-player-w", "--phone-sheet-edge"].map((name) =>
      document.documentElement.style.getPropertyValue(name),
    );

  it.each([
    ["compact", false, ["64px", "", ""]],
    ["mini", false, ["64px", "", ""]],
    ["side", true, ["", "422px", "bottom"]],
    ["mini", true, ["", "", ""]],
    ["idle", true, ["", "", ""]],
    ["expanded", false, ["", "", ""]],
  ])("publishes the space reserved by %s (phone landscape: %s)", (presentation, phoneLandscape, expected) => {
    Object.assign(mobile, { isMobile: true, phoneLandscape, presentation });
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(64);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(422);
    usePlayerMock.mockReturnValue({ playerTrackObject: null });
    const { unmount } = render(renderPlayer());
    expect(published()).toEqual(expected);

    unmount();
    expect(published()).toEqual(["", "", ""]);
  });

  it("tracks a play event when a track becomes active", () => {
    usePlayerMock.mockReturnValue({ playerTrackObject: { track: { id: "a" } } });
    render(renderPlayer());
    expect(trackEventMock).toHaveBeenCalledWith("track_play");
  });

  it("does not track without an active track", () => {
    usePlayerMock.mockReturnValue({ playerTrackObject: null });
    render(renderPlayer());
    expect(trackEventMock).not.toHaveBeenCalled();
  });

  it("passes the expanded state through to the panel and updates it on toggle", () => {
    usePlayerMock.mockReturnValue({ playerTrackObject: { track: { id: "a" } } });
    render(renderPlayer());
    const panel = screen.getByTestId("player-panel");
    expect(panel).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(panel);
    expect(panel).toHaveAttribute("aria-expanded", "true");
  });
});
