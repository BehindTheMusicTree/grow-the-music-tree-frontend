import { describe, it, expect, beforeEach, vi } from "vitest";
import { act } from "@testing-library/react";
import { render } from "../../test-utils";

const {
  genreTreeWheelRadialPopCorePropsMock,
  usePlayerMock,
  useTrackListMock,
  playGenreMock,
} = vi.hoisted(() => ({
  genreTreeWheelRadialPopCorePropsMock: vi.fn(),
  usePlayerMock: vi.fn(),
  useTrackListMock: vi.fn(),
  playGenreMock: vi.fn(),
}));

vi.mock("@behindthemusictree/genre-tree-view", () => ({
  GenreTreeWheelRadialPopCore: (props: unknown) => {
    genreTreeWheelRadialPopCorePropsMock(props);
    return null;
  },
}));

vi.mock("@behindthemusictree/grow-core/popup", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  usePopup: () => ({ showPopup: vi.fn(), hidePopup: vi.fn() }),
}));

vi.mock("@behindthemusictree/grow-core/genre-tree", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useTrackList: () => useTrackListMock(),
}));

vi.mock("@behindthemusictree/grow-core/player", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  usePlayer: () => usePlayerMock(),
}));

import GenreTreeWheelRadialPopCore, {
  type GenreFocusProps,
  type GenrePlaylistTreeWheelRadialPopCoreProps,
} from "./TreeWheelRadialPopCore";
import type { GenreSelectionCount, GenreSelectionNode, TrackBase } from "@behindthemusictree/grow-core/genre-tree";
import { makeGenreUuid } from "@behindthemusictree/grow-core/genre-tree/testing";

const ROCK = makeGenreUuid("rock");
const JAZZ = makeGenreUuid("jazz");

function makeNode(overrides: Partial<GenreSelectionNode> = {}): GenreSelectionNode {
  return {
    uuid: ROCK,
    name: "Rock",
    treeName: "global",
    displayParentId: null,
    rootId: null,
    classificationRootId: null,
    scene: null,
    isUnacceptedRoot: false,
    tmtId: null,
    side: null,
    isUmbrella: false,
    wikidataId: null,
    viewsCount: 0,
    ...overrides,
  };
}

const countsFor = (...entries: [string, number][]) =>
  new Map<string | null, GenreSelectionCount>(
    entries.map(([genreId, playableCount]) => [genreId, { genreId, catalogueCount: playableCount, playableCount }]),
  );

function renderWheelRadialPopCore(
  overrides: Partial<Omit<GenrePlaylistTreeWheelRadialPopCoreProps<TrackBase>, keyof GenreFocusProps>> &
    GenreFocusProps = {},
) {
  const props: GenrePlaylistTreeWheelRadialPopCoreProps<TrackBase> = {
    scope: "reference",
    nodes: [makeNode()],
    countsByGenreId: countsFor([ROCK, 3]),
    handleGenreCreationAction: vi.fn(),
    handleGenreRenameAction: vi.fn(),
    ...overrides,
  };
  render(<GenreTreeWheelRadialPopCore {...props} />);
  return props;
}

const wheelProps = () => genreTreeWheelRadialPopCorePropsMock.mock.calls[0][0];

