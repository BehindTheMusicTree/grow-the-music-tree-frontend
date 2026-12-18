import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";
import { PlayStates } from "@behindthemusictree/grow-core/player";
import { deriveMobilePresentation, playerExpandedHref, useMobilePlayer } from "./useMobilePlayer";

const push = vi.fn();
const replace = vi.fn();
let search = "";
const usePlayerMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace }),
  usePathname: () => "/map",
  useSearchParams: () => new URLSearchParams(search),
}));
vi.mock("@behindthemusictree/grow-core/player", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@behindthemusictree/grow-core/player")>()),
  usePlayer: () => usePlayerMock(),
}));
vi.mock("@behindthemusictree/grow-core/genre-tree", () => ({
  useTrackList: () => ({ hasNextTrack: false }),
}));

describe("deriveMobilePresentation", () => {
  const base = { hasTrack: true, hasNextTrack: false, expandedParam: false };

  it.each([
    ["hidden without a track while stopped", { ...base, hasTrack: false, playState: PlayStates.STOPPED }, "hidden"],
    [
      "compact while loading before the track is set",
      { ...base, hasTrack: false, playState: PlayStates.LOADING },
      "compact",
    ],
    ["compact while playing", { ...base, playState: PlayStates.PLAYING }, "compact"],
    ["mini while paused", { ...base, playState: PlayStates.PAUSED }, "mini"],
    ["mini when stopped at the end of the list", { ...base, playState: PlayStates.STOPPED }, "mini"],
    ["compact when stopped between tracks", { ...base, playState: PlayStates.STOPPED, hasNextTrack: true }, "compact"],
    ["expanded from the URL", { ...base, playState: PlayStates.PAUSED, expandedParam: true }, "expanded"],
    [
      "hidden even when the URL asks for expanded",
      { ...base, hasTrack: false, playState: PlayStates.STOPPED, expandedParam: true },
      "hidden",
    ],
  ])("%s", (_label, input, expected) => {
    expect(deriveMobilePresentation(input)).toBe(expected);
  });
});

describe("playerExpandedHref", () => {
  it("adds the param and keeps other params and the hash", () => {
    expect(playerExpandedHref("/map", "genre=1", "#top", true)).toBe("/map?genre=1&player=true#top");
  });

  it("removes the param without leaving a trailing question mark", () => {
    expect(playerExpandedHref("/map", "player=true", "", false)).toBe("/map");
  });
});

describe("useMobilePlayer", () => {
  beforeEach(() => {
    search = "";
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("pushes the expanded URL and replaces it on collapse", () => {
    usePlayerMock.mockReturnValue({ playState: PlayStates.PLAYING, playerTrackObject: { track: {} } });
    const { result } = renderHook(() => useMobilePlayer());
    expect(result.current.isMobile).toBe(true);

    act(() => result.current.expand());
    expect(push).toHaveBeenCalledWith("/map?player=true");

    act(() => result.current.collapse());
    expect(replace).toHaveBeenCalledWith("/map");
  });

  it("drops the expanded param once the player is closed", () => {
    search = "player=true";
    usePlayerMock.mockReturnValue({ playState: PlayStates.STOPPED, playerTrackObject: null });
    renderHook(() => useMobilePlayer());
    expect(replace).toHaveBeenCalledWith("/map");
  });
});
