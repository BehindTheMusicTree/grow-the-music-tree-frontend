import { describe, it, expect, beforeEach, afterEach, vi, type MockInstance } from "vitest";
import { Profiler, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { CriteriaOverview } from "@behindthemusictree/grow-core/genre-tree";
import { TrackNounProvider } from "@behindthemusictree/grow-core/track-noun";
import { screen, fireEvent, cleanup, waitFor, act, within } from "@testing-library/react";
import { SHEET_VIEWPORT_QUERY } from "@behindthemusictree/ui";
import { render as renderWithDefaults } from "../test-utils";
import { makeGenreUuid } from "@behindthemusictree/grow-core/genre-tree/testing";
import {
  CLASSIFICATION_GENRES,
  classificationEdges,
  classificationNodes,
  classificationUuid,
  occurrenceOf,
  type ClassificationKey,
} from "@behindthemusictree/grow-core/genre-tree/classification-fixture";
import { GenreTreeView } from "./GenreTreeView";

const {
  treeCommit,
  setIsPlayingMock,
  trackListState,
  playNewTrackListFromGenreSelectionMock,
  fetchGenreSelectionTracksPageMock,
  showPopupMock,
  hidePopupMock,
  useArtistSearchMock,
  useArtistMock,
  playNewTrackListFromArtistMock,
  updateGenreMock,
  genreDetails,
  selectedNodeIds,
} = vi.hoisted(() => ({
  treeCommit: vi.fn(),
  setIsPlayingMock: vi.fn(),
  trackListState: { value: null as unknown },
  playNewTrackListFromGenreSelectionMock: vi.fn(() => Promise.resolve()),
  fetchGenreSelectionTracksPageMock: vi.fn(),
  showPopupMock: vi.fn(),
  hidePopupMock: vi.fn(),
  useArtistSearchMock: vi.fn(),
  useArtistMock: vi.fn(),
  playNewTrackListFromArtistMock: vi.fn(() => Promise.resolve()),
  updateGenreMock: vi.fn(),
  genreDetails: new Map<string, unknown>(),
  selectedNodeIds: [] as (string | null | undefined)[],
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
    fetchGenreSelectionTracksPage: fetchGenreSelectionTracksPageMock,
    playNewTrackListFromArtist: playNewTrackListFromArtistMock,
  }),
}));

// useGenreTreeViewState and GenreDetailExtras reach these hooks through grow-core's internal modules,
// so mocking the package barrel would not intercept them.
vi.mock("../../../grow-core/src/genre-tree/useArtistSearch", () => ({
  useArtistSearch: (getBaseUrl: () => string, text: string) => useArtistSearchMock(getBaseUrl, text),
}));

vi.mock("../../../grow-core/src/genre-tree/useArtist", () => ({
  useArtist: (uuid: string | null, getBaseUrl: () => string) => useArtistMock(uuid, getBaseUrl),
}));

vi.mock("../../../grow-core/src/genre-tree/useSong", () => ({ useSong: () => ({ status: "idle" }) }));

vi.mock("../../../grow-core/src/genre-tree/useSongSearch", () => ({
  useSongSearch: () => ({ songs: [], isError: false, settled: false, pending: false }),
}));

vi.mock("./artist/ArtistSongs", () => ({ default: () => <p>Songs list</p> }));

vi.mock("../../../grow-core/src/genre-tree/useGenre", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useFetchGenreDetail: (id: string | null) => {
    if (id && genreDetails.has(id)) return { status: "success", genre: genreDetails.get(id) };
    if (id === sharedChild) return { status: "success", genre: sharedChildDetail };
    const treeGenre = treeGenres.find((p) => p.criteria.uuid === id);
    if (!treeGenre) return { status: "not-found" };
    return { status: "success", genre: { uuid: id, name: treeGenre.name,
      classificationRoot: treeGenre.criteria, classificationParents: [], children: [], ascendants: [], ancestorEdges: [],
      catalogue: counts, tracksCount: 3,
    } };
  },
  useUpdateGenre: () => ({ mutate: updateGenreMock, updatingUuids: [], rejectedUpdate: null }),
}));