describe("GenrePlaylistTreeWheelRadialPopCore", () => {
  it("forwards bottomRootId to genre-tree-view's wheel", () => {
    renderWheelRadialPopCore({ bottomRootId: ROCK });
    expect(wheelProps().bottomRootId).toBe(ROCK);
  });

  beforeEach(() => {
    vi.clearAllMocks();
    usePlayerMock.mockReturnValue({ isPlaying: false, setIsPlaying: vi.fn() });
    useTrackListMock.mockReturnValue({ trackList: null, playNewTrackListFromGenreSelection: playGenreMock });
    playGenreMock.mockResolvedValue(undefined);
  });

  it("draws the tree mark on the breadcrumb root", () => {
    renderWheelRadialPopCore();
    const { container } = render(<>{wheelProps().breadcrumbHomeIcon}</>);
    expect(container.querySelector('svg[viewBox="0 0 551 567"]')).toBeInTheDocument();
  });

  it("maps the genres to tree nodes sized by their catalogue counts", () => {
    renderWheelRadialPopCore({
      nodes: [makeNode({ uuid: JAZZ, name: "Jazz", displayParentId: ROCK, side: "pop", wikidataId: "Q8341" })],
      countsByGenreId: countsFor([JAZZ, 3]),
    });

    expect(wheelProps().nodes).toEqual([
      expect.objectContaining({ id: JAZZ, parentId: ROCK, name: "Jazz", itemCount: 3, side: "pop", wikidataId: "Q8341" }),
    ]);
  });

  it("sizes nodes by views when the views metric is selected", () => {
    renderWheelRadialPopCore({ sizeMetric: "views", nodes: [makeNode({ viewsCount: 900 })] });

    expect(wheelProps().nodes[0].itemCount).toBe(900);
  });

  it("forwards scene to the tree nodes, null as undefined", () => {
    renderWheelRadialPopCore({
      nodes: [makeNode({ scene: "underground" }), makeNode({ uuid: JAZZ, name: "Jazz", scene: null })],
      countsByGenreId: countsFor([ROCK, 1], [JAZZ, 1]),
    });

    expect(wheelProps().nodes.map((node: { scene?: string }) => node.scene)).toEqual(["underground", undefined]);
  });

  it("has no playing node when there is no track list", () => {
    renderWheelRadialPopCore();
    expect(wheelProps().playingNodeId).toBeNull();
  });

  it("has no playing node when the track list origin is a single track", () => {
    useTrackListMock.mockReturnValue({
      trackList: { origin: { type: "TRACK", uuid: "t1" } },
      playNewTrackListFromGenreSelection: vi.fn(),
    });
    renderWheelRadialPopCore();
    expect(wheelProps().playingNodeId).toBeNull();
  });

  it("reports the playing node id when the track list is the genre selection", () => {
    useTrackListMock.mockReturnValue({
      trackList: { origin: { type: "GENRE_SELECTION", scope: "reference", selection: { genre: ROCK } } },
      playNewTrackListFromGenreSelection: vi.fn(),
    });
    renderWheelRadialPopCore();
    expect(wheelProps().playingNodeId).toBe(ROCK);
  });

  it("passes playState based on isPlaying", () => {
    usePlayerMock.mockReturnValue({ isPlaying: true, setIsPlaying: vi.fn() });
    renderWheelRadialPopCore();
    expect(wheelProps().playState).toBe("playing");
  });

  describe("onPlayPause", () => {
    it("does nothing when the genre is not in the tree", () => {
      const setIsPlaying = vi.fn();
      usePlayerMock.mockReturnValue({ isPlaying: false, setIsPlaying });
      renderWheelRadialPopCore();

      wheelProps().onPlayPause("missing");

      expect(setIsPlaying).not.toHaveBeenCalled();
      expect(playGenreMock).not.toHaveBeenCalled();
    });

    it("toggles isPlaying when the genre is already the current track list", () => {
      const setIsPlaying = vi.fn();
      usePlayerMock.mockReturnValue({ isPlaying: false, setIsPlaying });
      useTrackListMock.mockReturnValue({
        trackList: { origin: { type: "GENRE_SELECTION", scope: "reference", selection: { genre: ROCK } } },
        playNewTrackListFromGenreSelection: vi.fn(),
      });
      renderWheelRadialPopCore();

      wheelProps().onPlayPause(ROCK);

      expect(setIsPlaying).toHaveBeenCalledWith(true);
      expect(playGenreMock).not.toHaveBeenCalled();
    });

    it("does nothing when the genre has no playable songs", () => {
      renderWheelRadialPopCore({ countsByGenreId: countsFor([ROCK, 0]) });

      wheelProps().onPlayPause(ROCK);

      expect(playGenreMock).not.toHaveBeenCalled();
    });

    it("does nothing when the genre's songs are all unplayable, even with catalogue songs", () => {
      renderWheelRadialPopCore({ countsByGenreId: new Map([[ROCK, { genreId: ROCK, catalogueCount: 2, playableCount: 0 }]]) });

      wheelProps().onPlayPause(ROCK);

      expect(playGenreMock).not.toHaveBeenCalled();
    });

    it("does nothing while the genre's counts have not loaded", () => {
      renderWheelRadialPopCore({ countsByGenreId: new Map() });

      wheelProps().onPlayPause(ROCK);

      expect(playGenreMock).not.toHaveBeenCalled();
    });

    it("plays the node's genre with its default coverage", async () => {
      renderWheelRadialPopCore();

      wheelProps().onPlayPause(ROCK);

      await vi.waitFor(() => expect(playGenreMock).toHaveBeenCalled());
      expect(playGenreMock).toHaveBeenCalledWith(
        { genre: ROCK, selection: { coverage: "genreAndSubgenres", subgenres: "global" } },
        "reference",
        { label: "Rock" },
      );
    });

    it("hands a failed load to the mutation fallback without logging it", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      playGenreMock.mockRejectedValueOnce(new Error("boom"));
      renderWheelRadialPopCore();

      await act(async () => {
        wheelProps().onPlayPause(ROCK);
      });
      await vi.waitFor(() => expect(playGenreMock).toHaveBeenCalledTimes(1));
      expect(errorSpy).not.toHaveBeenCalled();
      errorSpy.mockRestore();
    });
  });

  describe("onAddChild", () => {
    it("does nothing when the genre is not in the tree", () => {
      const handleGenreCreationAction = vi.fn();
      renderWheelRadialPopCore({ handleGenreCreationAction });

      wheelProps().onAddChild("missing");

      expect(handleGenreCreationAction).not.toHaveBeenCalled();
    });

    it("calls handleGenreCreationAction with the genre as a criteria minimum", () => {
      const handleGenreCreationAction = vi.fn();
      renderWheelRadialPopCore({ handleGenreCreationAction });

      wheelProps().onAddChild(ROCK);

      expect(handleGenreCreationAction).toHaveBeenCalledWith(expect.objectContaining({ uuid: ROCK, name: "Rock" }));
    });
  });

  describe("onRenameRequest", () => {
    it("does nothing when the genre is not in the tree", () => {
      const handleGenreRenameAction = vi.fn();
      renderWheelRadialPopCore({ handleGenreRenameAction });

      wheelProps().onRenameRequest({ id: "missing", name: "Jazz" });

      expect(handleGenreRenameAction).not.toHaveBeenCalled();
    });

    it("calls handleGenreRenameAction with the genre as a criteria minimum", () => {
      const handleGenreRenameAction = vi.fn();
      renderWheelRadialPopCore({ handleGenreRenameAction });

      wheelProps().onRenameRequest({ id: ROCK, name: "Rock" });

      expect(handleGenreRenameAction).toHaveBeenCalledWith(expect.objectContaining({ uuid: ROCK, name: "Rock" }));
    });
  });

  it("onDeleteRequest prompts for confirmation", () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderWheelRadialPopCore();

    wheelProps().onDeleteRequest({ id: ROCK, name: "Rock" });

    expect(confirmSpy).toHaveBeenCalledWith('Are you sure you want to delete "Rock"?');
    confirmSpy.mockRestore();
  });

  it("passes additionalActions through", () => {
    const additionalActions = vi.fn();
    renderWheelRadialPopCore({ additionalActions });

    expect(wheelProps().additionalActions).toBe(additionalActions);
  });

  describe("readOnly", () => {
    it("omits create/rename/delete handlers when readOnly is true", () => {
      renderWheelRadialPopCore({ readOnly: true });

      const props = wheelProps();
      expect(props.onAddChild).toBeUndefined();
      expect(props.onRenameRequest).toBeUndefined();
      expect(props.onDeleteRequest).toBeUndefined();
    });

    it("keeps create/rename/delete handlers when readOnly is omitted", () => {
      renderWheelRadialPopCore();

      const props = wheelProps();
      expect(props.onAddChild).toBeInstanceOf(Function);
      expect(props.onRenameRequest).toBeInstanceOf(Function);
      expect(props.onDeleteRequest).toBeInstanceOf(Function);
    });
  });
});
