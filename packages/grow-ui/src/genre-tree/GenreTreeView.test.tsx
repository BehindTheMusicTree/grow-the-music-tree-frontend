import { Children, isValidElement, useEffect, type ReactNode } from "react";
import { describe, it, expect, beforeEach, afterEach, vi, type MockInstance } from "vitest";
import { screen, fireEvent, act, cleanup, waitFor, within } from "@testing-library/react";
import { render } from "../test-utils";
import { makeGenreUuid } from "@behindthemusictree/grow-core/genre-tree/testing";
import { assertReferenceScope, type GenreUuid } from "@behindthemusictree/grow-core/genre-tree";
import { SHEET_VIEWPORT_QUERY } from "@behindthemusictree/ui";
import ChangeParentPopup from "./ChangeParentPopup";
import { SizeMetricToggle } from "./SizeMetricToggle";

const nodeStyleResolver = () => ({ fill: "#336699", textColor: "#ffffff" });

const {
  useVisibleGenresMock,
  useFetchGenreOverviewMock,
  prefetchGenreOverviewMock,
  treeWheelRadialPopCorePropsMock,
  treeMergedRadialPropsMock,
  setIsPlayingMock,
  trackListState,
  playNewTrackListFromGenreSelectionMock,
  showPopupMock,
  hidePopupMock,
  useArtistSearchMock,
  useSongSearchMock,
  useSongMock,
  useArtistMock,
  useArtistGenreCountsMock,
  playNewTrackListFromArtistMock,
  updateGenreMock,
  updateGenreState,
} = vi.hoisted(() => ({
  useVisibleGenresMock: vi.fn(),
  useFetchGenreOverviewMock: vi.fn(),
  prefetchGenreOverviewMock: vi.fn(),
  treeWheelRadialPopCorePropsMock: vi.fn(),
  treeMergedRadialPropsMock: vi.fn(),
  setIsPlayingMock: vi.fn(),
  trackListState: { value: null as unknown },
  playNewTrackListFromGenreSelectionMock: vi.fn(() => Promise.resolve()),
  showPopupMock: vi.fn(),
  hidePopupMock: vi.fn(),
  useArtistSearchMock: vi.fn(),
  useSongSearchMock: vi.fn(),
  useSongMock: vi.fn(),
  useArtistMock: vi.fn(),
  useArtistGenreCountsMock: vi.fn(),
  playNewTrackListFromArtistMock: vi.fn(() => Promise.resolve()),
  updateGenreMock: vi.fn(),
  updateGenreState: { updatingUuids: [] as string[] },
}));

vi.mock("@behindthemusictree/grow-core/popup", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  usePopup: () => ({ showPopup: showPopupMock, hidePopup: hidePopupMock, activePopup: null }),
}));

vi.mock("../../../grow-core/src/player/PlayerContext", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  usePlayer: () => ({ isPlaying: false, setIsPlaying: setIsPlayingMock }),
}));

vi.mock("../../../grow-core/src/genre-tree/TrackListContext", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useTrackList: () => ({
    trackList: trackListState.value,
    playNewTrackListFromGenreSelection: playNewTrackListFromGenreSelectionMock,
    playNewTrackListFromArtist: playNewTrackListFromArtistMock,
  }),
}));

// useGenreTreeViewState and GenreDetailExtras reach these hooks through grow-core's internal modules,
// so mocking the package barrel would not intercept them. The tree query is mocked at the
// `useVisibleGenres` boundary, so the component still runs its real projection of nodes and counts.
vi.mock("../../../grow-core/src/genre-tree/useVisibleGenres", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useVisibleGenres: () => toVisibleGenres(useVisibleGenresMock()),
}));

// The detail panel's play counts read through usePlaybackQuery, which needs session and connectivity
// providers. Counts are covered in grow-core; here the catalogue stands in for the playable counts.
vi.mock("../../../grow-core/src/genre-tree/useGenreSelection", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGenreSelectionTree: () => ({ data: undefined }),
  useGenrePlayCountsState: (_options: unknown, _genre: unknown, catalogue: unknown) => ({ counts: catalogue, failed: false, retry: () => {} }),
}));

vi.mock("../../../grow-core/src/genre-tree/useArtistSearch", () => ({
  useArtistSearch: (getBaseUrl: () => string, text: string) => useArtistSearchMock(getBaseUrl, text),
}));

vi.mock("../../../grow-core/src/genre-tree/useSongSearch", () => ({
  useSongSearch: (getBaseUrl: () => string, text: string) => useSongSearchMock(getBaseUrl, text),
}));

vi.mock("../../../grow-core/src/genre-tree/useSong", () => ({
  useSong: (uuid: string | null, getBaseUrl: () => string) => useSongMock(uuid, getBaseUrl),
}));

vi.mock("../../../grow-core/src/genre-tree/useSongHistory", () => ({
  useSongHistory: () => ({ status: "idle" }),
}));

vi.mock("../../../grow-core/src/genre-tree/useArtistGenreCounts", () => ({
  useArtistGenreCounts: (uuid: string | null) => useArtistGenreCountsMock(uuid),
}));

vi.mock("../../../grow-core/src/genre-tree/useArtist", () => ({
  useArtist: (uuid: string | null, getBaseUrl: () => string) => useArtistMock(uuid, getBaseUrl),
}));

vi.mock("./artist/ArtistSongs", () => ({ default: () => <p>Songs list</p> }));

vi.mock("../../../grow-core/src/genre-tree/useGenre", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useFetchGenreDetail: (id: string | null) => {
    const genres = useVisibleGenresMock().data ?? [];
    const genre = genres.find((candidate: GenreFixture) => candidate.uuid === id);
    if (!genre) return { status: "not-found" };
    const parent = genres.find((candidate: GenreFixture) => candidate.uuid === genre.parent);
    const children = genres.filter((candidate: GenreFixture) => candidate.parent === genre.uuid);
    return { status: "success", genre: {
      uuid: genre.uuid, name: genre.name, classificationRoot: { uuid: makeGenreUuid("root"), name: "Root", wikidataId: "Q1" },
      classificationParents: parent ? [genreRef(parent)] : [],
      children: children.map(genreRef),
      ascendants: parent ? [{ degree: 1, ascendant: genreRef(parent) }] : [],
      ancestorEdges: parent ? [{ parentUuid: parent.uuid, childUuid: genre.uuid }] : [],
      catalogue: genre.catalogue, tracksCount: genre.tracksCount,
    } };
  },
  useFetchGenreOverview: (id: string | null) => useFetchGenreOverviewMock(id),
  usePrefetchGenreOverview: () => prefetchGenreOverviewMock,
  useUpdateGenre: () => ({ mutate: updateGenreMock, ...updateGenreState }),
}));

vi.mock("./GenreSelectionTracks", () => ({
  GenreSelectionTracks: ({ genreName }: { genreName: string }) => (
    <div data-testid="genre-selection-tracks">{genreName}</div>
  ),
}));

vi.mock("./playlist-tree/TreeWheelRadialPopCore", () => ({
  default: (props: { onNodeStyleResolverChange?: (resolver: typeof nodeStyleResolver) => void }) => {
    treeWheelRadialPopCorePropsMock(props);
    // The real tree publishes how it draws each node; the host's panel waits for it.
    useEffect(() => props.onNodeStyleResolverChange?.(nodeStyleResolver), [props.onNodeStyleResolverChange]);
    return <div data-testid="tree-wheel-radial-pop-core" />;
  },
}));

vi.mock("./playlist-tree/TreeMergedRadial", () => ({
  default: (props: object) => {
    treeMergedRadialPropsMock(props);
    return <div data-testid="tree-merged-radial" />;
  },
}));

vi.mock("@behindthemusictree/genre-tree-view", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  GenreTreeWheelSkeleton: () => <div data-testid="genre-tree-wheel-skeleton" />,
  // Mirrors the real GenreTreeViewSkeleton (no props, Pop/Core shape), since mocking the
  // barrel doesn't affect genre-tree-view's own internal GenreTreeViewSkeleton -> GenreTreeWheelSkeleton import.
  GenreTreeViewSkeleton: () => (
    <div className="tree-container flex-1 min-h-0 w-full relative">
      <div data-testid="genre-tree-wheel-skeleton" />
    </div>
  ),
}));

import { GenreTreeView, type ArtistSearchProps, type GenreFocusProps, type GenreTreeViewProps } from "./GenreTreeView";

const getBackendBaseUrl = () => "https://backend.example.com";

// requestAnimationFrame isn't driven by fake timers in jsdom — stub it onto a manually-flushable
// queue so tests can step through GenreTreeWheelHandoff's two nested rAFs deterministically.
function stubRaf() {
  let queue: FrameRequestCallback[] = [];
  let id = 0;
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    id += 1;
    queue.push(cb);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  return {
    flush: () => {
      const current = queue;
      queue = [];
      current.forEach((cb) => cb(0));
    },
  };
}

// A reference genre as the tree and detail endpoints describe it. Counts equal `tracksCount`.
type GenreFixture = {
  uuid: GenreUuid;
  name: string;
  parent: GenreUuid | null;
  wikidataId?: string | null;
  side?: string;
  tracksCount: number;
  catalogue: { genreOnlyTracksCount: number; genreAndSubgenresTracksCount: { global: number; regional: number; all: number } };
  viewsCount?: number | undefined;
  isUnacceptedRoot: boolean;
};

function makeGenre(overrides: Partial<GenreFixture> = {}): GenreFixture {
  const count = overrides.tracksCount ?? 3;
  return {
    uuid: makeGenreUuid("c1"),
    name: "Jazz",
    parent: null,
    tracksCount: 3,
    catalogue: { genreOnlyTracksCount: 0, genreAndSubgenresTracksCount: { global: count, regional: 0, all: count } },
    viewsCount: 0,
    isUnacceptedRoot: false,
    ...overrides,
  };
}

function genreRef(genre: GenreFixture) {
  return { uuid: genre.uuid, name: genre.name, side: genre.side };
}

// The tree's `data` for the visible-genres hook: nodes, edges and counts projected from the genre fixtures.
function toVisibleGenres({ data, isPending = false, isError = false, isFetching = false, isCountsPending = false, refetch = () => undefined }: {
  data?: GenreFixture[];
  isPending?: boolean;
  isError?: boolean;
  isFetching?: boolean;
  isCountsPending?: boolean;
  refetch?: () => unknown;
}) {
  const genres = data ?? [];
  const byUuid = new Map(genres.map((genre) => [genre.uuid, genre]));
  const rootOf = (genre: GenreFixture): GenreUuid => {
    let current = genre;
    while (current.parent !== null && byUuid.has(current.parent)) current = byUuid.get(current.parent)!;
    return current.uuid;
  };
  const nodes = genres.map((genre) => ({
    uuid: genre.uuid, name: genre.name, treeName: "global", displayParentId: null, rootId: null,
    classificationRootId: rootOf(genre),
    scene: null, isUnacceptedRoot: genre.isUnacceptedRoot, tmtId: null, side: genre.side ?? null, isUmbrella: false,
    wikidataId: genre.wikidataId ?? null, viewsCount: genre.viewsCount,
  }));
  const edges = genres.flatMap((genre) => (genre.parent === null || !byUuid.has(genre.parent) ? [] : [{ parentId: genre.parent, childId: genre.uuid, type: "classification" }]));
  const countsByGenreId = new Map(genres.map((genre) => [genre.uuid, { genreId: genre.uuid, catalogueCount: genre.tracksCount, playableCount: genre.tracksCount }]));
  return { nodes, edges, revision: "revision", countsByGenreId, focusUuids: undefined, isLoading: isPending, isError, isFetching, isCountsPending, refetch };
}

// The tree renders only with a "Mainstream Pop" root (see GenreTreeView's no-root alert).
const popRoot = makeGenre({ uuid: makeGenreUuid("c0"), name: "Mainstream Pop" });

function renderView(overrides: Partial<Omit<GenreTreeViewProps, keyof GenreFocusProps | keyof ArtistSearchProps>> & GenreFocusProps = {}) {
  const props: GenreTreeViewProps = {
    scope: "reference",
    handleGenreCreationAction: vi.fn(),
    handleGenreRenameAction: vi.fn(),
    getBackendBaseUrl,
    artistSearch: false,
    ...overrides,
  };
  render(<GenreTreeView {...props} />);
  return props;
}