vi.mock("./tree/TreeWheelRadialPopCore", async (importOriginal) => {
  const { default: TreeWheelRadialPopCore } = await importOriginal<typeof import("./tree/TreeWheelRadialPopCore")>();
  return {
    default: (props: ComponentProps<typeof TreeWheelRadialPopCore>) => (
      <Profiler id="tree" onRender={() => { treeCommit(props.countsByGenreId); selectedNodeIds.push(props.selectedNodeId); }}><TreeWheelRadialPopCore {...props} /></Profiler>
    ),
  };
});


const counts = { genreOnlyTracksCount: 3, genreAndSubgenresTracksCount: { global: 3, regional: 3, all: 3 } };

const treeGenres = [
  { uuid: "pop", name: "Mainstream Pop", root: { uuid: "pop" }, parent: null, tracksCount: 3, ...counts, criteria: { uuid: makeGenreUuid("pop-criteria"), name: "Mainstream Pop" } },
  { uuid: "rock", name: "Rock", root: { uuid: "rock" }, parent: null, tracksCount: 3, ...counts, criteria: { uuid: makeGenreUuid("rock-criteria"), name: "Rock" } },
];

const rock = treeGenres[1].criteria.uuid;
// One child under two parents: selected by its UUID, never by a playlist.
const primary = "11111111-1111-4111-8111-111111111111";
const secondary = "22222222-2222-4222-8222-222222222222";
const sharedChild = makeGenreUuid("33333333-3333-4333-8333-333333333333");
const sharedChildDetail = {
  uuid: sharedChild, name: "Shared", wikidataId: null,
  classificationParents: [{ uuid: primary, name: "Mainstream Pop" }, { uuid: secondary, name: "Secondary" }],
  classificationRoot: { uuid: primary, name: "Mainstream Pop" },
  children: [],
  ascendants: [
    { ascendant: { uuid: primary, name: "Mainstream Pop" }, degree: 1 },
    { ascendant: { uuid: secondary, name: "Secondary" }, degree: 1 },
  ],
  ancestorEdges: [
    { parentUuid: primary, childUuid: sharedChild },
    { parentUuid: secondary, childUuid: sharedChild },
  ],
  catalogue: { genreOnlyTracksCount: 13, genreAndSubgenresTracksCount: { global: 13, regional: 13, all: 13 } },
  tracksCount: 13,
};
const getBackendBaseUrl = () => "https://backend.test";
const REVISION = "00000000-0000-4000-8000-000000000001";
const treeNode = (uuid: string, name: string, classificationRootId: string = uuid) => ({
  uuid, name, treeName: "global", displayParentId: null, rootId: null, classificationRootId,
  scene: null, isUnacceptedRoot: false, tmtId: null, side: null, isUmbrella: false,
  wikidataId: null, viewsCount: 0,
});
const selectionTree = (nodes: ReturnType<typeof treeNode>[], edges: { parentId: string; childId: string; type: "classification" }[]) => ({ revision: REVISION, nodes, edges });
const groupedCounts = (genreIds: string[]) => ({
  results: genreIds.map((genreId) => ({ genreId, catalogueCount: 3, playableCount: 3 })),
});
let queryClient: QueryClient;
let overviewResponses: Map<string, Promise<Response>>;
let fetchMock: ReturnType<typeof vi.fn>;
// Gates the grouped counts response, so a test chooses when it lands relative to its commit baseline.
let countsGate: Promise<void>;
// The tree and counts also hit fetch; only overview requests count toward the deferred-cover assertions.
const overviewRequests = () => fetchMock.mock.calls.filter(([input]) => /\/overview\/$/.test(new URL(input).pathname)).length;

function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
          <TrackNounProvider singular="track" plural="tracks">{children}</TrackNounProvider>
    </QueryClientProvider>
  );
}

function render(ui: ReactElement) {
  return renderWithDefaults(ui, { wrapper: Providers });
}

function deferredOverview(id: string) {
  let resolve!: (overview: CriteriaOverview) => void;
  const response = new Promise<Response>((done) => {
    resolve = (overview) => done(Response.json(overview));
  });
  overviewResponses.set(id, response);
  return resolve;
}