describe("GenreTreeView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useVisibleGenresMock.mockReturnValue({
      data: [popRoot, ],
      isPending: false,
    });
    useFetchGenreOverviewMock.mockReturnValue({ data: undefined, isPending: false });
    useArtistSearchMock.mockReturnValue({ artists: [], isError: false, settled: false, pending: false });
    useSongSearchMock.mockReturnValue({ songs: [], isError: false, settled: false, pending: false });
    useSongMock.mockImplementation((uuid: string | null) => (uuid === null ? { status: "idle" } : { status: "loading" }));
    useArtistMock.mockImplementation((uuid: string | null) => (uuid === null ? { status: "idle" } : { status: "loading" }));
    useArtistGenreCountsMock.mockReturnValue({ data: undefined, isPending: false, isError: false });
  });

  it("shows the wheel skeleton while the genre playlists are loading", () => {
    useVisibleGenresMock.mockReturnValue({
      data: undefined,
      isPending: true,
    });
    renderView();

    const skeleton = screen.getByTestId("genre-tree-wheel-skeleton");
    expect(skeleton).toBeInTheDocument();
    // Loading state must occupy the same box as the loaded wheel/pop-core view
    // (see GenrePlaylistTreeWheel's "tree-container" wrapper below), not a smaller,
    // intrinsically-sized one — otherwise the skeleton doesn't match the real view's box.
    expect(skeleton.parentElement).toHaveClass(
      "tree-container",
      "flex-1",
      "min-h-0",
      "w-full",
      "relative",
    );
  });

  it("shows an error with Retry instead of an empty tree when the tree fails to load", () => {
    const refetch = vi.fn();
    useVisibleGenresMock.mockReturnValue({ data: undefined, isPending: false, isError: true, refetch });
    renderView();

    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load the genre tree.");
    expect(screen.queryByTestId("genre-tree-wheel-skeleton")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("keeps a host overlayPanel's own close button while the search field is hidden by a load error", () => {
    useVisibleGenresMock.mockReturnValue({ data: undefined, isPending: false, isError: true, refetch: vi.fn() });
    renderView({ overlayPanel: { title: "About", content: <p>About body</p>, onClose: vi.fn() } });

    expect(screen.queryByRole("combobox", { name: "Search" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
  });

  it("keeps the host search action usable alongside search and clear", () => {
    const onAccount = vi.fn();
    const onClose = vi.fn();
    renderView({
      placement: "regions",
      searchFullWidthBreakpoint: "sm",
      overlayPanel: { title: "About", content: <p>About body</p>, onClose },
      searchTrailingAction: <button onClick={onAccount}>Account</button>,
    });

    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "Jazz" } });
    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    expect(onAccount).toHaveBeenCalledOnce();
    expect(input).toHaveValue("Jazz");
    fireEvent.click(screen.getByRole("button", { name: "Close panel" }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Account" })).toBeInTheDocument();
  });

  it("reports the typed search text and focus to the host", () => {
    const onSearchQueryChange = vi.fn();
    const onSearchFocus = vi.fn();
    renderView({ onSearchQueryChange, onSearchFocus });

    const input = screen.getByRole("combobox");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "bossa" } });

    expect(onSearchFocus).toHaveBeenCalled();
    expect(onSearchQueryChange).toHaveBeenCalledWith("bossa");
  });

  it("keeps host search groups and typing updates inside the search subtree", async () => {
    const queries: string[] = [];
    function Groups({ query, children }: { query: string; children: (groups: import("./search").SearchGroup[]) => ReactNode }) {
      queries.push(query);
      return children([]);
    }
    renderView({ SearchGroups: Groups });
    treeWheelRadialPopCorePropsMock.mockClear();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "bossa" } });
    await waitFor(() => expect(queries).toContain("bossa"));
    expect(treeWheelRadialPopCorePropsMock).not.toHaveBeenCalled();
  });

  it("offers an admin no way to create a root genre", () => {
    renderView();

    expect(screen.queryByRole("button", { name: /Add root/ })).not.toBeInTheDocument();
  });




  it("shows the not-found panel for a selected uuid that names no genre", () => {
    useVisibleGenresMock.mockReturnValue({ data: [popRoot, makeGenre({ uuid: makeGenreUuid("c1") })], isPending: false });
    renderView({ selectedGenreUuid: "not-a-genre" });

    expect(screen.getByText("Genre not found")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("forwards navigation updates to the pop-core tree", () => {
    useVisibleGenresMock.mockReturnValue({ data: [makeGenre({ uuid: makeGenreUuid("c1"), name: "Mainstream Pop" })], isPending: false });
    const viewportRestore = { viewport: { x: 10, y: 20, zoom: 2 }, revision: "first" };
    const onFocusNodeChange = vi.fn();
    const base = { scope: "reference" as const, handleGenreCreationAction: vi.fn(), handleGenreRenameAction: vi.fn(), getBackendBaseUrl, artistSearch: false as const, onFocusNodeChange };
    const view = render(<GenreTreeView {...base} focusNodeId={null} selectedGenreUuid={null} viewportRestore={viewportRestore} />);
    const calls = treeWheelRadialPopCorePropsMock;
    expect(calls.mock.calls.at(-1)?.[0].viewportRestore).toBe(viewportRestore);
    const next = { viewport: { x: 3, y: 4, zoom: 1 }, revision: "second" };
    view.rerender(<GenreTreeView {...base} focusNodeId={makeGenreUuid("c1")} selectedGenreUuid={makeGenreUuid("c1")} viewportRestore={next} />);
    const props = calls.mock.calls.at(-1)?.[0];
    expect(props.viewportRestore).toBe(next);
    expect(props.selectedNodeId).toBe(makeGenreUuid("c1"));
    expect(props.focusNodeId).toBe(makeGenreUuid("c1"));
  });


  describe("floating host control", () => {
    // Opening waits two animation frames so the busy state paints; these tests check the toggle's outcome, not that timing.
    beforeEach(() => {
      vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
        callback(0);
        return 0;
      });
    });
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("renders before the size selector", () => {
      useVisibleGenresMock.mockReturnValue({ data: [makeGenre({ uuid: makeGenreUuid("c1"), name: "Mainstream Pop", parent: null })], isPending: false });
      renderView({ floatingControlsLeading: <button type="button">Switch view</button> });
      const calls = treeWheelRadialPopCorePropsMock;
      render(<>{calls.mock.calls.at(-1)?.[0].floatingControlsLeading}</>);
      const control = screen.getByRole("button", { name: "Switch view" });
      const songs = screen.getByRole("button", { name: "Size by songs" });
      expect(control.compareDocumentPosition(songs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("collapses the World root to its own node and restores its subtree on toggle", () => {
      const world = makeGenreUuid("world");
      const andes = makeGenreUuid("andes");
      useVisibleGenresMock.mockReturnValue({
        data: [popRoot, makeGenre({ uuid: world, name: "World", parent: null, wikidataId: "Q205049" }), makeGenre({ uuid: andes, name: "Andes", parent: world })],
        isPending: false,
      });
      const onToggle = vi.fn();
      renderView({ worldSubtree: { rootWikidataId: "Q205049", onToggle } });
      const latest = () => treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0];
      expect(latest().nodes.map((node: { uuid: string }) => node.uuid)).toContain(andes);
      expect(latest().collapsibleRootId).toBe(world);
      expect(latest().collapsibleRootCollapsed).toBe(true);
      expect(latest().bottomRootId).toBe(world);

      render(<>{latest().floatingControlsLeading}</>);
      fireEvent.click(screen.getByRole("button", { name: "World subtree" }));
      expect(onToggle).toHaveBeenCalledTimes(1);
      expect(latest().collapsibleRootCollapsed).toBe(false);
    });

    describe("World subtree controls", () => {
      const world = makeGenreUuid("world");
      const andes = makeGenreUuid("andes");
      const worldSubtree = { rootWikidataId: "Q205049" };
      const latest = () => treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0];
      const worldGenres = () => {
        useVisibleGenresMock.mockReturnValue({
          data: [popRoot, makeGenre({ uuid: world, name: "World", parent: null, wikidataId: "Q205049" }), makeGenre({ uuid: andes, name: "Andes", parent: world })],
          isPending: false,
        });
      };
      const search = (text: string) => {
        fireEvent.change(screen.getByRole("combobox", { name: "Search" }), { target: { value: text } });
        fireEvent.mouseDown(screen.getByRole("option", { name: text }));
      };

      it("is a native button whose pressed state follows the subtree", () => {
        worldGenres();
        renderView({ worldSubtree });
        const leading = render(<>{latest().floatingControlsLeading}</>);
        const control = screen.getByRole("button", { name: "World subtree" });
        expect(control.tagName).toBe("BUTTON");
        expect(control).toHaveAttribute("aria-pressed", "false");

        // Enter and Space on a native button dispatch the same click this test uses.
        fireEvent.click(control);
        leading.rerender(<>{latest().floatingControlsLeading}</>);
        expect(screen.getByRole("button", { name: "World subtree" })).toHaveAttribute("aria-pressed", "true");
      });

      it("unfolds when the wheel reports a target inside World", () => {
        worldGenres();
        renderView({ worldSubtree, focusNodeId: null, onFocusNodeChange: vi.fn() });
        expect(latest().collapsibleRootCollapsed).toBe(true);

        act(() => latest().onCollapsibleRootCollapsedChange(false));

        expect(latest().collapsibleRootCollapsed).toBe(false);
      });

      it("leaves the fold to the wheel when a hidden descendant is picked from search", () => {
        worldGenres();
        renderView({ worldSubtree });
        expect(latest().collapsibleRootCollapsed).toBe(true);

        search("Andes");
        act(() => latest().onCollapsibleRootCollapsedChange(false));

        expect(latest().collapsibleRootCollapsed).toBe(false);
        expect(latest().nodes.map((node: { uuid: string }) => node.uuid)).toContain(andes);
      });

      it("offers Focus on World while its subtree is folded", () => {
        worldGenres();
        renderView({ worldSubtree, focusNodeId: null, onFocusNodeChange: vi.fn() });
        search("World");
        expect(screen.getByRole("button", { name: "Focus" })).toBeInTheDocument();
      });

      it("keeps the subtree open when the size metric changes", () => {
        worldGenres();
        const onToggle = vi.fn();
        renderView({ worldSubtree: { ...worldSubtree, onToggle } });
        const leading = render(<>{latest().floatingControlsLeading}</>);
        fireEvent.click(screen.getByRole("button", { name: "World subtree" }));
        leading.rerender(<>{latest().floatingControlsLeading}</>);

        fireEvent.click(screen.getByRole("button", { name: "Size by views" }));
        leading.rerender(<>{latest().floatingControlsLeading}</>);

        expect(screen.getByRole("button", { name: "Size by songs" })).toBeInTheDocument();
        expect(latest().collapsibleRootCollapsed).toBe(false);
        expect(onToggle).toHaveBeenCalledTimes(1);
      });

      it("keeps the control while an artist filters the tree and the size toggle is hidden", () => {
        worldGenres();
        renderView({ worldSubtree, artistUuid: "3f0d7b1e-8a3c-4d57-9a53-2b7f4f9c0a11", sizeMetric: "views" });
        render(<>{latest().floatingControlsLeading}</>);

        expect(screen.getByRole("button", { name: "World subtree" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Size by views" })).toBeNull();
      });
    });

    it("keeps the host control next to the size toggle", () => {
      useVisibleGenresMock.mockReturnValue({ data: [popRoot, makeGenre()], isPending: false });
      renderView({ floatingControlsLeading: <button type="button">Switch view</button> });
      render(<>{treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0].floatingControlsLeading}</>);
      expect(screen.getByRole("button", { name: "Switch view" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Size by views" })).toBeInTheDocument();
    });

  });

  describe("size metric toggle", () => {
    // Jazz has 3 songs and 900 views, so its drawn size tells which metric is used.
    const jazzSize = () =>
      treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0].treeNodes.find((node: { genreId: string }) => node.genreId === makeGenreUuid("c1")).itemCount;
    const sizedGenres = () => [popRoot, makeGenre({ viewsCount: 900 })];
    const renderLeading = () => render(<>{treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0].floatingControlsLeading}</>);

    it("starts on songs and switches the wheel to views when toggled", () => {
      useVisibleGenresMock.mockReturnValue({ data: sizedGenres(), isPending: false });
      renderView({});
      expect(jazzSize()).toBe(3);

      renderLeading();
      fireEvent.click(screen.getByRole("button", { name: "Size by views" }));

      expect(jazzSize()).toBe(900);
    });

    function sizeMetricToggleProps(leading: ReactNode) {
      if (!isValidElement<{ children?: ReactNode }>(leading)) return [];
      return Children.toArray(leading.props.children).flatMap((child) =>
        isValidElement<{ pending?: boolean }>(child) && child.type === SizeMetricToggle ? [child.props] : [],
      );
    }

    it("marks the toggle pending while the wheel catches up with the new size metric", () => {
      useVisibleGenresMock.mockReturnValue({ data: sizedGenres(), isPending: false });
      renderView({});
      renderLeading();
      fireEvent.click(screen.getByRole("button", { name: "Size by views" }));

      const pendingStates = treeWheelRadialPopCorePropsMock.mock.calls.flatMap(([props]) =>
        sizeMetricToggleProps(props.floatingControlsLeading).map((toggle) => toggle.pending),
      );
      expect(pendingStates).toContain(true);
      expect(pendingStates.at(-1)).toBe(false);
    });

    it("marks the toggle pending while the counts of the whole tree load", () => {
      useVisibleGenresMock.mockReturnValue({ data: sizedGenres(), isPending: false, isFetching: true, isCountsPending: true });
      renderView({});

      const pendingStates = treeWheelRadialPopCorePropsMock.mock.calls.flatMap(([props]) =>
        sizeMetricToggleProps(props.floatingControlsLeading).map((toggle) => toggle.pending),
      );
      expect(pendingStates.at(-1)).toBe(true);
    });

    it("follows a controlled sizeMetric and reports changes without switching itself", () => {
      useVisibleGenresMock.mockReturnValue({ data: sizedGenres(), isPending: false });
      const onSizeMetricChange = vi.fn();
      renderView({ sizeMetric: "views", onSizeMetricChange });
      expect(jazzSize()).toBe(900);

      renderLeading();
      fireEvent.click(screen.getByRole("button", { name: "Size by songs" }));

      expect(onSizeMetricChange).toHaveBeenCalledWith("songs");
      expect(jazzSize()).toBe(900);
    });

    it("hides the toggle and sizes by songs while an artist filter is active", () => {
      useVisibleGenresMock.mockReturnValue({ data: sizedGenres(), isPending: false });
      renderView({ artistUuid: "3f0d7b1e-8a3c-4d57-9a53-2b7f4f9c0a11", sizeMetric: "views" });

      expect(jazzSize()).toBe(3);
      renderLeading();
      expect(screen.queryByRole("button", { name: "Size by views" })).toBeNull();
    });
  });

  describe("loading feedback", () => {
    const ARTIST_UUID = "3f0d7b1e-8a3c-4d57-9a53-2b7f4f9c0a11";
    const lastWheelProps = () => treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0];

    it("never passes a busy flag to the wheel", () => {
      useVisibleGenresMock.mockReturnValue({ data: [popRoot, makeGenre()], isPending: false, isFetching: false });
      renderView({});

      expect(lastWheelProps()).not.toHaveProperty("busy");
    });

    it("keeps the tree mounted without a status ring while it refetches", () => {
      useVisibleGenresMock.mockReturnValue({ data: [popRoot, makeGenre()], isPending: false, isFetching: true });
      renderView({});

      expect(screen.getByTestId("tree-wheel-radial-pop-core")).toBeInTheDocument();
      expect(lastWheelProps()).not.toHaveProperty("busy");
      expect(screen.queryByText(/^(Loading|Updating)/)).toBeNull();
    });

    it("shows the artist chip as loading while the artist's counts load", () => {
      useArtistMock.mockReturnValue({
        status: "success",
        artist: {
          uuid: ARTIST_UUID, name: "Artist Name", musicbrainzArtistId: "22222222-2222-2222-2222-222222222222", type: "group", country: "GB",
          beginYear: 1994, endYear: null, ended: false, links: [], members: [], memberOf: [], albums: [], tracksCount: 0, image: null,
        },
      });
      useVisibleGenresMock.mockReturnValue({ data: [popRoot, makeGenre()], isPending: false, isFetching: true, isCountsPending: true });
      renderView({ artistUuid: ARTIST_UUID });

      expect(screen.getByTestId("tree-wheel-radial-pop-core")).toBeInTheDocument();
      expect(lastWheelProps().nodes).toHaveLength(2);
      expect(screen.getAllByText("Loading genres for Artist Name")[0]).toBeInTheDocument();
    });
  });

  it("passes defaultViewport and onViewportChange to the wheel", () => {
    useVisibleGenresMock.mockReturnValue({ data: [popRoot, makeGenre()], isPending: false });
    const defaultViewport = { x: 10, y: 20, zoom: 1.5 };
    const onViewportChange = vi.fn();
    renderView({ defaultViewport, onViewportChange });

    const props = treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0];
    expect(props.defaultViewport).toBe(defaultViewport);
    expect(props.onViewportChange).toBe(onViewportChange);
  });




  it("frames a layout switch on the new tree, not on the page-load viewport", () => {
    useVisibleGenresMock.mockReturnValue({ data: [popRoot, makeGenre()], isPending: false });
    const defaultViewport = { x: 10, y: 20, zoom: 1.5 };
    const props: GenreTreeViewProps = {
      scope: "reference",
      handleGenreCreationAction: vi.fn(),
      handleGenreRenameAction: vi.fn(),
      getBackendBaseUrl,
      artistSearch: false,
      defaultViewport,
      layout: "duplicates",
    };
    const { rerender } = render(<GenreTreeView {...props} />);
    expect(treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0].defaultViewport).toBe(defaultViewport);

    rerender(<GenreTreeView {...props} layout="merged" />);

    expect(treeMergedRadialPropsMock.mock.calls.at(-1)?.[0].defaultViewport).toBeUndefined();
  });

  it("passes readOnly through to the tree components", () => {
    useVisibleGenresMock.mockReturnValue({
      data: [popRoot, makeGenre()],
      isPending: false,
    });
    renderView({ readOnly: true });

    expect(treeWheelRadialPopCorePropsMock.mock.calls[0][0].readOnly).toBe(true);
  });

  it("renders the danger zone and the expanded state in the genre panel", () => {
    useVisibleGenresMock.mockReturnValue({
      data: [popRoot, makeGenre({ uuid: makeGenreUuid("c1"), name: "Jazz" })],
      isPending: false,
    });
    const onExpandedChange = vi.fn();
    const renderDangerZone = vi.fn(() => <p>Danger zone</p>);
    renderView({ renderDangerZone, expanded: true, onExpandedChange });
    act(() => {
      treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0].onSelectedNodeChange({ id: makeGenreUuid("c1") });
    });

    expect(screen.getByText("Danger zone")).toBeInTheDocument();
    expect(renderDangerZone).toHaveBeenCalledWith(expect.objectContaining({ id: makeGenreUuid("c1") }));
    fireEvent.click(screen.getByRole("button", { name: "Shrink panel" }));
    expect(onExpandedChange).toHaveBeenCalledWith(false);
  });

  it("shows the overlayPanel in every view", () => {
    useVisibleGenresMock.mockReturnValue({
      data: [makeGenre({ uuid: makeGenreUuid("c1"), name: "Mainstream Pop", parent: null })],
      isPending: false,
    });
    renderView({ overlayPanel: { title: "About", content: <p>About body</p>, onClose: vi.fn() } });
    expect(screen.getByRole("complementary", { name: "About" })).toHaveTextContent("About body");
  });


  describe("layout props", () => {
    beforeEach(() => {
      useVisibleGenresMock.mockReturnValue({ data: [popRoot, makeGenre()], isPending: false });
    });

    it("applies className to the root and adds no outer margin by default", () => {
      const { container } = render(
        <GenreTreeView
          scope="reference"
          handleGenreCreationAction={vi.fn()}
          handleGenreRenameAction={vi.fn()}
          getBackendBaseUrl={getBackendBaseUrl}
          artistSearch={false}
          className="my-root"
        />,
      );
      expect(container.firstElementChild).toHaveClass("my-root");
      expect(container.firstElementChild).not.toHaveClass("mt-4");
    });

    it("sets the region custom properties on the root only with placement=regions", () => {
      const { container, rerender } = render(
        <GenreTreeView
          scope="reference"
          handleGenreCreationAction={vi.fn()}
          handleGenreRenameAction={vi.fn()}
          getBackendBaseUrl={getBackendBaseUrl}
          artistSearch={false}
        />,
      );
      expect(container.firstElementChild?.className).not.toContain("--gtv-center-left");

      rerender(
        <GenreTreeView
          scope="reference"
          handleGenreCreationAction={vi.fn()}
          handleGenreRenameAction={vi.fn()}
          getBackendBaseUrl={getBackendBaseUrl}
          artistSearch={false}
          placement="regions"
        />,
      );
      expect(container.firstElementChild?.className).toContain("--gtv-center-left:var(--layout-center-left)");
    });

    describe("detail edge tab", () => {
      const tabProps = { placement: "regions", selectedGenreUuid: makeGenreUuid("c1") } as const;

      afterEach(() => {
        vi.unstubAllGlobals();
      });

      it("is absent without a selection or outside regions placement", () => {
        renderView({ placement: "regions", onCollapsedChange: vi.fn() });
        expect(screen.queryByRole("button", { name: "Hide panel" })).not.toBeInTheDocument();
        cleanup();
        renderView({ selectedGenreUuid: makeGenreUuid("c1"), onCollapsedChange: vi.fn() });
        expect(screen.queryByRole("button", { name: "Hide panel" })).not.toBeInTheDocument();
      });

      describe("readiness", () => {
        const tabWrapper = () =>
          screen.getByLabelText("Hide panel").closest("[data-detail-panel]") as HTMLElement;

        it("opens the selected entity while the genre playlists load", () => {
          useVisibleGenresMock.mockReturnValue({ data: undefined, isPending: true });
          renderView({ ...tabProps });
          expect(screen.getByLabelText("Hide panel")).toBeInTheDocument();
        });

        it("opens the selected entity before the wheel handoff", () => {
          const raf = stubRaf();
          renderView({ ...tabProps });
          expect(tabWrapper()).toHaveAttribute("data-collapsed", "false");
          act(() => {
            raf.flush();
            raf.flush();
          });
          expect(tabWrapper()).toHaveAttribute("data-collapsed", "false");
        });

        it("offers no edge tab until the panel is shown", () => {
          const raf = stubRaf();
          const overlayPanel = { title: "Artist", content: "Artist body", onClose: vi.fn(), onExpandedChange: vi.fn() };
          renderView({ placement: "regions", onCollapsedChange: vi.fn(), overlayPanel });
          const wrapper = screen.getByText("Artist body").closest("[data-detail-panel]");
          expect(wrapper).toHaveAttribute("data-collapsed", "true");
          for (const name of ["Hide panel", "Extend panel", "Shrink panel"]) {
            expect(screen.queryByRole("button", { name, hidden: true })).not.toBeInTheDocument();
          }
          act(() => {
            raf.flush();
            raf.flush();
          });
          expect(wrapper).toHaveAttribute("data-collapsed", "false");
          expect(screen.getByRole("button", { name: "Hide panel" })).toBeInTheDocument();
          expect(screen.getByRole("button", { name: "Extend panel" })).toBeInTheDocument();
        });
      });

      it("asks the tree to center the selected node again only when the genre panel shrinks", () => {
        const revision = () => treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0].centeringRevision;
        renderView({ ...tabProps, onCollapsedChange: vi.fn() });
        const initial = revision();
        fireEvent.click(screen.getByRole("button", { name: "Extend panel" }));
        expect(revision()).toBe(initial);
        fireEvent.click(screen.getByRole("button", { name: "Shrink panel" }));
        expect(revision()).toBe(initial + 1);
        fireEvent.click(screen.getByRole("button", { name: "Hide panel" }));
        fireEvent.click(screen.getByRole("button", { name: "Show panel" }));
        expect(revision()).toBe(initial + 1);
      });

      it("works uncontrolled when no callbacks are passed", () => {
        renderView(tabProps);
        fireEvent.click(screen.getByRole("button", { name: "Extend panel" }));
        expect(screen.getByRole("button", { name: "Shrink panel" })).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Shrink panel" }));
        fireEvent.click(screen.getByRole("button", { name: "Hide panel" }));
        expect(screen.getByRole("button", { name: "Show panel" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Hide panel" })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Show panel" }));
        expect(screen.getByRole("button", { name: "Hide panel" })).toBeInTheDocument();
      });

      it("marks the left column hidden only while the panel is collapsed", () => {
        const column = () => screen.getByRole("complementary", { hidden: true }).closest(".genre-tree-view");
        renderView({ ...tabProps });
        expect(column()).not.toHaveAttribute("data-left-panel");
        fireEvent.click(screen.getByRole("button", { name: "Hide panel" }));
        expect(column()).toHaveAttribute("data-left-panel", "hidden");
        fireEvent.click(screen.getByRole("button", { name: "Show panel" }));
        expect(column()).not.toHaveAttribute("data-left-panel");
      });

      it("hides or extends the panel from the default state", () => {
        const onCollapsedChange = vi.fn();
        const onExpandedChange = vi.fn();
        renderView({ ...tabProps, collapsed: false, onCollapsedChange, onExpandedChange });
        fireEvent.click(screen.getByRole("button", { name: "Hide panel" }));
        expect(onCollapsedChange).toHaveBeenCalledWith(true);
        fireEvent.click(screen.getByRole("button", { name: "Extend panel" }));
        expect(onExpandedChange).toHaveBeenCalledWith(true);
      });

      it("offers only Show panel while collapsed", () => {
        const onCollapsedChange = vi.fn();
        renderView({ ...tabProps, collapsed: true, onCollapsedChange, onExpandedChange: vi.fn() });
        expect(screen.queryByRole("button", { name: "Hide panel" })).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Extend panel" })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Show panel" }));
        expect(onCollapsedChange).toHaveBeenCalledWith(false);
      });

      it("offers only Shrink panel while expanded", () => {
        const onExpandedChange = vi.fn();
        renderView({ ...tabProps, expanded: true, onCollapsedChange: vi.fn(), onExpandedChange });
        expect(screen.queryByRole("button", { name: "Hide panel" })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Shrink panel" }));
        expect(onExpandedChange).toHaveBeenCalledWith(false);
      });

      it("offers Show panel for a panel both expanded and collapsed", () => {
        renderView({ ...tabProps, expanded: true, collapsed: true, onCollapsedChange: vi.fn() });
        expect(screen.getByRole("button", { name: "Show panel" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Shrink panel" })).not.toBeInTheDocument();
      });

      it("drives an expandable overlay panel instead of the info panel", () => {
        const overlayExpandedChange = vi.fn();
        const infoExpandedChange = vi.fn();
        const overlayPanel = { title: "Artist", content: "x", onClose: vi.fn(), onExpandedChange: overlayExpandedChange };
        const props = { placement: "regions", onCollapsedChange: vi.fn(), onExpandedChange: infoExpandedChange } as const;
        const renderRevealed = (panel: typeof overlayPanel & { expanded?: boolean }) => {
          const raf = stubRaf();
          renderView({ ...props, overlayPanel: panel });
          act(() => {
            raf.flush();
            raf.flush();
          });
        };
        renderRevealed(overlayPanel);
        fireEvent.click(screen.getByRole("button", { name: "Extend panel" }));
        expect(overlayExpandedChange).toHaveBeenCalledWith(true);
        expect(infoExpandedChange).not.toHaveBeenCalled();
        cleanup();
        renderRevealed({ ...overlayPanel, expanded: true });
        fireEvent.click(screen.getByRole("button", { name: "Shrink panel" }));
        expect(overlayExpandedChange).toHaveBeenCalledWith(false);
      });

      it("ignores a non-expandable overlay panel", () => {
        renderView({
          placement: "regions",
          onCollapsedChange: vi.fn(),
          overlayPanel: { title: "About", content: "x", onClose: vi.fn() },
        });
        expect(screen.queryByRole("button", { name: "Hide panel" })).not.toBeInTheDocument();
      });
    });

    it("shows the display options group by default", () => {
      renderView();
      expect(screen.getByRole("group", { name: "Tree display options" })).toBeInTheDocument();
    });

    it("hides the display options group when showDisplayOptions is false", () => {
      renderView({ showDisplayOptions: false });
      expect(screen.queryByRole("group", { name: "Tree display options" })).not.toBeInTheDocument();
    });
  });

  describe("rotation and toolbar toggles", () => {
    it("default to off and are passed through to the wheel view", () => {
      useVisibleGenresMock.mockReturnValue({
        data: [popRoot, makeGenre()],
        isPending: false,
      });
      renderView();


      expect(treeWheelRadialPopCorePropsMock.mock.calls[0][0].allowWheelRotation).toBe(
        false,
      );
    });

    it("toggle on and pass through to the wheel view", () => {
      useVisibleGenresMock.mockReturnValue({
        data: [popRoot, makeGenre()],
        isPending: false,
      });
      renderView();

      fireEvent.click(screen.getByRole("button", { name: "Rotation" }));

      expect(
        treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0].allowWheelRotation,
      ).toBe(true);
    });

    it("pass through to the pop-core view", () => {
      useVisibleGenresMock.mockReturnValue({
        data: [
          makeGenre({
            uuid: makeGenreUuid("c1"),
            name: "Mainstream Pop",
            parent: null,
          }),
        ],
        isPending: false,
      });
      renderView();

      fireEvent.click(screen.getByRole("button", { name: "Rotation" }));

      expect(
        treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0]
          .allowWheelRotation,
      ).toBe(true);
    });


  });


  it("refuses an invalid scope: GenreTreeView is reference-only", () => {
    const invalid = "invalid" as const;
    // @ts-expect-error GenreTreeView is reference-only: any other scope is a type error
    const props: GenreTreeViewProps = { scope: invalid, handleGenreCreationAction: vi.fn(), handleGenreRenameAction: vi.fn(), getBackendBaseUrl, artistSearch: false };
    expect(props.scope).toBe("invalid");
    expect(() => assertReferenceScope(invalid)).toThrow(/reference scope/);
  });

  it("requires focusNodeId and onFocusNodeChange together at the type level", () => {
    const base = {
      scope: "reference",
      handleGenreCreationAction: vi.fn(),
      handleGenreRenameAction: vi.fn(),
      getBackendBaseUrl,
      artistSearch: false,
    } as const;
    // @ts-expect-error focusNodeId without onFocusNodeChange
    const focusOnly: GenreTreeViewProps = { ...base, focusNodeId: makeGenreUuid("c1") };
    // @ts-expect-error onFocusNodeChange without focusNodeId
    const callbackOnly: GenreTreeViewProps = { ...base, onFocusNodeChange: vi.fn() };
    expect([focusOnly, callbackOnly]).toHaveLength(2);
  });


  describe("genreless is a selection, not a tree node", () => {
    const pop = makeGenre({
      uuid: makeGenreUuid("c1"),
      name: "Mainstream Pop",
      parent: null,
    });
    beforeEach(() => {
      // Genreless is a selection (`genre: "genreless"`), not a genre node: the tree data carries no such entry.
      useVisibleGenresMock.mockReturnValue({ data: [pop], isPending: false });
    });

    it("keeps the pop-core view to genre nodes only", () => {
      renderView({});

      expect(treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0].nodes.map((node: { uuid: string }) => node.uuid)).toEqual([pop.uuid]);
    });

  });

  describe("unaccepted roots", () => {
    const pop = makeGenre({
      uuid: makeGenreUuid("c1"),
      name: "Mainstream Pop",
      parent: null,
    });
    const unacceptedRoot = makeGenre({
      uuid: makeGenreUuid("c2"),
      name: "Imported Root",
      parent: null,
      isUnacceptedRoot: true,
    });
    const unacceptedChild = makeGenre({
      uuid: makeGenreUuid("c3"),
      name: "Imported Child",
      parent: makeGenreUuid("c2"),
    });

    beforeEach(() => {
      useVisibleGenresMock.mockReturnValue({
        data: [pop, unacceptedRoot, unacceptedChild],
        isPending: false,
      });
    });

    function searchImported() {
      fireEvent.change(screen.getByLabelText("Search"), { target: { value: "imported" } });
    }


    it("hides them and their subtree from the pop-core view", () => {
      renderView({});

      expect(treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0].nodes.map((node: { uuid: string }) => node.uuid)).toEqual([pop.uuid]);
    });


  });

  describe("pop-core view", () => {



    it("passes readOnly through to the pop-core tree component", () => {
      useVisibleGenresMock.mockReturnValue({
        data: [
          makeGenre({
            uuid: makeGenreUuid("c1"),
            name: "Mainstream Pop",
            parent: null,
          }),
        ],
        isPending: false,
      });
      renderView({ readOnly: true });


      expect(treeWheelRadialPopCorePropsMock.mock.calls[0][0].readOnly).toBe(
        true,
      );
    });

    it("never mounts the pop-core tree — not even transiently — when data loads with no 'Mainstream Pop' root", () => {
      useVisibleGenresMock.mockReturnValue({
        data: undefined,
        isPending: true,
      });
      const props: GenreTreeViewProps = {
        scope: "reference",
        handleGenreCreationAction: vi.fn(),
        handleGenreRenameAction: vi.fn(),
        getBackendBaseUrl,
        artistSearch: false,
      };
      const { rerender } = render(<GenreTreeView {...props} />);

      // Loading finishes on data with no "Mainstream Pop" root. GenrePlaylistTreeWheelRadialPopCore
      // throws on mount without that root, so it must never be rendered here, not even for one commit.
      useVisibleGenresMock.mockReturnValue({
        data: [
          makeGenre({
            uuid: makeGenreUuid("c1"),
            name: "Rock",
            parent: null,
          }),
        ],
        isPending: false,
      });
      rerender(<GenreTreeView {...props} />);

      expect(treeWheelRadialPopCorePropsMock).not.toHaveBeenCalled();
      expect(screen.queryByTestId("tree-wheel-radial-pop-core")).not.toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent("no 'Mainstream Pop' root");
    });
  });

  describe("skeleton-to-graph handoff", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("keeps a wheel skeleton visible with no gap across the loading-to-pop-core handoff", () => {
      useVisibleGenresMock.mockReturnValue({
        data: undefined,
        isPending: true,
      });
      const props: GenreTreeViewProps = {
        scope: "reference",
        handleGenreCreationAction: vi.fn(),
        handleGenreRenameAction: vi.fn(),
        getBackendBaseUrl,
        artistSearch: false,
      };
      const { rerender } = render(<GenreTreeView {...props} />);

      expect(
        screen.getByTestId("genre-tree-wheel-skeleton"),
      ).toBeInTheDocument();

      useVisibleGenresMock.mockReturnValue({
        data: [
          makeGenre({
            uuid: makeGenreUuid("c1"),
            name: "Mainstream Pop",
            parent: null,
          }),
        ],
        isPending: false,
      });
      rerender(<GenreTreeView {...props} />);

      // The real pop-core tree has mounted (so it can compute its own layout/fit), but the
      // skeleton is still on top of it — nothing unmounts in between, so there's no frame where
      // neither is shown, and the skeleton itself hasn't changed.
      expect(
        screen.getByTestId("genre-tree-wheel-skeleton"),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId("tree-wheel-radial-pop-core"),
      ).toBeInTheDocument();
    });

    it("reveals the pop-core graph and drops the skeleton only once the graph has had time to settle", () => {
      const raf = stubRaf();
      useVisibleGenresMock.mockReturnValue({
        data: [
          makeGenre({
            uuid: makeGenreUuid("c1"),
            name: "Mainstream Pop",
            parent: null,
          }),
        ],
        isPending: false,
      });
      renderView();

      // Handoff still hiding the graph behind its own skeleton right after mount.
      expect(
        screen.getByTestId("genre-tree-wheel-skeleton"),
      ).toBeInTheDocument();

      act(() => {
        raf.flush();
        raf.flush();
      });

      expect(
        screen.queryByTestId("genre-tree-wheel-skeleton"),
      ).not.toBeInTheDocument();
      expect(
        screen.getByTestId("tree-wheel-radial-pop-core"),
      ).toBeInTheDocument();
    });

  });

  describe("genre panel body", () => {
    function selectGenre(id = makeGenreUuid("c1")) {
      act(() => {
        treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0].onSelectedNodeChange({ id });
      });
    }

    function sectionOrder() {
      const labels = ["Essential tracks", "Summary", "Family", "Ancestors"];
      return labels.flatMap((label) => screen.queryAllByText(label, { exact: true }))
        .sort((a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1)
        .map((element) => element.textContent);
    }

    function mockOverview(overviews: Record<string, Record<string, unknown>>) {
      useFetchGenreOverviewMock.mockImplementation((id: string | null) => {
        const overview = Object.entries(overviews).find(([key]) => makeGenreUuid(key) === id)?.[1];
        return overview
          ? { data: { uuid: id, name: "", summary: null, ...overview }, isPending: false }
          : { data: undefined, isPending: false };
      });
    }

    beforeEach(() => {
      useVisibleGenresMock.mockReturnValue({
        data: [popRoot,
          makeGenre({ uuid: makeGenreUuid("c1") }),
          makeGenre({ uuid: makeGenreUuid("c2") }),
          makeGenre({ uuid: makeGenreUuid("c3") }),
        ],
        isPending: false,
      });
    });

    it("fetches the overview for the rendered node's criteria uuid", () => {
      renderView();
      selectGenre();

      expect(useFetchGenreOverviewMock).toHaveBeenCalledWith(makeGenreUuid("c1"));
    });

    it("keeps Family and Ancestors for a genre with no overview", () => {
      renderView();
      selectGenre(makeGenreUuid("c2"));

      expect(screen.getByText("Family")).toBeInTheDocument();
      expect(screen.queryByText("Summary")).not.toBeInTheDocument();
    });

    it("places Family right after the Summary", () => {
      mockOverview({ c1: { summary: "Loud guitars", essentialSongs: [] } });
      renderView();
      selectGenre();

      expect(sectionOrder()).toEqual(["Summary", "Family", "Essential tracks"]);
    });

    it("places Ancestors after Family or in the aside", () => {
      const scope = "reference" as const;
      useVisibleGenresMock.mockReturnValue({
        data: [popRoot,
          makeGenre({ uuid: makeGenreUuid("c1") }),
          makeGenre({
            uuid: makeGenreUuid("c4"),
            name: "Bebop",
            parent: makeGenreUuid("c1"),
          }),
        ],
        isPending: false,
      });
      mockOverview({ c4: { summary: "Fast jazz", essentialSongs: [] } });
      const onSelectedGenreUuidChange = vi.fn();
      vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
      try {
        renderView({ scope, onSelectedGenreUuidChange });
        selectGenre(makeGenreUuid("c4"));

        expect(sectionOrder()).toEqual(["Summary", "Family", "Ancestors", "Essential tracks"]);
        fireEvent.click(screen.getByRole("button", { name: "Extend panel" }));
        expect(sectionOrder()).toEqual(["Ancestors", "Summary", "Family", "Essential tracks"]);
        fireEvent.click(screen.getByRole("button", { name: "Shrink panel" }));
        expect(sectionOrder()).toEqual(["Summary", "Family", "Ancestors", "Essential tracks"]);
        if (scope === "reference") {
          const graph = within(screen.getByRole("list", { name: "Genre ancestry" }));
          expect(graph.getByText("Bebop")).toHaveAccessibleDescription("Parents: Jazz");
          const jazz = graph.getByRole("button", { name: "Jazz" });
          expect(jazz).toHaveStyle({ "background-color": "#336699", color: "#ffffff" });
          fireEvent.click(jazz);
          expect(onSelectedGenreUuidChange).toHaveBeenLastCalledWith(makeGenreUuid("c1"));
        } else {
          expect(screen.queryByRole("list", { name: "Genre ancestry" })).not.toBeInTheDocument();
        }
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("shows Family after the Summary skeleton while the overview loads", () => {
      useFetchGenreOverviewMock.mockReturnValue({ data: undefined, isPending: true });
      renderView();
      selectGenre();

      expect(sectionOrder()).toEqual(["Summary", "Family"]);
    });

    it("renders essential tracks and consumer detail extras", () => {
      mockOverview({
        c1: {
          name: "Jazz",
          essentialSongs: [
            { uuid: "t1", title: "Track One", artists: null },
            { uuid: "t2", title: "Track Two", artists: null },
          ],
        },
      });
      renderView({
        renderGenreDetailExtras: (overview) => <p>Extra for {overview.name}</p>,
      });
      selectGenre();

      expect(screen.getByText("Track One")).toBeInTheDocument();
      expect(screen.getByText("Track Two")).toBeInTheDocument();
      expect(screen.getByText("Extra for Jazz")).toBeInTheDocument();
    });

    it("omits the essential tracks section when the scope's overview has none", () => {
      mockOverview({ c1: { summary: "Loud guitars" } });
      renderView();
      selectGenre();

      expect(screen.getByText("Loud guitars")).toBeInTheDocument();
      expect(screen.queryByText("Essential tracks")).not.toBeInTheDocument();
    });

    it("renders the genre summary", () => {
      mockOverview({ c1: { summary: "Improvised music with swung rhythms." } });
      renderView();
      selectGenre();

      expect(screen.getByText("Improvised music with swung rhythms.")).toBeInTheDocument();
    });

    it("renders the overview of whichever node the panel shows (e.g. info-panel chip navigation)", () => {
      mockOverview({ c1: { summary: "Jazz summary" }, c2: { summary: "Blues summary" } });
      renderView();
      selectGenre(makeGenreUuid("c2"));

      expect(screen.getByText("Blues summary")).toBeInTheDocument();
      expect(screen.queryByText("Jazz summary")).not.toBeInTheDocument();
    });

    it("renders a skeleton while the overview is loading", () => {
      useFetchGenreOverviewMock.mockReturnValue({ data: undefined, isPending: true });
      renderView();
      selectGenre();

      expect(screen.getByTestId("genre-detail-extras-skeleton")).toBeInTheDocument();
    });

    it("renders only Family when the overview failed to load", () => {
      renderView();
      selectGenre();

      expect(screen.queryByText("Summary")).not.toBeInTheDocument();
      expect(screen.getByText("Family")).toBeInTheDocument();
    });

    it("renders blank summary and essential tracks placeholders when there is no summary, and no essential tracks", () => {
      mockOverview({ c1: { essentialSongs: [] } });
      renderView();
      selectGenre();

      expect(screen.getByText("Summary")).toBeInTheDocument();
      expect(screen.getByText("Essential tracks")).toBeInTheDocument();
      expect(screen.getAllByText("—")).toHaveLength(2);
    });

    // The panel shell may subscribe to a disabled query before a genre is selected.
    it("keeps the overview query disabled without a selected genre", () => {
      renderView();

      expect(useFetchGenreOverviewMock.mock.calls.every(([id]) => id === null)).toBe(true);
    });
  });

  describe("hover prefetch", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      useVisibleGenresMock.mockReturnValue({
        data: [popRoot,
          makeGenre({ uuid: makeGenreUuid("c1") }),
          makeGenre({ uuid: makeGenreUuid("c2") }),
          makeGenre({ uuid: makeGenreUuid("c3") }),
        ],
        isPending: false,
      });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    function hover(id: string) {
      treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0].onNodeHover({ id });
    }

    it("prefetches the hovered node's overview once the pointer rests", () => {
      renderView();

      hover(makeGenreUuid("c1"));
      expect(prefetchGenreOverviewMock).not.toHaveBeenCalled();
      vi.advanceTimersByTime(100);

      expect(prefetchGenreOverviewMock).toHaveBeenCalledExactlyOnceWith(makeGenreUuid("c1"));
    });

    it("only prefetches the last node when the pointer sweeps across rows", () => {
      renderView();

      hover(makeGenreUuid("c1"));
      vi.advanceTimersByTime(50);
      hover(makeGenreUuid("c2"));
      vi.advanceTimersByTime(100);

      expect(prefetchGenreOverviewMock).toHaveBeenCalledExactlyOnceWith(makeGenreUuid("c2"));
    });

    it("doesn't prefetch a genre that is not in the visible tree", () => {
      renderView();

      hover(makeGenreUuid("c1"));
      hover(makeGenreUuid("missing"));
      vi.advanceTimersByTime(100);

      expect(prefetchGenreOverviewMock).not.toHaveBeenCalled();
    });

    it("cancels a pending prefetch on unmount", () => {
      renderView();

      hover(makeGenreUuid("c1"));
      cleanup();
      vi.advanceTimersByTime(100);

      expect(prefetchGenreOverviewMock).not.toHaveBeenCalled();
    });

    it("passes onNodeHover to the pop-core tree", () => {
      useVisibleGenresMock.mockReturnValue({
        data: [makeGenre({ uuid: makeGenreUuid("c1"), name: "Mainstream Pop", parent: null })],
        isPending: false,
      });
      renderView();

      expect(treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0].onNodeHover).toEqual(expect.any(Function));
    });
  });

  describe("genre search", () => {
    it("selecting a search result updates the info panel the same way a node click does", () => {
      useVisibleGenresMock.mockReturnValue({
        data: [popRoot, makeGenre({ uuid: makeGenreUuid("c1"), name: "Jazz" })],
        isPending: false,
      });
      useFetchGenreOverviewMock.mockImplementation((id: string | null) =>
        id === makeGenreUuid("c1")
          ? {
              data: { uuid: makeGenreUuid("c1"), name: "Jazz", summary: "Improvised music with swung rhythms.", essentialSongs: [] },
              isPending: false,
            }
          : { data: undefined, isPending: false },
      );
      renderView();

      fireEvent.change(screen.getByRole("combobox", { name: "Search" }), {
        target: { value: "Jazz" },
      });
      fireEvent.mouseDown(screen.getByRole("option", { name: "Jazz" }));


      expect(screen.getByText("Improvised music with swung rhythms.")).toBeInTheDocument();
    });

    it("passes the selected node id through to the active tree renderer for highlighting", () => {
      useVisibleGenresMock.mockReturnValue({
        data: [popRoot, makeGenre({ uuid: makeGenreUuid("c1"), name: "Jazz" })],
        isPending: false,
      });
      renderView();

      fireEvent.change(screen.getByRole("combobox", { name: "Search" }), {
        target: { value: "Jazz" },
      });
      fireEvent.mouseDown(screen.getByRole("option", { name: "Jazz" }));

      expect(treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0].selectedNodeId).toBe(makeGenreUuid("c1"));
    });

    it("fills the search bar with the selected genre's name and clears everything on ✕", () => {
      useVisibleGenresMock.mockReturnValue({
        data: [popRoot, makeGenre({ uuid: makeGenreUuid("c1"), name: "Jazz" })],
        isPending: false,
      });
      renderView();
      const input = screen.getByRole("combobox", { name: "Search" });

      fireEvent.change(input, { target: { value: "Ja" } });
      fireEvent.mouseDown(screen.getByRole("option", { name: "Jazz" }));

      expect(input).toHaveValue("Jazz");
      expect(screen.getByRole("button", { name: "Close" })).toHaveClass("md:[&:not([data-sheet-viewport]_*)]:hidden");

      fireEvent.click(screen.getByRole("button", { name: "Close panel" }));

      expect(input).toHaveValue("");
      expect(treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0].selectedNodeId).toBeNull();
    });

    it("offers the close cross only while a panel is open", () => {
      useVisibleGenresMock.mockReturnValue({
        data: [popRoot, makeGenre({ uuid: makeGenreUuid("c1"), name: "Jazz" })],
        isPending: false,
      });
      renderView();

      fireEvent.change(screen.getByRole("combobox", { name: "Search" }), { target: { value: "Ja" } });

      expect(screen.queryByRole("button", { name: "Close panel" })).not.toBeInTheDocument();
    });

    function openBand(id: string) {
      act(() => {
        treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0].onSelectedNodeChange({ id });
      });
    }

    it("plays the selected genre from the action band's Play button", async () => {
      const jazz = makeGenre({ uuid: makeGenreUuid("c1"), name: "Jazz" });
      useVisibleGenresMock.mockReturnValue({ data: [popRoot, jazz], isPending: false });
      renderView();

      fireEvent.change(screen.getByRole("combobox", { name: "Search" }), { target: { value: "Ja" } });
      fireEvent.mouseDown(screen.getByRole("option", { name: "Jazz" }));
      openBand(makeGenreUuid("c1"));
      fireEvent.click(screen.getByRole("button", { name: /^Global3/ }));

      await waitFor(() =>
        expect(playNewTrackListFromGenreSelectionMock).toHaveBeenCalledWith(
          expect.objectContaining({ genre: makeGenreUuid("c1"), selection: { coverage: "genreAndSubgenres", subgenres: "global" } }),
          "reference",
          expect.objectContaining({ label: "Jazz" }),
        ),
      );
    });

    it("pauses instead of reloading when the selected genre is already the playing tracklist", () => {
      const jazz = makeGenre({ uuid: makeGenreUuid("c1"), name: "Jazz" });
      useVisibleGenresMock.mockReturnValue({ data: [popRoot, jazz], isPending: false });
      trackListState.value = {
        origin: {
          type: "GENRE_SELECTION",
          scope: "reference",
          selection: { genre: makeGenreUuid("c1"), selection: { coverage: "genreAndSubgenres", subgenres: "global" } },
        },
      };
      renderView();

      fireEvent.change(screen.getByRole("combobox", { name: "Search" }), { target: { value: "Ja" } });
      fireEvent.mouseDown(screen.getByRole("option", { name: "Jazz" }));
      openBand(makeGenreUuid("c1"));
      fireEvent.click(screen.getByRole("button", { name: /^Global3/ }));

      expect(setIsPlayingMock).toHaveBeenCalledWith(true);
      expect(playNewTrackListFromGenreSelectionMock).not.toHaveBeenCalled();
      trackListState.value = null;
    });

    it("hands a failed genre play to the mutation fallback without logging it", async () => {
      const jazz = makeGenre({ uuid: makeGenreUuid("c1"), name: "Jazz" });
      useVisibleGenresMock.mockReturnValue({ data: [popRoot, jazz], isPending: false });
      const failure = new Error("boom");
      playNewTrackListFromGenreSelectionMock.mockRejectedValueOnce(failure);
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
      renderView();

      fireEvent.change(screen.getByRole("combobox", { name: "Search" }), { target: { value: "Ja" } });
      fireEvent.mouseDown(screen.getByRole("option", { name: "Jazz" }));
      openBand(makeGenreUuid("c1"));
      fireEvent.click(screen.getByRole("button", { name: /^Global3/ }));

      await waitFor(() => expect(playNewTrackListFromGenreSelectionMock).toHaveBeenCalledTimes(1));
      expect(errorSpy).not.toHaveBeenCalled();
      errorSpy.mockRestore();
    });

    it("zooms from the action band in pop-core when the selected genre has children", () => {
      const parent = makeGenre({ uuid: makeGenreUuid("c1"), name: "Mainstream Pop" });
      const child = makeGenre({
        uuid: makeGenreUuid("c2"),
        name: "Bebop",
        parent: makeGenreUuid("c1"),
        side: "pop",
      });
      useVisibleGenresMock.mockReturnValue({ data: [parent, child], isPending: false });
      const onFocusNodeChange = vi.fn();
      renderView({ focusNodeId: null, onFocusNodeChange });

      fireEvent.change(screen.getByRole("combobox", { name: "Search" }), { target: { value: "Main" } });
      fireEvent.mouseDown(screen.getByRole("option", { name: "Mainstream Pop" }));
      fireEvent.click(screen.getByRole("button", { name: "Focus" }));

      expect(onFocusNodeChange).toHaveBeenCalledWith(makeGenreUuid("c1"), "zoom-in");
    });

    it("zooms from the action band in pop-core when the selected genre has several pop children", () => {
      const parent = makeGenre({ uuid: makeGenreUuid("c1"), name: "Mainstream Pop" });
      const bebop = makeGenre({ uuid: makeGenreUuid("c2"), name: "Bebop", parent: makeGenreUuid("c1"), side: "pop" });
      const synthpop = makeGenre({ uuid: makeGenreUuid("c3"), name: "Synthpop", parent: makeGenreUuid("c1"), side: "pop" });
      useVisibleGenresMock.mockReturnValue({ data: [parent, bebop, synthpop], isPending: false });
      const onFocusNodeChange = vi.fn();
      renderView({ focusNodeId: null, onFocusNodeChange });

      fireEvent.change(screen.getByRole("combobox", { name: "Search" }), { target: { value: "Main" } });
      fireEvent.mouseDown(screen.getByRole("option", { name: "Mainstream Pop" }));
      fireEvent.click(screen.getByRole("button", { name: "Focus" }));

      expect(onFocusNodeChange).toHaveBeenCalledWith(makeGenreUuid("c1"), "zoom-in");
    });

    it("wires the action band's Add, Rename and Parent actions to the host callbacks", () => {
      const jazz = makeGenre({ uuid: makeGenreUuid("c1"), name: "Jazz" });
      useVisibleGenresMock.mockReturnValue({ data: [popRoot, jazz], isPending: false });
      const props = renderView();
      openBand(makeGenreUuid("c1"));

      fireEvent.click(screen.getByRole("button", { name: "Add" }));
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      fireEvent.click(screen.getByRole("button", { name: "Parent" }));

      expect(props.handleGenreCreationAction).toHaveBeenCalledWith(expect.objectContaining({ uuid: makeGenreUuid("c1") }));
      expect(props.handleGenreRenameAction).toHaveBeenCalledWith(expect.objectContaining({ uuid: makeGenreUuid("c1") }));
      expect(showPopupMock).toHaveBeenCalledOnce();
    });

    describe("change parent popup", () => {
      const jazz = makeGenre({ uuid: makeGenreUuid("c1"), name: "Jazz" });
      const rock = makeGenre({ uuid: makeGenreUuid("c3"), name: "Rock" });

      it("shows the popup through the popup context", () => {
        useVisibleGenresMock.mockReturnValue({ data: [popRoot, jazz, rock], isPending: false });
        renderView();
        openBand(makeGenreUuid("c1"));
        fireEvent.click(screen.getByRole("button", { name: "Parent" }));

        const popup = showPopupMock.mock.calls[0][0];
        expect(popup.type).toBe(ChangeParentPopup);
        expect(popup.props).toMatchObject({
          node: expect.objectContaining({ uuid: makeGenreUuid("c1") }),
          classification: expect.objectContaining({ rootIds: expect.any(Array) }),
          scope: "reference",
          getBackendBaseUrl,
          onClose: hidePopupMock,
        });
      });

      it("hands onParentChanged to the popup", () => {
        const onParentChanged = vi.fn();
        useVisibleGenresMock.mockReturnValue({ data: [popRoot, jazz, rock], isPending: false });
        renderView({ onParentChanged });
        openBand(makeGenreUuid("c1"));
        fireEvent.click(screen.getByRole("button", { name: "Parent" }));

        expect(showPopupMock.mock.calls[0][0].props.onParentChanged).toBe(onParentChanged);
      });

      it("does not hand a reparent mode to the tree components", () => {
        useVisibleGenresMock.mockReturnValue({ data: [popRoot, jazz, rock], isPending: false });
        renderView();

        const props = treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0];
        expect(props.reparentingGenreUuid).toBeUndefined();
        expect(props.onReparentRequest).toBeUndefined();
      });
    });

    describe("side toggle", () => {
      const root = makeGenre({ uuid: makeGenreUuid("c1"), name: "Jazz" });
      const bebop = makeGenre({
        uuid: makeGenreUuid("c2"),
        name: "Bebop",
        parent: makeGenreUuid("c1"),
        side: "core",
      });
      const smoothJazz = makeGenre({
        uuid: makeGenreUuid("c3"),
        name: "Smooth Jazz",
        parent: makeGenreUuid("c1"),
        side: "pop",
      });
      const hardBop = makeGenre({
        uuid: makeGenreUuid("c4"),
        name: "Hard Bop",
        parent: makeGenreUuid("c2"),
      });

      function openWheelBand(nodeId: string, props: Parameters<typeof renderView>[0] = {}) {
        useVisibleGenresMock.mockReturnValue({ data: [popRoot, root, bebop, smoothJazz, hardBop], isPending: false });
        renderView(props);
        openBand(nodeId);
      }

      it("flips a root's pop child to core", () => {
        openWheelBand(makeGenreUuid("c3"));
        fireEvent.click(screen.getByRole("button", { name: "Make core" }));

        expect(updateGenreMock).toHaveBeenCalledWith({ uuid: makeGenreUuid("c3"), data: { side: "core" } });
      });

      it("marks only the updating genre's action pending", () => {
        updateGenreState.updatingUuids = [makeGenreUuid("c3")];
        try {
          openWheelBand(makeGenreUuid("c3"));
          expect(screen.getByRole("button", { name: "Make core" })).toBeDisabled();
          expect(screen.getByText("Updating side…")).toBeInTheDocument();

          openBand(makeGenreUuid("c2"));
          expect(screen.getByRole("button", { name: "Make pop" })).toBeInTheDocument();
          expect(screen.queryByText("Updating side…")).not.toBeInTheDocument();
        } finally {
          updateGenreState.updatingUuids = [];
        }
      });

      it("disables Make pop when the root already has a pop child", () => {
        openWheelBand(makeGenreUuid("c2"));

        const toggle = screen.getByRole("button", { name: "Make pop" });
        expect(toggle).toBeDisabled();
        expect(toggle).toHaveAttribute("title", "Smooth Jazz is already the pop side of Jazz");
      });

      it("enables Make pop when no sibling is pop", () => {
        useVisibleGenresMock.mockReturnValue({ data: [popRoot, root, bebop], isPending: false });
        renderView();
        openBand(makeGenreUuid("c2"));
        fireEvent.click(screen.getByRole("button", { name: "Make pop" }));

        expect(updateGenreMock).toHaveBeenCalledWith({ uuid: makeGenreUuid("c2"), data: { side: "pop" } });
      });

      it("is hidden for roots and deeper descendants", () => {
        openWheelBand(makeGenreUuid("c1"));
        expect(screen.queryByRole("button", { name: /^Make (pop|core)$/ })).not.toBeInTheDocument();
        cleanup();

        openWheelBand(makeGenreUuid("c4"));
        expect(screen.queryByRole("button", { name: /^Make (pop|core)$/ })).not.toBeInTheDocument();
      });

      it("is hidden when read-only", () => {
        openWheelBand(makeGenreUuid("c3"), { readOnly: true });

        expect(screen.queryByRole("button", { name: "Make core" })).not.toBeInTheDocument();
      });
    });

    it("hides the mutating band actions when read-only", () => {
      useVisibleGenresMock.mockReturnValue({ data: [popRoot, makeGenre()], isPending: false });
      renderView({ readOnly: true });
      openBand(makeGenreUuid("c1"));

      expect(screen.queryByRole("button", { name: "Add" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Rename" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Parent" })).not.toBeInTheDocument();
    });

    it("returns to the previously selected genre from the search field's Previous button", () => {
      useVisibleGenresMock.mockReturnValue({
        data: [popRoot,
          makeGenre({ uuid: makeGenreUuid("c1"), name: "Jazz" }),
          makeGenre({ uuid: makeGenreUuid("c2"), name: "Blues" }),
        ],
        isPending: false,
      });
      renderView();
      expect(screen.queryByRole("button", { name: "Previous" })).not.toBeInTheDocument();

      openBand(makeGenreUuid("c1"));
      openBand(makeGenreUuid("c2"));
      fireEvent.click(screen.getByRole("button", { name: "Previous" }));

      expect(screen.getByRole("combobox", { name: "Search" })).toHaveValue("Jazz");
    });

    it("follows a controlled selectedNodeId and reports user selections without owning them", () => {
      useVisibleGenresMock.mockReturnValue({
        data: [popRoot,
          makeGenre({ uuid: makeGenreUuid("c1"), name: "Jazz" }),
          makeGenre({ uuid: makeGenreUuid("c2"), name: "Blues" }),
        ],
        isPending: false,
      });
      const onSelectedGenreUuidChange = vi.fn();
      const props: GenreTreeViewProps = {
        scope: "reference",
        handleGenreCreationAction: vi.fn(),
        handleGenreRenameAction: vi.fn(),
        getBackendBaseUrl,
        artistSearch: false,
        selectedGenreUuid: makeGenreUuid("c1"),
        onSelectedGenreUuidChange,
      };
      const { rerender } = render(<GenreTreeView {...props} />);
      const input = screen.getByRole("combobox", { name: "Search" });

      expect(treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0].selectedNodeId).toBe(makeGenreUuid("c1"));
      expect(input).toHaveValue("Jazz");

      act(() => {
        treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0].onSelectedNodeChange({ id: makeGenreUuid("c2") });
      });

      expect(onSelectedGenreUuidChange).toHaveBeenCalledWith(makeGenreUuid("c2"));
      expect(treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0].selectedNodeId).toBe(makeGenreUuid("c1"));

      rerender(<GenreTreeView {...props} selectedGenreUuid={makeGenreUuid("c2")} />);

      expect(treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0].selectedNodeId).toBe(makeGenreUuid("c2"));
      expect(input).toHaveValue("Blues");
    });

    it("shows the name of a genre selected from the tree in the search bar", () => {
      useVisibleGenresMock.mockReturnValue({
        data: [popRoot, makeGenre({ uuid: makeGenreUuid("c1"), name: "Jazz" })],
        isPending: false,
      });
      renderView();

      act(() => {
        treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0].onSelectedNodeChange({ id: makeGenreUuid("c1") });
      });

      expect(screen.getByRole("combobox", { name: "Search" })).toHaveValue("Jazz");
      expect(treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0].selectedNodeId).toBe(makeGenreUuid("c1"));
    });
  });
  describe("below md", () => {
    let matchMediaSpy: MockInstance<typeof window.matchMedia>;

    beforeEach(() => {
      matchMediaSpy = vi.spyOn(window, "matchMedia").mockImplementation(
        (query: string) =>
          ({ matches: query === SHEET_VIEWPORT_QUERY, media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList,
      );
      useVisibleGenresMock.mockReturnValue({
        data: [popRoot, makeGenre({ uuid: makeGenreUuid("c1"), name: "Jazz" })],
        isPending: false,
      });
    });

    afterEach(() => {
      matchMediaSpy.mockRestore();
    });

    function selectJazz() {
      fireEvent.change(screen.getByRole("combobox", { name: "Search" }), { target: { value: "Ja" } });
      fireEvent.mouseDown(screen.getByRole("option", { name: "Jazz" }));
    }

    it("leaves the search field empty and offers no search Close button for the selected genre", () => {
      renderView();
      selectJazz();

      expect(screen.getByRole("combobox", { name: "Search" })).toHaveValue("");
      expect(screen.queryByRole("button", { name: "Close panel" })).not.toBeInTheDocument();
    });

    it("closes the selected genre from the panel's own Close button", () => {
      renderView();
      selectJazz();

      fireEvent.click(screen.getByRole("button", { name: "Close" }));

      expect(treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0].selectedNodeId).toBeNull();
    });
  });

  describe("artist search", () => {
    const artist = {
      uuid: "ar1",
      name: "Taylor Swift",
      disambiguation: "US singer",
      type: "person",
      country: "US",
      beginYear: 1989,
      endYear: null,
      matchedAlias: "T-Swizzle",
      recordingCount: 120,
    };

    function renderWithArtists(extra: { onArtistSelect?: (a: unknown) => void; artistSearchBaseUrl?: () => string } = {}) {
      const onArtistSelect = extra.onArtistSelect ?? vi.fn();
      render(
        <GenreTreeView
          scope="reference"
          handleGenreCreationAction={vi.fn()}
          handleGenreRenameAction={vi.fn()}
          getBackendBaseUrl={getBackendBaseUrl}
          onArtistSelect={onArtistSelect}
          artistSearchBaseUrl={extra.artistSearchBaseUrl}
        />,
      );
      return onArtistSelect;
    }

    it("lists matching artists under an Artists heading and reports the picked one", () => {
      useArtistSearchMock.mockReturnValue({ artists: [artist], isError: false, settled: true });
      const onArtistSelect = renderWithArtists();

      fireEvent.change(screen.getByRole("combobox", { name: "Search" }), { target: { value: "taylor" } });

      expect(screen.getByText("Artists")).toBeInTheDocument();
      expect(screen.getByText(/also known as T-Swizzle/)).toBeInTheDocument();
      fireEvent.mouseDown(screen.getByRole("option", { name: /Taylor Swift/ }));
      expect(onArtistSelect).toHaveBeenCalledWith(artist);
    });

    it.each([
      ["a failed search", { artists: [], isError: true, settled: true }, "Search failed"],
      ["an empty settled search", { artists: [], isError: false, settled: true }, "No artists found"],
    ])("reports %s in the status line", (_name, result, status) => {
      useArtistSearchMock.mockReturnValue(result);
      renderWithArtists();

      fireEvent.change(screen.getByRole("combobox", { name: "Search" }), { target: { value: "zzz" } });

      expect(screen.getByRole("status")).toHaveTextContent(status);
    });

    it("queries the artist backend given by artistSearchBaseUrl", () => {
      const artistBaseUrl = () => "https://grow.example.com";
      renderWithArtists({ artistSearchBaseUrl: artistBaseUrl });

      fireEvent.change(screen.getByRole("combobox", { name: "Search" }), { target: { value: "taylor" } });

      expect(useArtistSearchMock).toHaveBeenLastCalledWith(artistBaseUrl, "taylor");
    });

    it("falls back to getBackendBaseUrl when no artist base url is given", () => {
      renderWithArtists();

      expect(useArtistSearchMock).toHaveBeenLastCalledWith(getBackendBaseUrl, "");
    });

    it("shows no Artists group and keeps the genre-only label when artistSearch is false", () => {
      renderView();

      fireEvent.change(screen.getByRole("combobox", { name: "Search" }), { target: { value: "taylor" } });

      expect(screen.queryByText("Artists")).not.toBeInTheDocument();
      expect(useArtistSearchMock).toHaveBeenLastCalledWith(getBackendBaseUrl, "");
    });
  });

  describe("artist panel", () => {
    const suggestion = {
      uuid: "11111111-1111-1111-1111-111111111111",
      name: "Band",
      disambiguation: null,
      type: "group",
      country: "GB",
      beginYear: 1994,
      endYear: null,
      matchedAlias: null,
      recordingCount: 3,
    };
    const member = { uuid: "33333333-3333-3333-3333-333333333333", name: "Alice" };
    const detailed = (uuid: string, name: string) => ({
      uuid,
      name,
      musicbrainzArtistId: "22222222-2222-2222-2222-222222222222",
      type: "group",
      country: "GB",
      beginYear: 1994,
      endYear: null,
      ended: false,
      links: [],
      members: uuid === suggestion.uuid ? [{ artist: member, beginYear: 1994, endYear: null, ended: false, roles: [] }] : [],
      memberOf: [],
      albums: [],
      tracksCount: 0,
      image: null,
    });
    const names: Record<string, string> = { [suggestion.uuid]: suggestion.name, [member.uuid]: member.name };

    beforeEach(() => {
      useVisibleGenresMock.mockReturnValue({
        data: [popRoot,
          makeGenre({ uuid: makeGenreUuid("c1"), name: "Jazz" }),
          makeGenre({ uuid: makeGenreUuid("c2"), name: "Blues" }),
        ],
        isPending: false,
      });
      useArtistSearchMock.mockReturnValue({ artists: [suggestion], isError: false, settled: true });
      useArtistMock.mockImplementation((uuid: string | null) =>
        uuid === null ? { status: "idle" } : { status: "success", artist: detailed(uuid, names[uuid]) },
      );
    });

    const baseProps = () => ({
      scope: "reference" as const,
      handleGenreCreationAction: vi.fn(),
      handleGenreRenameAction: vi.fn(),
      getBackendBaseUrl,
    });
    const wheelProps = () => treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0];
    const pickSuggestion = () => {
      fireEvent.change(screen.getByRole("combobox", { name: "Search" }), { target: { value: "band" } });
      fireEvent.mouseDown(screen.getByRole("option", { name: /Band/ }));
    };

    it("uses song sizing while artist details are loading and keeps host controls", () => {
      useArtistMock.mockReturnValue({ status: "loading" });
      render(<GenreTreeView {...baseProps()} artistUuid={suggestion.uuid} floatingControlsLeading={<span>Host control</span>} />);

      expect(wheelProps().floatingControlsLeading.props.children[0]).toEqual(<span>Host control</span>);
      expect(wheelProps().floatingControlsLeading.props.children.at(-1)).toBe(false);
    });

    it("opens the picked artist's panel, notifies the host, and closes", () => {
      const onArtistSelect = vi.fn();
      render(<GenreTreeView {...baseProps()} onArtistSelect={onArtistSelect} />);

      expect(screen.queryByRole("complementary", { name: /.+/ })).not.toBeInTheDocument();
      pickSuggestion();

      expect(screen.getByRole("complementary", { name: "Band" })).toBeInTheDocument();
      expect(onArtistSelect).toHaveBeenCalledWith(suggestion);

      fireEvent.click(screen.getByRole("button", { name: "Close panel" }));
      expect(screen.queryByRole("complementary", { name: /.+/ })).not.toBeInTheDocument();
    });

    it("loads the artist from artistSearchBaseUrl, falling back to getBackendBaseUrl", () => {
      const artistBaseUrl = () => "https://grow.example.com";
      render(<GenreTreeView {...baseProps()} artistSearchBaseUrl={artistBaseUrl} />);
      pickSuggestion();
      expect(useArtistMock).toHaveBeenLastCalledWith(suggestion.uuid, artistBaseUrl);

      cleanup();
      render(<GenreTreeView {...baseProps()} />);
      expect(useArtistMock).toHaveBeenLastCalledWith(null, getBackendBaseUrl);
    });

    it("keeps genre and artist mutually exclusive when uncontrolled", () => {
      render(<GenreTreeView {...baseProps()} />);
      act(() => wheelProps().onSelectedNodeChange({ id: makeGenreUuid("c1") }));
      expect(wheelProps().selectedNodeId).toBe(makeGenreUuid("c1"));

      pickSuggestion();
      expect(wheelProps().selectedNodeId).toBeNull();
      expect(screen.getByRole("complementary", { name: "Band" })).toBeInTheDocument();

      act(() => wheelProps().onSelectedNodeChange({ id: makeGenreUuid("c2") }));
      expect(wheelProps().selectedNodeId).toBe(makeGenreUuid("c2"));
      expect(screen.queryByRole("complementary", { name: "Band" })).not.toBeInTheDocument();
    });

    it("clears the artist when a genre is picked from the search", () => {
      render(<GenreTreeView {...baseProps()} />);
      pickSuggestion();

      fireEvent.change(screen.getByRole("combobox", { name: "Search" }), { target: { value: "Jaz" } });
      fireEvent.mouseDown(screen.getByRole("option", { name: "Jazz" }));

      expect(wheelProps().selectedNodeId).toBe(makeGenreUuid("c1"));
      expect(screen.queryByRole("complementary", { name: "Band" })).not.toBeInTheDocument();
    });

    it("follows a controlled artistUuid and keeps it as a filter while a genre is selected", () => {
      const onArtistUuidChange = vi.fn();
      const onSelectedGenreUuidChange = vi.fn();
      const props: GenreTreeViewProps = {
        ...baseProps(),
        selectedGenreUuid: makeGenreUuid("c1"),
        onSelectedGenreUuidChange,
        artistUuid: null,
        onArtistUuidChange,
      };
      const { rerender } = render(<GenreTreeView {...props} />);

      pickSuggestion();
      expect(onSelectedGenreUuidChange).toHaveBeenCalledWith(null);
      expect(onArtistUuidChange).toHaveBeenCalledWith(suggestion.uuid);
      expect(screen.queryByRole("complementary", { name: "Band" })).not.toBeInTheDocument();

      rerender(<GenreTreeView {...props} selectedGenreUuid={null} artistUuid={suggestion.uuid} />);
      expect(screen.getByRole("complementary", { name: "Band" })).toBeInTheDocument();

      onArtistUuidChange.mockClear();
      onSelectedGenreUuidChange.mockClear();
      act(() => wheelProps().onSelectedNodeChange({ id: makeGenreUuid("c2") }));
      expect(onArtistUuidChange).not.toHaveBeenCalled();
      expect(onSelectedGenreUuidChange).toHaveBeenCalledWith(makeGenreUuid("c2"));

      rerender(<GenreTreeView {...props} selectedGenreUuid={makeGenreUuid("c2")} artistUuid={suggestion.uuid} />);
      expect(screen.queryByRole("complementary", { name: "Band" })).not.toBeInTheDocument();
      expect(screen.getAllByRole("button", { name: "Clear artist filter Band" })[0]).toBeDefined();
      fireEvent.click(screen.getAllByRole("button", { name: "Clear artist filter Band" })[0]);
      expect(onArtistUuidChange).toHaveBeenCalledWith(null);
    });

    it("reopens the artist panel from the filter chip by clearing the selected genre", () => {
      const onSelectedGenreUuidChange = vi.fn();
      useArtistMock.mockReturnValue({ status: "success", artist: { name: "Band", members: [], albums: [], links: [] } });
      render(
        <GenreTreeView
          {...baseProps()}
          selectedGenreUuid={makeGenreUuid("c1")}
          onSelectedGenreUuidChange={onSelectedGenreUuidChange}
          artistUuid={suggestion.uuid}
          onArtistUuidChange={vi.fn()}
        />,
      );

      fireEvent.click(screen.getAllByRole("button", { name: "Show artist Band" })[0]);
      expect(onSelectedGenreUuidChange).toHaveBeenCalledWith(null);
    });

    it("lets a host overlayPanel take precedence", () => {
      const overlayPanel = { title: "About", content: "x", onClose: vi.fn() };
      render(<GenreTreeView {...baseProps()} overlayPanel={overlayPanel} artistUuid={suggestion.uuid} />);

      expect(screen.getByRole("complementary", { name: "About" })).toBeInTheDocument();
      expect(screen.queryByRole("complementary", { name: "Band" })).not.toBeInTheDocument();
    });

    it("switches the panel to a member from its default name button", () => {
      render(<GenreTreeView {...baseProps()} />);
      pickSuggestion();

      fireEvent.click(screen.getByRole("button", { name: "Alice" }));

      expect(screen.getByRole("complementary", { name: "Alice" })).toBeInTheDocument();
    });

    it("renders a special-purpose member as plain text by default", () => {
      const unknown = { uuid: "44444444-4444-4444-4444-444444444444", name: "[unknown]", isSpecialPurpose: true };
      useArtistMock.mockReturnValue({
        status: "success",
        artist: {
          ...detailed(suggestion.uuid, suggestion.name),
          members: [{ artist: unknown, beginYear: null, endYear: null, ended: false, roles: [] }],
        },
      });
      render(<GenreTreeView {...baseProps()} artistUuid={suggestion.uuid} />);

      expect(screen.getByText("[unknown]")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "[unknown]" })).not.toBeInTheDocument();
    });

    it("renders member names through the host's renderArtistLink", () => {
      render(
        <GenreTreeView
          {...baseProps()}
          artistUuid={suggestion.uuid}
          renderArtistLink={(artist) => <a href={`/artists/${artist.uuid}`}>{artist.name}</a>}
        />,
      );

      expect(screen.getByRole("link", { name: "Alice" })).toHaveAttribute("href", `/artists/${member.uuid}`);
    });

    it("starts each artist compact", () => {
      render(<GenreTreeView {...baseProps()} />);
      pickSuggestion();

      fireEvent.click(screen.getByRole("button", { name: "Extend panel" }));
      expect(screen.getByRole("button", { name: "Shrink panel" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Shrink panel" }));
      fireEvent.click(screen.getByRole("button", { name: "Extend panel" }));

      fireEvent.click(screen.getByRole("button", { name: "Alice" }));

      expect(screen.getByRole("button", { name: "Extend panel" })).toBeInTheDocument();
    });

    it("shows the artist's name in the search field, whose clear button closes it", () => {
      const onArtistUuidChange = vi.fn();
      render(<GenreTreeView {...baseProps()} artistUuid={suggestion.uuid} onArtistUuidChange={onArtistUuidChange} />);

      expect(screen.getByRole("complementary", { name: "Band" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Close" })).toHaveClass("md:[&:not([data-sheet-viewport]_*)]:hidden");
      expect(screen.getByRole("combobox", { name: "Search" })).toHaveValue("Band");

      fireEvent.click(screen.getByRole("button", { name: "Close panel" }));
      expect(onArtistUuidChange).toHaveBeenCalledWith(null);
    });

    it("shows a host overlayPanel's title in the search field and closes it from there, like the artist panel", () => {
      const overlayPanel = { title: "About", content: "x", onClose: vi.fn() };
      render(<GenreTreeView {...baseProps()} overlayPanel={overlayPanel} artistUuid={suggestion.uuid} />);

      expect(screen.getByRole("button", { name: "Close" })).toHaveClass("md:[&:not([data-sheet-viewport]_*)]:hidden");
      expect(screen.getByRole("combobox", { name: "Search" })).toHaveValue("About");

      fireEvent.click(screen.getByRole("button", { name: "Close panel" }));
      expect(overlayPanel.onClose).toHaveBeenCalledOnce();
    });

    it("drives the artist panel from the edge tab", () => {
      const raf = stubRaf();
      render(
        <GenreTreeView {...baseProps()} placement="regions" onCollapsedChange={vi.fn()} artistUuid={suggestion.uuid} />,
      );
      act(() => {
        raf.flush();
        raf.flush();
      });
      vi.unstubAllGlobals();

      expect(screen.getByRole("button", { name: "Hide panel" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Extend panel" }));
      expect(screen.getByRole("button", { name: "Shrink panel" })).toBeInTheDocument();
    });

    it("follows a controlled artistExpanded", () => {
      const onArtistExpandedChange = vi.fn();
      const props: GenreTreeViewProps = {
        ...baseProps(),
        artistUuid: suggestion.uuid,
        artistExpanded: false,
        onArtistExpandedChange,
      };
      const { rerender } = render(<GenreTreeView {...props} />);

      fireEvent.click(screen.getByRole("button", { name: "Extend panel" }));
      expect(onArtistExpandedChange).toHaveBeenCalledWith(true);
      expect(screen.getByRole("button", { name: "Extend panel" })).toBeInTheDocument();

      rerender(<GenreTreeView {...props} artistExpanded />);
      expect(screen.getByRole("button", { name: "Shrink panel" })).toBeInTheDocument();
    });
  });

  describe("song panel", () => {
    const hit = {
      uuid: "44444444-4444-4444-4444-444444444444",
      title: "Karma Police",
      artists: [{ uuid: "a1", name: "Radiohead", isSpecialPurpose: false }],
      genre: { uuid: makeGenreUuid("c2"), name: "Blues" },
      youtubeVideo: { id: "vid", unplayableReason: null },
      firstReleaseYear: 1997,
    };
    const detailedSong = {
      uuid: hit.uuid,
      title: hit.title,
      artists: hit.artists,
      genre: hit.genre,
      youtubeVideo: { id: "vid", unplayableReason: null, viewCount: null },
      musicbrainzRecordingId: null,
      playCount: 0,
    };

    beforeEach(() => {
      useVisibleGenresMock.mockReturnValue({
        data: [popRoot,
          makeGenre({ uuid: makeGenreUuid("c1"), name: "Jazz" }),
          makeGenre({ uuid: makeGenreUuid("c2"), name: "Blues", parent: makeGenreUuid("c1") }),
        ],
        isPending: false,
      });
      useSongSearchMock.mockReturnValue({ songs: [hit], isError: false, settled: true, pending: false });
      useSongMock.mockImplementation((uuid: string | null) =>
        uuid === null ? { status: "idle" } : { status: "success", song: detailedSong },
      );
    });

    const baseProps = () => ({
      scope: "reference" as const,
      handleGenreCreationAction: vi.fn(),
      handleGenreRenameAction: vi.fn(),
      getBackendBaseUrl,
      artistSearch: false as const,
    });
    const wheelProps = () => treeWheelRadialPopCorePropsMock.mock.calls.at(-1)?.[0];
    const pickSong = () => {
      fireEvent.change(screen.getByRole("combobox", { name: "Search" }), { target: { value: "karma" } });
      fireEvent.mouseDown(screen.getByRole("option", { name: /Karma Police/ }));
    };

    it("lists matching songs with their artists and genre, and reports the picked one", () => {
      const onSongSelect = vi.fn();
      render(<GenreTreeView {...baseProps()} onSongSelect={onSongSelect} />);

      fireEvent.change(screen.getByRole("combobox", { name: "Search" }), { target: { value: "karma" } });
      expect(screen.getByRole("option", { name: /Radiohead · Blues/ })).toBeInTheDocument();
      fireEvent.mouseDown(screen.getByRole("option", { name: /Karma Police/ }));

      expect(onSongSelect).toHaveBeenCalledWith(hit);
    });

    it("labels a song without a genre as having none", () => {
      useSongSearchMock.mockReturnValue({ songs: [{ ...hit, genre: null }], isError: false, settled: true, pending: false });
      render(<GenreTreeView {...baseProps()} />);

      fireEvent.change(screen.getByRole("combobox", { name: "Search" }), { target: { value: "karma" } });

      expect(screen.getByRole("option", { name: /No genre/ })).toBeInTheDocument();
    });

    it("opens the picked song's panel, shows its title in the search field, and closes from the clear button", () => {
      const onSongUuidChange = vi.fn();
      render(<GenreTreeView {...baseProps()} onSongUuidChange={onSongUuidChange} />);

      pickSong();

      expect(onSongUuidChange).toHaveBeenLastCalledWith(hit.uuid);
      expect(screen.getByRole("complementary", { name: "Karma Police" })).toBeInTheDocument();
      expect(screen.getByRole("combobox", { name: "Search" })).toHaveValue("Karma Police");

      fireEvent.click(screen.getByRole("button", { name: "Close panel" }));
      expect(onSongUuidChange).toHaveBeenLastCalledWith(null);
      expect(screen.queryByRole("complementary", { name: /.+/ })).not.toBeInTheDocument();
    });

    it("follows a controlled songUuid", () => {
      const { rerender } = render(<GenreTreeView {...baseProps()} songUuid={null} />);
      expect(screen.queryByRole("complementary", { name: /.+/ })).not.toBeInTheDocument();

      rerender(<GenreTreeView {...baseProps()} songUuid={hit.uuid} />);
      expect(screen.getByRole("complementary", { name: "Karma Police" })).toBeInTheDocument();
    });

    it("selects a genre from the song's lineage and closes the song", () => {
      const onSongUuidChange = vi.fn();
      const onSelectedGenreUuidChange = vi.fn();
      render(<GenreTreeView {...baseProps()} songUuid={hit.uuid} onSongUuidChange={onSongUuidChange} onSelectedGenreUuidChange={onSelectedGenreUuidChange} />);

      fireEvent.click(within(screen.getByRole("complementary")).getByRole("button", { name: "Blues" }));

      expect(onSongUuidChange).toHaveBeenCalledWith(null);
      expect(onSelectedGenreUuidChange).toHaveBeenCalledWith(makeGenreUuid("c2"));
    });

    it("clears the song when a genre is picked from the search", () => {
      const onSongUuidChange = vi.fn();
      render(<GenreTreeView {...baseProps()} songUuid={hit.uuid} onSongUuidChange={onSongUuidChange} />);

      fireEvent.change(screen.getByRole("combobox", { name: "Search" }), { target: { value: "Jaz" } });
      fireEvent.mouseDown(screen.getByRole("option", { name: "Jazz" }));

      expect(onSongUuidChange).toHaveBeenCalledWith(null);
    });

    it("closes the song when a genre node is selected in the tree", () => {
      const onSongUuidChange = vi.fn();
      render(<GenreTreeView {...baseProps()} songUuid={hit.uuid} onSongUuidChange={onSongUuidChange} />);

      act(() => wheelProps().onSelectedNodeChange({ id: makeGenreUuid("c1") }));

      expect(onSongUuidChange).toHaveBeenCalledWith(null);
    });

    it("does not search songs when songSearch is false", () => {
      render(<GenreTreeView {...baseProps()} songSearch={false} />);

      fireEvent.change(screen.getByRole("combobox", { name: "Search a genre" }), { target: { value: "karma" } });

      expect(useSongSearchMock).toHaveBeenLastCalledWith(getBackendBaseUrl, "");
      expect(screen.queryByRole("option", { name: /Karma Police/ })).not.toBeInTheDocument();
    });

    it("leaves a host overlayPanel in place of the song panel", () => {
      render(
        <GenreTreeView {...baseProps()} songUuid={hit.uuid} overlayPanel={{ title: "Host", content: <p>Host body</p>, onClose: vi.fn() }} />,
      );

      expect(screen.getByRole("complementary", { name: "Host" })).toBeInTheDocument();
      expect(screen.queryByRole("complementary", { name: "Karma Police" })).not.toBeInTheDocument();
    });
  });
});