function overview(id: string, withImage = true): CriteriaOverview {
  const name = id === sharedChild ? sharedChildDetail.name : treeGenres.find((p) => p.criteria.uuid === id)!.name;
  // `side` and `essentialSongs` are required by the generated reference overview schema.
  return {
    side: "left", essentialSongs: [],
    uuid: makeGenreUuid(id), name, summary: `About ${name}`, description: null, summarySourceUrl: null,
    image: withImage ? {
      url: `https://images.test/${id}.jpg`, pageUrl: `https://commons.test/${id}`,
      author: `${name} photographer`, license: "CC BY 4.0", licenseUrl: "https://license.test/by/4.0",
    } : null,
  } as CriteriaOverview;
}

const coverProps = {
  scope: "reference" as const, artistSearch: false as const, songSearch: false,
  handleGenreCreationAction: vi.fn(), handleGenreRenameAction: vi.fn(), getBackendBaseUrl,
};

describe("GenreTreeView with the real renderer", () => {
  beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    overviewResponses = new Map();
    countsGate = Promise.resolve();
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
      clear: () => storage.clear(),
    });
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    localStorage.setItem("session", JSON.stringify({ accessToken: "test-token", refreshToken: null, expiresAt: null }));
    fetchMock = vi.fn((input: string) => {
      const { pathname } = new URL(input);
      if (pathname === "/genres/tree/") return Promise.resolve(Response.json(selectionTree(treeGenres.map((p) => treeNode(p.criteria.uuid, p.name)), [])));
      if (pathname === "/genres/selection-counts/") return Promise.resolve(Response.json({ genreId: new URL(input).searchParams.get("genre"), catalogueCount: 3, playableCount: 3 }));
      if (pathname === "/genres/selection-counts/grouped/") return countsGate.then(() => Response.json(groupedCounts(treeGenres.map((p) => p.criteria.uuid))));
      const match = pathname.match(/^\/(?:me\/)?genres\/([^/]+)\/overview\/$/);
      if (!match) throw new Error(`Unexpected request: ${input}`);
      return overviewResponses.get(match[1]) ?? Promise.resolve(Response.json(overview(match[1], false)));
    });
    vi.stubGlobal("fetch", fetchMock);
    useArtistSearchMock.mockReturnValue({ artists: [], isError: false, settled: false, pending: false });
    useArtistMock.mockReturnValue({ status: "idle" });
    fetchGenreSelectionTracksPageMock.mockResolvedValue({ tracks: [], total: 0, nextPage: null });
  });
  afterEach(() => { cleanup(); queryClient.clear(); localStorage.clear(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it("refuses an invalid scope before any request, even with a session", () => {
    // @ts-expect-error GenreTreeView is reference-only: any other scope is a type error
    expect(() => render(<GenreTreeView {...coverProps} scope="invalid" selectedGenreUuid={null} />)).toThrow("Genre data requires the reference scope");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("draws a shared child once per parent and selects it by genre UUID without playlist routes", async () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, toJSON() {} });
    const child = sharedChild;
    const edges = [primary, secondary].map((parentId) => ({ parentId, childId: child, type: "classification" as const }));
    fetchMock.mockImplementation((input: string) => {
      switch (new URL(input).pathname) {
        case "/genres/tree/":
          return Promise.resolve(Response.json(selectionTree([
            treeNode(primary, "Mainstream Pop"), treeNode(secondary, "Secondary"), treeNode(child, "Shared", primary),
          ], edges)));
        case "/genres/selection-counts/grouped/":
          return Promise.resolve(Response.json({ results: [] }));
        default:
          throw new Error(`Unexpected request: ${input}`);
      }
    });
    const onSelectedGenreUuidChange = vi.fn();
    const view = render(<GenreTreeView {...coverProps} selectedGenreUuid={null}
      onSelectedGenreUuidChange={onSelectedGenreUuidChange} />);
    const occurrence = (parent: string) => view.container.querySelector(`[id="group-${parent}.${child}"]`);
    await waitFor(() => expect(occurrence(primary)).toBeInTheDocument(), { onTimeout: (error) => error });
    expect(occurrence(secondary)).toBeInTheDocument();
    fireEvent.click(occurrence(secondary)!);
    // The tree defers a single click to tell it from a double click, so the callback arrives after a tick.
    await waitFor(() => expect(onSelectedGenreUuidChange).toHaveBeenCalledWith(child));
  });

  // A link from a song can name a genre the served tree does not carry: its detail alone places it under its parents.
  it.each([
    ["in", true],
    ["absent from", false],
  ])("reads and queues a child of two parents %s the tree by UUID, without a playlist route", async (_, inTree) => {
    const child = sharedChild;
    const selection = { genre: child, selection: { coverage: "genreAndSubgenres" as const, subgenres: "all" as const } };
    const edges = [primary, secondary].map((parentId) => ({ parentId, childId: child, type: "classification" as const }));
    const parents = [treeNode(primary, "Mainstream Pop"), treeNode(secondary, "Secondary")];
    const tree = inTree
      ? selectionTree([...parents, treeNode(child, "Shared", primary)], edges)
      : selectionTree(parents, []);
    const song = (uuid: string) => ({ uuid, title: `Song ${uuid}`, artists: null });
    fetchMock.mockImplementation((input: string) => {
      switch (new URL(input).pathname) {
        case "/genres/tree/":
          return Promise.resolve(Response.json(tree));
        case "/genres/selection-counts/grouped/":
          return Promise.resolve(Response.json({ results: [{ genreId: child, catalogueCount: 13, playableCount: 13 }] }));
        case `/genres/${child}/overview/`:
          return Promise.resolve(Response.json(overview(child, false)));
        default:
          throw new Error(`Unexpected request: ${input}`);
      }
    });
    fetchGenreSelectionTracksPageMock
      .mockReset()
      .mockResolvedValueOnce({ tracks: Array.from({ length: 12 }, (_, i) => song(`a${i}`)), total: 13, nextPage: "a+b" })
      .mockResolvedValueOnce({ tracks: [song("b0")], total: 13, nextPage: null });
    // Each page sentinel is observed by the list; the test scrolls it into view to request the next page.
    let observed: IntersectionObserverCallback | undefined;
    vi.stubGlobal("IntersectionObserver", vi.fn(function (this: unknown, callback: IntersectionObserverCallback) {
      observed = callback;
      return { observe: vi.fn(), disconnect: vi.fn() };
    }));

    render(<GenreTreeView {...coverProps} selectedGenreUuid={child} onSelectedGenreUuidChange={vi.fn()} />);

    expect(await screen.findByRole("button", { name: "Play Song a0" })).toBeInTheDocument();
    expect(screen.getByText("Tracks (13)")).toBeInTheDocument();
    const ancestry = within(screen.getByRole("list", { name: "Genre ancestry" }));
    expect(ancestry.getByRole("button", { name: "Mainstream Pop" })).toBeInTheDocument();
    expect(ancestry.getByRole("button", { name: "Secondary" })).toBeInTheDocument();
    expect(fetchGenreSelectionTracksPageMock).toHaveBeenLastCalledWith(selection, "catalogue", {});

    await act(async () => {
      observed?.([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    });
    expect(await screen.findByRole("button", { name: "Play Song b0" })).toBeInTheDocument();
    expect(fetchGenreSelectionTracksPageMock).toHaveBeenCalledTimes(2);
    expect(fetchGenreSelectionTracksPageMock).toHaveBeenLastCalledWith(selection, "catalogue", { cursor: "a+b" });

    fireEvent.click(screen.getByRole("button", { name: "Play Song b0" }));
    await waitFor(() => expect(playNewTrackListFromGenreSelectionMock).toHaveBeenCalledWith(
      selection, "reference", { label: "Shared", startSongUuid: "b0" },
    ));
    // Queue and list read the same selection: no playlist or artist route is requested.
    expect(fetchMock.mock.calls.every(([input]) => !/playlist|\/me\//.test(String(input)))).toBe(true);
  });

  it("keeps the controlled selection and search in agreement", async () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, toJSON() {} });
    const onSelectedGenreUuidChange = vi.fn();
    const props = { scope: "reference" as const, artistSearch: false as const, songSearch: false, handleGenreCreationAction: vi.fn(), handleGenreRenameAction: vi.fn(), getBackendBaseUrl, onSelectedGenreUuidChange };
    const view = render(<GenreTreeView {...props} selectedGenreUuid={null} />);
    await waitFor(() => expect(view.container.querySelector(`#group-${rock}`)).toBeInTheDocument());
    fireEvent.click(view.container.querySelector(`#group-${rock}`)!);
    await waitFor(() => expect(onSelectedGenreUuidChange).toHaveBeenCalledWith(makeGenreUuid("rock-criteria")));
    expect(screen.getByRole("combobox", { name: "Search a genre" })).toHaveValue("");
    expect(screen.queryByRole("complementary", { name: /.+/ })).not.toBeInTheDocument();
    view.rerender(<GenreTreeView {...props} selectedGenreUuid={makeGenreUuid("rock-criteria")} />);
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Search a genre" })).toHaveValue("Rock"));
    await waitFor(() => expect(screen.queryByRole("complementary", { name: /.+/ })).toBeInTheDocument());
    view.rerender(<GenreTreeView {...props} selectedGenreUuid={null} />);
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Search a genre" })).toHaveValue(""));
    expect(screen.queryByRole("complementary", { name: /.+/ })).not.toBeInTheDocument();
  });
  it("restores the mounted tree silently and accepts a later selection", async () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, toJSON() {} });
    const onViewportChange = vi.fn();
    const onSelectedGenreUuidChange = vi.fn();
    const props = { scope: "reference" as const, artistSearch: false as const, songSearch: false, handleGenreCreationAction: vi.fn(), handleGenreRenameAction: vi.fn(), getBackendBaseUrl, onSelectedGenreUuidChange, onViewportChange, focusNodeId: null, onFocusNodeChange: vi.fn() };
    const view = render(<GenreTreeView {...props} selectedGenreUuid={null} />);
    await waitFor(() => expect(view.container.querySelector(".gtv-wheel-container")).not.toBeNull());
    const viewport = view.container.querySelector(".gtv-wheel-container")!;
    const stage = viewport.querySelector<HTMLElement>(":scope > div[style*='transform']")!;
    const first = { viewport: { x: 30, y: 40, zoom: 2 }, revision: "back-1" };
    view.rerender(<GenreTreeView {...props} selectedGenreUuid={makeGenreUuid("pop-criteria")} viewportRestore={first} />);
    await waitFor(() => expect(stage.style.transform).toContain("scale(2)"));
    expect(view.container.querySelector(".gtv-wheel-container")).toBe(viewport);
    expect(screen.getByRole("combobox", { name: "Search a genre" })).toHaveValue("Mainstream Pop");
    const second = { viewport: { x: 50, y: 60, zoom: 3 }, revision: "back-2" };
    view.rerender(<GenreTreeView {...props} selectedGenreUuid={makeGenreUuid("pop-criteria")} viewportRestore={second} />);
    await waitFor(() => expect(stage.style.transform).toContain("scale(3)"));
    expect(onViewportChange).not.toHaveBeenCalled();
    fireEvent.click(view.container.querySelector(`#group-${rock}`)!);
    await waitFor(() => expect(onSelectedGenreUuidChange).toHaveBeenCalledWith(makeGenreUuid("rock-criteria")));
    view.rerender(<GenreTreeView {...props} selectedGenreUuid={makeGenreUuid("rock-criteria")} viewportRestore={second} />);
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Search a genre" })).toHaveValue("Rock"));
    expect(screen.queryByRole("complementary", { name: /.+/ })).toBeInTheDocument();
  });

  it("shares one deferred overview between cover and body, and clears both on refetch without committing the tree", async () => {
    const id = treeGenres[0].criteria.uuid;
    const resolve = deferredOverview(id);
    let releaseCounts!: () => void;
    countsGate = new Promise<void>((release) => { releaseCounts = release; });
    const view = render(<GenreTreeView {...coverProps} selectedGenreUuid={id} />);
    await screen.findByTestId("genre-detail-extras-skeleton");
    await waitFor(() => expect(overviewRequests()).toBe(1));
    expect(view.container.querySelector("[data-panel-cover]")).toBeNull();
    // Nodes are sized from the grouped counts, so the wheel waits for them.
    expect(view.container.querySelector(".gtv-wheel-container")).toBeNull();
    releaseCounts();
    // The initial two-frame reveal commits independently of overview data; let it settle before the baseline.
    await waitFor(() => expect(view.container.querySelector(".gtv-wheel-container")?.closest("[aria-hidden]")).toHaveAttribute("aria-hidden", "false"));
    await waitFor(() => expect(treeCommit.mock.lastCall?.[0].get(id)?.catalogueCount).toBe(3));
    const commits = treeCommit.mock.calls.length;

    await act(async () => { resolve(overview(id)); });
    await screen.findByText("About Mainstream Pop");
    expect(screen.getByRole("img", { name: "Mainstream Pop" })).toHaveAttribute("src", overview(id).image!.url);
    expect(screen.getByRole("link", { name: "Mainstream Pop photographer" })).toHaveAttribute("href", overview(id).image!.pageUrl);
    expect(screen.getByRole("figure")).toContainElement(screen.getByRole("link", { name: "Mainstream Pop photographer" }));
    expect(overviewRequests()).toBe(1);
    expect(treeCommit).toHaveBeenCalledTimes(commits);

    overviewResponses.set(id, Promise.resolve(Response.json(overview(id, false))));
    await act(async () => { await queryClient.invalidateQueries({ queryKey: ["referenceGenres", "overview", id] }); });
    await waitFor(() => expect(view.container.querySelector("[data-panel-cover]")).toBeNull());
    expect(screen.queryByRole("link", { name: "Mainstream Pop photographer" })).not.toBeInTheDocument();
    expect(screen.getByText("About Mainstream Pop")).toBeInTheDocument();
    expect(overviewRequests()).toBe(2);
    expect(treeCommit).toHaveBeenCalledTimes(commits);
  });

  it("ignores a late previous selection and clears a cached cover on a no-image selection", async () => {
    const pop = treeGenres[0].criteria.uuid;
    const rock = treeGenres[1].criteria.uuid;
    const resolvePop = deferredOverview(pop);
    const resolveRock = deferredOverview(rock);
    const view = render(<GenreTreeView {...coverProps} selectedGenreUuid={pop} />);
    await waitFor(() => expect(overviewRequests()).toBe(1));
    view.rerender(<GenreTreeView {...coverProps} selectedGenreUuid={rock} />);
    await waitFor(() => expect(overviewRequests()).toBe(2));
    await act(async () => { resolveRock(overview(rock, false)); });
    await screen.findByText("About Rock");
    await act(async () => { resolvePop(overview(pop)); });
    await waitFor(() => expect(queryClient.getQueryData(["referenceGenres", "overview", pop])).toEqual(overview(pop)));
    expect(view.container.querySelector("[data-panel-cover]")).toBeNull();
    expect(screen.queryByText("About Mainstream Pop")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Mainstream Pop photographer" })).not.toBeInTheDocument();

    view.rerender(<GenreTreeView {...coverProps} selectedGenreUuid={pop} />);
    await screen.findByRole("img", { name: "Mainstream Pop" });
    expect(screen.getByRole("link", { name: "Mainstream Pop photographer" })).toBeInTheDocument();
    view.rerender(<GenreTreeView {...coverProps} selectedGenreUuid={rock} />);
    await screen.findByText("About Rock");
    expect(view.container.querySelector("[data-panel-cover]")).toBeNull();
    expect(screen.queryByRole("link", { name: "Mainstream Pop photographer" })).not.toBeInTheDocument();
    expect(overviewRequests()).toBe(2);
  });

  describe("classification paths", () => {
    const x = classificationUuid("X");

    beforeEach(() => {
      vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, toJSON() {} });
      for (const key of Object.keys(CLASSIFICATION_GENRES) as ClassificationKey[]) {
        const uuid = classificationUuid(key);
        genreDetails.set(uuid, {
          uuid, name: CLASSIFICATION_GENRES[key], wikidataId: null, classificationRoot: null, classificationParents: [],
          children: [], ascendants: [], ancestorEdges: [], catalogue: counts, tracksCount: 3,
        });
      }
      fetchMock.mockImplementation((input: string) => {
        const { pathname } = new URL(input);
        if (pathname === "/genres/tree/") {
          return Promise.resolve(Response.json({ revision: REVISION, nodes: classificationNodes(), edges: classificationEdges() }));
        }
        if (pathname === "/genres/selection-counts/grouped/") {
          return Promise.resolve(Response.json(groupedCounts(classificationNodes().map(({ uuid }) => uuid))));
        }
        const match = pathname.match(/\/genres\/([^/]+)\/overview\/$/);
        if (!match) throw new Error(`Unexpected request: ${input}`);
        return Promise.resolve(Response.json({
          side: null, essentialSongs: [], uuid: match[1], name: "Genre", summary: null, description: null,
          summarySourceUrl: null, image: null,
        }));
      });
    });
    afterEach(() => genreDetails.clear());

    const group = (view: ReturnType<typeof render>, id: string) => view.container.querySelector(`[id="group-${id}"]`);
    const placementTrails = async () => {
      const region = await screen.findByRole("region", { name: "Placements" });
      return within(region).getAllByRole("listitem");
    };

    it("duplicates: draws a genre under each of its parents and selects the clicked path", async () => {
      const onSelectedPathChange = vi.fn();
      const onSelectedGenreUuidChange = vi.fn();
      const view = render(<GenreTreeView {...coverProps} selectedGenreUuid={null}
        onSelectedGenreUuidChange={onSelectedGenreUuidChange} selectedPath={null} onSelectedPathChange={onSelectedPathChange} />);
      await waitFor(() => expect(group(view, occurrenceOf("W", "F", "X"))).toBeInTheDocument());
      expect(group(view, occurrenceOf("W", "B", "X"))).toBeInTheDocument();
      fireEvent.click(group(view, occurrenceOf("W", "B", "X"))!);
      await waitFor(() => expect(onSelectedPathChange).toHaveBeenCalledWith(occurrenceOf("W", "B", "X")));
      expect(onSelectedGenreUuidChange).toHaveBeenCalledWith(x);
    });

    it("duplicates: a uuid alone lists every placement and picks none", async () => {
      render(<GenreTreeView {...coverProps} selectedGenreUuid={x} onSelectedGenreUuidChange={vi.fn()} />);
      const items = await placementTrails();
      expect(items.map((item) => item.textContent)).toEqual(["World › France › Fusion", "World › Brazil › Fusion"]);
      expect(items.filter((item) => item.hasAttribute("aria-current"))).toHaveLength(0);
    });

    it("duplicates: a uuid with one placement selects it and needs no list", async () => {
      render(<GenreTreeView {...coverProps} selectedGenreUuid={classificationUuid("Q")} onSelectedGenreUuidChange={vi.fn()} />);
      await screen.findByRole("heading", { name: "Post-punk" });
      await waitFor(() => expect(selectedNodeIds.at(-1)).toBe(occurrenceOf("R", "K", "Q")));
      expect(screen.queryByRole("region", { name: "Placements" })).not.toBeInTheDocument();
    });

    it("merged: draws each genre once and lists placements it cannot pick", async () => {
      const view = render(<GenreTreeView {...coverProps} selectedGenreUuid={x} onSelectedGenreUuidChange={vi.fn()} />);
      await placementTrails();
      fireEvent.click(await screen.findByRole("button", { name: "Merged layout" }));
      await waitFor(() => expect(group(view, x)).toBeInTheDocument());
      expect(view.container.querySelectorAll(`[id$="${x}"][id^="group-"]`)).toHaveLength(1);
      const items = await placementTrails();
      expect(items).toHaveLength(2);
      expect(within(items[0]).queryByRole("button")).not.toBeInTheDocument();
    });
  });

  describe("genre header actions", () => {
    let matchMediaSpy: MockInstance<typeof window.matchMedia>;

    function renderRock(sheetViewport: boolean, placement?: "regions", sheetHost = false) {
      matchMediaSpy = vi.spyOn(window, "matchMedia").mockImplementation(
        (query: string) =>
          ({ matches: sheetViewport && query === SHEET_VIEWPORT_QUERY, media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList,
      );
      const view = <GenreTreeView {...coverProps} placement={placement} getShareUrl={() => "https://example.test/genre/rock"}
        selectedGenreUuid={makeGenreUuid("rock-criteria")} onSelectedGenreUuidChange={vi.fn()} />;
      render(sheetHost ? <div data-sheet-viewport="">{view}</div> : view);
    }

    afterEach(() => {
      matchMediaSpy?.mockRestore();
    });

    it("mobile: Play genre only and Share sit in the title row before Close, not in the action band", async () => {
      renderRock(true);
      const header = (await screen.findByRole("heading", { name: "Rock" })).closest("header")!;
      const playGenreOnly = await within(header).findByRole("button", { name: "Play genre only" });
      const share = within(header).getByRole("button", { name: "Share Rock" });
      const close = within(header).getByRole("button", { name: "Close" });
      expect(playGenreOnly.compareDocumentPosition(share) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(share.compareDocumentPosition(close) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

      const band = screen.getByRole("button", { name: /^Global/ }).closest(".genre-action-band") as HTMLElement;
      expect(within(band).queryByRole("button", { name: "Share Rock" })).not.toBeInTheDocument();
      expect(within(band).queryByRole("button", { name: "Play genre only" })).not.toBeInTheDocument();
      expect(within(band).queryByRole("button", { name: /^Genre/ })).not.toBeInTheDocument();
      expect(within(band).getByRole("button", { name: /^Global/ })).toBeInTheDocument();
    });

    it("mobile: the title-row actions reuse the band's compact circle and sit in one group 15px apart", async () => {
      renderRock(true);
      const header = (await screen.findByRole("heading", { name: "Rock" })).closest("header")!;
      const playGenreOnly = await within(header).findByRole("button", { name: "Play genre only" });
      const share = within(header).getByRole("button", { name: "Share Rock" });
      const close = within(header).getByRole("button", { name: "Close" });
      const group = close.parentElement!;
      expect(group).toHaveAttribute("data-action-circle-group");
      expect(playGenreOnly.parentElement).toBe(group);
      expect(share.parentElement).toBe(group);
      for (const button of [playGenreOnly, share, close]) {
        expect(button.querySelector("span")).toHaveClass("bg-[var(--action-button-surface,var(--color-surface-muted))]");
        expect(button).toHaveClass("group");
      }
      expect(group.style.getPropertyValue("--action-button-surface")).toMatch(/^color-mix\(in srgb, .+ 88%, white\)$/);
      expect(group.style.getPropertyValue("--action-button-disk")).toBe("2rem");
      expect(group.style.gap).toBe("calc(15px - var(--layout-touch-target) + var(--action-button-disk))");
    });

    it.each([undefined, "regions"] as const)("mobile: offers no extend control (%s placement)", async (placement) => {
      renderRock(true, placement);
      const header = (await screen.findByRole("heading", { name: "Rock" })).closest("header")!;
      await within(header).findByRole("button", { name: "Play genre only" });
      expect(screen.queryByRole("button", { name: "Extend panel" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Shrink panel" })).not.toBeInTheDocument();
    });

    it("sheet host: shows the mobile actions at a desktop width", async () => {
      renderRock(false, undefined, true);
      const header = (await screen.findByRole("heading", { name: "Rock" })).closest("header")!;
      const playGenreOnly = await within(header).findByRole("button", { name: "Play genre only" });
      const share = within(header).getByRole("button", { name: "Share Rock" });
      const group = within(header).getByRole("button", { name: "Close" }).parentElement!;
      expect(group).toHaveAttribute("data-action-circle-group");
      expect(playGenreOnly.parentElement).toBe(group);
      expect(share.parentElement).toBe(group);

      const global = screen.getByRole("button", { name: /^Global \d+$/ });
      expect(global).toHaveTextContent(/^Global$/);
      const band = global.closest(".genre-action-band") as HTMLElement;
      expect(within(band).queryByRole("button", { name: "Share Rock" })).not.toBeInTheDocument();
      expect(within(band).queryByRole("button", { name: /^Genre/ })).not.toBeInTheDocument();
    });

    it("desktop: Genre and Share stay in the action band, not the title row", async () => {
      renderRock(false);
      const header = (await screen.findByRole("heading", { name: "Rock" })).closest("header")!;
      const band = (await screen.findByRole("button", { name: /^Genre/ })).closest(".genre-action-band") as HTMLElement;
      expect(within(band).getByRole("button", { name: "Share Rock" })).toBeInTheDocument();
      expect(within(header).queryByRole("button", { name: "Share Rock" })).not.toBeInTheDocument();
      expect(within(header).queryByRole("button", { name: "Play genre only" })).not.toBeInTheDocument();
      const extend = within(header).getByRole("button", { name: "Extend panel" });
      expect(extend.parentElement).not.toHaveAttribute("data-action-circle-group");
    });
  });

});
