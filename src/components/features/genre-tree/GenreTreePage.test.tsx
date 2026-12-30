import { describe, it, expect, vi, afterEach } from "vitest";
import { useState } from "react";
import { act, render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { makeGenreUuid } from "@behindthemusictree/grow-core/genre-tree/testing";
import type { GenreUuid } from "@behindthemusictree/grow-core/genre-tree";
import type { GenreTreeViewProps } from "@behindthemusictree/grow-ui/genre-tree";
import GenreTreePageContent from "./GenreTreePage";
import { ViewStateProvider } from "@contexts/ViewStateProvider";

function GenreTreePage() {
  return (
    <ViewStateProvider>
      <GenreTreePageContent />
    </ViewStateProvider>
  );
}

// URL writes are batched into a microtask, so history assertions run after it.
const flushNavigation = () => act(async () => {});

let searchParams = new URLSearchParams();
const pushState = vi.spyOn(window.history, "pushState");
const replaceState = vi.spyOn(window.history, "replaceState");
// URL writes start from window.location, so the rendered params must match it.
const setSearch = (query: string) => {
  Object.getPrototypeOf(window.history).replaceState.call(window.history, null, "", query ? `/?${query}` : "/");
  searchParams = new URLSearchParams(query);
};
const WORLD = makeGenreUuid("world");
const WORLD_DESCENDANT = makeGenreUuid("andes");
let tracklistExpanded = false;
const setTracklistExpandedMock = vi.fn();
import { projectRegionMap } from "@behindthemusictree/region-map/projection";
import { RegionMapIndexSchema } from "@schemas/api/region-map";
import regionMapFixture from "@schemas/api/region-map.world.fixture.json";

const projected = (input: unknown) => projectRegionMap(RegionMapIndexSchema.parse(input), 2026);

vi.mock("@contexts/PlayerPanelProvider", () => ({
  usePlayerPanel: () => ({
    isVisible: false,
    isExpanded: tracklistExpanded,
    setExpanded: setTracklistExpandedMock,
  }),
}));
const routerPushMock = vi.fn();
const regionMapMock = vi.fn<(enabled?: boolean) => unknown>(() => ({ data: undefined, isPending: false, isError: false }));
const lexiconMock = vi.fn<(enabled: boolean) => unknown>(() => ({ entries: [], isPending: false, isError: false }));

vi.mock("@hooks/useRegionMap", () => ({ useRegionMapProjection: (enabled?: boolean) => regionMapMock(enabled) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPushMock, replace: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => searchParams,
}));

const updateGenreParentMutateMock = vi.fn();
const toastSuccessMock = vi.fn();

vi.mock("@hooks/curation/useUpdateGenreParent", () => ({
  useUpdateGenreParent: () => ({ mutate: updateGenreParentMutateMock }),
}));
vi.mock("sonner", () => ({ toast: { success: (...args: unknown[]) => toastSuccessMock(...args) } }));

const useIsAdminMock = vi.fn(() => false);

vi.mock("@hooks/useIsAdmin", () => ({
  useIsAdmin: () => useIsAdminMock(),
}));

vi.mock("@components/features/genre-tree/GenreHistory", () => ({ default: () => <div>Genre history</div> }));
vi.mock("@components/features/genre-curation/GenreDangerZone", () => ({
  default: ({ genre, parent }: { genre: { uuid: string }; parent: { uuid: string } | null }) => (
    <div>{`Danger zone ${genre.uuid}${parent ? ` under ${parent.uuid}` : ""}`}</div>
  ),
}));

const useVisibleGenresMock = vi.fn<
  (options: { artistUuid?: string | null }) => { nodes: unknown[]; isLoading: boolean }
>(() => ({ nodes: [], isLoading: false }));

const treeNode = (uuid: string, name: string, parentUuid: string | null = null, overrides: Record<string, unknown> = {}) => ({
  uuid,
  name,
  treeName: "global",
  parentUuid,
  classificationRootId: parentUuid ? null : uuid,
  scene: null,
  isUnacceptedRoot: false,
  tmtId: null,
  side: null,
  isUmbrella: false,
  wikidataId: null,
  viewsCount: 0,
  ...overrides,
});

// The page memoizes on `nodes` and `edges`, so one result keeps one edge list.
const edgesByNodes = new WeakMap<unknown[], unknown[]>();
const withEdges = (result: { nodes: unknown[]; isLoading: boolean }) => {
  let edges = edgesByNodes.get(result.nodes);
  if (!edges) {
    edges = (result.nodes as ReturnType<typeof treeNode>[]).flatMap(({ uuid, parentUuid }) =>
      parentUuid ? [{ parentId: parentUuid, childId: uuid, type: "classification" }] : [],
    );
    edgesByNodes.set(result.nodes, edges);
  }
  return { ...result, edges };
};

vi.mock("@lib/site-urls", () => ({
  getGrowBackendBaseUrl: () => "/api/grow-proxy",
}));

vi.mock("@behindthemusictree/grow-core/popup", () => ({
  usePopup: () => ({ showPopup: vi.fn(), hidePopup: vi.fn() }),
}));

const hasMainstreamPopRootMock = vi.fn<(nodes: { name: string }[]) => boolean>(() => true);

vi.mock("@behindthemusictree/grow-core/genre-tree", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useVisibleGenres: (options: { artistUuid?: string | null }) => withEdges(useVisibleGenresMock(options)),
  hasMainstreamPopRoot: (nodes: { name: string }[]) => hasMainstreamPopRootMock(nodes),
  useRegionGenreLexicon: (_getBaseUrl: () => string, enabled: boolean) => lexiconMock(enabled),
  SEARCH_QUERY_MIN_LENGTH: 2,
  rankByName: <T,>(items: T[], query: string, getName: (item: T) => string) =>
    items.filter((item) => getName(item).toLowerCase().includes(query.toLowerCase())),
  useArtist: () => ({ status: "idle" }),
  useSong: () => ({ status: "idle" }),
}));

vi.mock("@behindthemusictree/grow-ui/genre-tree", async (importOriginal) => {
  const { SearchBox } = await importOriginal<typeof import("@behindthemusictree/grow-ui/genre-tree")>();
  return ({
  useGenreRemoteSearchGroup: (_base: unknown, query: string, select: (genre: { uuid: GenreUuid }) => void, options: { key?: string; label?: string }) => ({
    key: options.key ?? "genres", label: options.label, items: query ? [{ key: "g-regional", content: "Fra regional", onSelect: () => select({ uuid: makeGenreUuid("regional") }) }] : [],
  }),
  GenreTreeView: (props: GenreTreeViewProps) => {
    const [query, setQuery] = useState("");
    const [focused, setFocused] = useState(false);
    const Groups = props.SearchGroups;
    return (
    <div
      data-testid="genre-tree-view"
      data-readonly={String(props.readOnly)}
      data-focus={props.focusNodeId === undefined ? "absent" : String(props.focusNodeId)}
    >
      {props.getBackendBaseUrl()}
      <span data-testid="share-url">{props.getShareUrl?.({ kind: "genre", genreUuid: makeGenreUuid("rock") } as never)}</span>
      {props.renderGenreDetailExtras?.({ uuid: makeGenreUuid("rock") } as never)}
      {props.renderDangerZone?.({ id: makeGenreUuid("criteria-core") } as never)}
      <span data-testid="artist-filter">{String(props.artistUuid ?? "none")}</span>
      <span data-testid="artist-expanded">{String(props.artistExpanded)}</span>
      <span data-testid="selected-node">{String(props.selectedGenreUuid ?? "none")}</span>
      <span data-testid="default-viewport">{JSON.stringify(props.defaultViewport ?? null)}</span>
      <button onClick={() => props.onViewportChange?.({ x: 10.04, y: -20, zoom: 0.5 })}>Pan</button>
      <span data-testid="world-root">{props.worldSubtree?.rootWikidataId ?? "none"}</span>
      <button onClick={() => props.worldSubtree?.onToggle?.()}>Show World subtree</button>
      <button
        onClick={() => {
          // The wheel clears what a fold takes away through the same callbacks as its own folds.
          if (props.selectedGenreUuid === WORLD_DESCENDANT) props.onSelectedGenreUuidChange?.(null, "replace");
          if (props.focusNodeId === WORLD || props.focusNodeId === WORLD_DESCENDANT) props.onFocusNodeChange?.(null, "collapse");
          props.worldSubtree?.onToggle?.();
        }}
      >
        Hide World subtree
      </button>
      <button onClick={() => props.onSelectedGenreUuidChange?.(makeGenreUuid("rock"))}>Select genre</button>
      <button
        onClick={() => {
          if (props.selectedGenreUuid) props.onSelectedGenreUuidChange?.(null);
          props.onArtistUuidChange?.("band");
        }}
      >
        Pick artist
      </button>
      <button onClick={() => props.onArtistUuidChange?.(null)}>Clear artist</button>
      {props.onParentChanged && (
        <>
          <button
            onClick={() =>
              props.onParentChanged?.({
                genre: makeGenreUuid("criteria-dance-pop") as GenreUuid,
                from: makeGenreUuid("criteria-pop") as GenreUuid,
                to: makeGenreUuid("criteria-core") as GenreUuid,
              })
            }
          >
            Change parent
          </button>
          <button
            onClick={() =>
              props.onParentChanged?.({
                genre: makeGenreUuid("criteria-pop") as GenreUuid,
                from: null,
                to: makeGenreUuid("criteria-core") as GenreUuid,
              })
            }
          >
            Change root parent
          </button>
          <button
            onClick={() =>
              props.onParentChanged?.({
                genre: makeGenreUuid("criteria-dance-pop") as GenreUuid,
                from: makeGenreUuid("criteria-pop") as GenreUuid,
                to: makeGenreUuid("criteria-pop") as GenreUuid,
              })
            }
          >
            Pick published parent
          </button>
        </>
      )}
      <button onClick={() => props.onArtistExpandedChange?.(true)}>Expand artist</button>
      <button onClick={() => setFocused(true)}>Focus search</button>
      <button onClick={() => setQuery("fra")}>Type fra</button>
      {Groups && <Groups query={query} focused={focused} onSelectGenre={(uuid) => props.onSelectedGenreUuidChange?.(uuid)}>{(groups) => (
        <SearchBox label="Test genre search" value={query} onValueChange={setQuery}
          groups={[{ key: "genres", items: [] }, ...groups]} />
      )}</Groups>}
      {props.overlayPanel && (
        <section aria-label={String(props.overlayPanel.title)}>
          {props.overlayPanel.content}
          <button onClick={props.overlayPanel.onClose}>Close panel</button>
          {props.overlayPanel.onExpandedChange && (
            <button onClick={() => props.overlayPanel?.onExpandedChange?.(true)}>Expand panel</button>
          )}
        </section>
      )}
      {props.onFocusNodeChange && (
        <>
          <button onClick={() => props.onFocusNodeChange?.("rock", "zoom-in")}>Zoom in</button>
          <button onClick={() => props.onFocusNodeChange?.(null, "back")}>All genres</button>
          <button onClick={() => props.onFocusNodeChange?.(null, "rejected")}>Reject zoom</button>
        </>
      )}
    </div>
  );
  },
  searchStatus: () => undefined,
  GenreTreeViewSkeleton: () => <div data-testid="genre-tree-view-skeleton" />,
});
});

function renderGenreTreePage() {
  return render(<GenreTreePage />);
}

describe("GenreTreePage", () => {
  afterEach(() => {
    cleanup();
    toastSuccessMock.mockReset();
    updateGenreParentMutateMock.mockReset();
    useVisibleGenresMock.mockReturnValue({ nodes: [], isLoading: false });
    hasMainstreamPopRootMock.mockReturnValue(true);
    useIsAdminMock.mockReturnValue(false);
    setSearch("");
    pushState.mockClear();
    replaceState.mockClear();
    tracklistExpanded = false;
    setTracklistExpandedMock.mockReset();
    routerPushMock.mockReset();
    regionMapMock.mockClear();
    lexiconMock.mockClear();
  });

  it("loads the place index on focus and does not use the map lexicon for genre discovery", async () => {
    renderGenreTreePage();
    await screen.findByTestId("genre-tree-view");
    expect(regionMapMock).toHaveBeenLastCalledWith(false);
    expect(lexiconMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Focus search" }));

    await waitFor(() => expect(regionMapMock).toHaveBeenLastCalledWith(true));
    expect(lexiconMock).not.toHaveBeenCalled();
  });

  it("opens regional search results in the tree and places on the map", async () => {
    regionMapMock.mockReturnValue({ data: projected(regionMapFixture), isPending: false, isError: false });
    lexiconMock.mockReturnValue({
      entries: [
        { itemId: "Q1", uuid: "g-regional", name: "Fra regional", treeName: "regional", isUmbrella: false, viewsCount: 1 },
        { itemId: "Q2", uuid: "g-canonical", name: "Fra canonical", treeName: "canonical", isUmbrella: false, viewsCount: 1 },
      ],
      isPending: false,
      isError: false,
    });
    renderGenreTreePage();
    await screen.findByTestId("genre-tree-view");
    fireEvent.click(screen.getByRole("button", { name: "Type fra" }));

    fireEvent.focus(screen.getByRole("combobox", { name: "Test genre search" }));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "fra" } });
    expect(screen.queryByRole("option", { name: "Fra canonical" })).not.toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("option", { name: "Fra regional" }));
    await flushNavigation();
    expect(new URL(String(pushState.mock.calls.at(-1)?.[2]), "http://localhost").searchParams.get("genre")).toBe(makeGenreUuid("regional"));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "fran" } });
    fireEvent.mouseDown(screen.getByRole("option", { name: /France/ }));
    expect(routerPushMock).toHaveBeenLastCalledWith("/map?region=Q142");
    regionMapMock.mockReturnValue({ data: undefined, isPending: false, isError: false });
    lexiconMock.mockReturnValue({ entries: [], isPending: false, isError: false });
  });

  it("does not offer a place that is inactive in the projected year", async () => {
    const expired = {
      ...regionMapFixture,
      regions: regionMapFixture.regions.map((region) => (region.id === "Q142" ? { ...region, endYear: 1700 } : region)),
    };
    regionMapMock.mockReturnValue({ data: projected(expired), isPending: false, isError: false });
    renderGenreTreePage();
    await screen.findByTestId("genre-tree-view");
    fireEvent.click(screen.getByRole("button", { name: "Type fra" }));

    fireEvent.focus(screen.getByRole("combobox", { name: "Test genre search" }));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "fran" } });

    expect(screen.queryByRole("option", { name: /France/ })).not.toBeInTheDocument();
    regionMapMock.mockReturnValue({ data: undefined, isPending: false, isError: false });
  });

  it("renders the genre tree read-only, hiding its write controls, when not signed in as admin", async () => {
    renderGenreTreePage();

    const view = await screen.findByTestId("genre-tree-view");
    expect(view.dataset.readonly).toBe("true");
    expect(view).toHaveTextContent("/api/grow-proxy");
    expect(screen.getByRole("heading", { name: "Genre Tree" })).toBeInTheDocument();
  });

  it("shows the genre history (Modifications) to admins only", async () => {
    const { unmount } = renderGenreTreePage();
    await screen.findByTestId("genre-tree-view");
    expect(screen.queryByText("Genre history")).toBeNull();
    unmount();

    useIsAdminMock.mockReturnValue(true);
    renderGenreTreePage();
    await screen.findByTestId("genre-tree-view");
    expect(screen.getByText("Genre history")).toBeInTheDocument();
  });

  it("renders the genre tree editable when signed in as admin", async () => {
    useIsAdminMock.mockReturnValue(true);

    renderGenreTreePage();

    const view = await screen.findByTestId("genre-tree-view");
    expect(view.dataset.readonly).toBe("false");
  });

  it("clears the selected genre from the URL when the About panel opens", async () => {
    setSearch(`genre=${makeGenreUuid("rock")}&about`);
    renderGenreTreePage();

    expect(await screen.findByRole("region", { name: "TheMusicTree" })).toBeInTheDocument();
    await waitFor(() => expect(replaceState).toHaveBeenCalledWith(null, "", "/?about="));
  });

  it("removes ?about when the About panel is closed", async () => {
    setSearch("about");
    renderGenreTreePage();

    fireEvent.click(await screen.findByRole("button", { name: "Close panel" }));

    await flushNavigation();
    expect(pushState).toHaveBeenCalledWith(null, "", "/");
  });

  it("closes the About panel when a genre is selected", async () => {
    setSearch("about");
    renderGenreTreePage();

    fireEvent.click(await screen.findByRole("button", { name: "Select genre" }));

    await flushNavigation();
    expect(pushState).toHaveBeenCalledWith(null, "", `/?genre=${makeGenreUuid("rock")}`);
  });

  it("keeps About open and collapses the tracklist when ?about loads with the tracklist expanded", async () => {
    setSearch("about");
    tracklistExpanded = true;
    renderGenreTreePage();

    expect(await screen.findByRole("region", { name: "TheMusicTree" })).toBeInTheDocument();
    expect(setTracklistExpandedMock).toHaveBeenCalledWith(false);
    await flushNavigation();
    expect(replaceState).not.toHaveBeenCalled();
  });

  it("closes About when the tracklist expands while About is open", async () => {
    setSearch("about");
    const { rerender } = renderGenreTreePage();
    await screen.findByRole("region", { name: "TheMusicTree" });

    tracklistExpanded = true;
    rerender(<GenreTreePage />);

    await waitFor(() => expect(replaceState).toHaveBeenCalledWith(null, "", "/"));
  });

  it("leaves the URL alone when the tracklist expands without About", async () => {
    const { rerender } = renderGenreTreePage();
    await screen.findByTestId("genre-tree-view");

    tracklistExpanded = true;
    rerender(<GenreTreePage />);

    await flushNavigation();
    expect(replaceState).not.toHaveBeenCalled();
  });

  describe("parent change undo", () => {
    const nodes = [
      treeNode(makeGenreUuid("criteria-pop"), "Pop"),
      treeNode(makeGenreUuid("criteria-core"), "Core electronic", makeGenreUuid("criteria-pop")),
    ];

    it("offers Undo that moves the genre back under its previous parent by genre uuid", async () => {
      useIsAdminMock.mockReturnValue(true);
      useVisibleGenresMock.mockReturnValue({ nodes, isLoading: false });
      renderGenreTreePage();
      fireEvent.click(await screen.findByRole("button", { name: "Change parent" }));

      expect(toastSuccessMock).toHaveBeenCalledWith("Parent set to Core electronic for the next graph import", expect.anything());
      toastSuccessMock.mock.calls[0][1].action.onClick();
      expect(updateGenreParentMutateMock).toHaveBeenCalledWith({
        uuid: makeGenreUuid("criteria-dance-pop"),
        parent: { uuid: makeGenreUuid("criteria-pop"), name: "Pop" },
        previous: { uuid: makeGenreUuid("criteria-core"), name: "Core electronic" },
      });
    });

    it("offers no Undo when the genre was a root", async () => {
      useIsAdminMock.mockReturnValue(true);
      useVisibleGenresMock.mockReturnValue({ nodes, isLoading: false });
      renderGenreTreePage();
      fireEvent.click(await screen.findByRole("button", { name: "Change root parent" }));

      expect(toastSuccessMock.mock.calls[0][1].action).toBeUndefined();
    });

    it("offers no Undo when the published parent was picked again", async () => {
      useIsAdminMock.mockReturnValue(true);
      useVisibleGenresMock.mockReturnValue({ nodes, isLoading: false });
      renderGenreTreePage();
      fireEvent.click(await screen.findByRole("button", { name: "Pick published parent" }));

      expect(toastSuccessMock).toHaveBeenCalledWith("Parent set to Pop for the next graph import", expect.anything());
      expect(toastSuccessMock.mock.calls[0][1].action).toBeUndefined();
    });

    it("still confirms the move, without Undo, when the new parent is not in the loaded list", async () => {
      useIsAdminMock.mockReturnValue(true);
      renderGenreTreePage();
      fireEvent.click(await screen.findByRole("button", { name: "Change parent" }));

      expect(toastSuccessMock).toHaveBeenCalledWith("Parent change saved for the next graph import");
    });

    it("does not pass onParentChanged to a non-admin", async () => {
      renderGenreTreePage();
      await screen.findByTestId("genre-tree-view");

      expect(screen.queryByRole("button", { name: "Change parent" })).toBeNull();
    });
  });

  describe("artist filter", () => {
    it("pushes ?artist= in place of the genre when an artist is picked", async () => {
      setSearch(`genre=${makeGenreUuid("rock")}&zoom=pop`);
      renderGenreTreePage();

      fireEvent.click(await screen.findByRole("button", { name: "Pick artist" }));

      await flushNavigation();
      expect(pushState).toHaveBeenCalledWith(null, "", "/?zoom=pop&artist=band");
      expect(pushState).toHaveBeenCalledTimes(1);
    });

    it("passes ?artist= to the tree and asks for the artist's visible tree", async () => {
      setSearch("artist=band");
      renderGenreTreePage();

      expect(await screen.findByTestId("artist-filter")).toHaveTextContent("band");
      expect(useVisibleGenresMock).toHaveBeenLastCalledWith(expect.objectContaining({ artistUuid: "band" }));
    });

    it("does not filter by an empty ?artist=", async () => {
      setSearch("artist=");
      renderGenreTreePage();

      await screen.findByTestId("genre-tree-view");
      expect(useVisibleGenresMock).toHaveBeenLastCalledWith(expect.objectContaining({ artistUuid: null }));
    });

    it("allows the pop-core view with the artist's pruned tree", async () => {
      setSearch("artist=band");
      useVisibleGenresMock.mockReturnValue({
        nodes: [treeNode("pop", "Mainstream Pop")],
        isLoading: false,
      });

      renderGenreTreePage();

      const view = await screen.findByTestId("genre-tree-view");
      expect(view).toBeInTheDocument();
      expect(hasMainstreamPopRootMock).toHaveBeenLastCalledWith([expect.objectContaining({ name: "Mainstream Pop" })]);
    });

    it("keeps ?artist= and adds ?genre= when a genre is selected", async () => {
      setSearch("artist=band");
      renderGenreTreePage();

      fireEvent.click(await screen.findByRole("button", { name: "Select genre" }));

      await flushNavigation();
      expect(pushState).toHaveBeenCalledWith(null, "", `/?artist=band&genre=${makeGenreUuid("rock")}`);
    });

    it("keeps ?genre= alongside ?artist= on load", async () => {
      setSearch(`genre=${makeGenreUuid("rock")}&artist=band`);
      useVisibleGenresMock.mockReturnValue({
        nodes: [treeNode("rock", "rock")],
        isLoading: false,
      });
      renderGenreTreePage();

      expect(await screen.findByTestId("selected-node")).toHaveTextContent(makeGenreUuid("rock"));
      await flushNavigation();
      expect(replaceState).not.toHaveBeenCalled();
    });

    it("removes only ?artist= when the filter is cleared", async () => {
      setSearch(`genre=${makeGenreUuid("rock")}&artist=band`);
      useVisibleGenresMock.mockReturnValue({
        nodes: [treeNode("rock", "rock")],
        isLoading: false,
      });
      renderGenreTreePage();

      fireEvent.click(await screen.findByRole("button", { name: "Clear artist" }));

      await flushNavigation();
      expect(pushState).toHaveBeenCalledWith(null, "", `/?genre=${makeGenreUuid("rock")}`);
    });

    it("lets About replace the artist", async () => {
      setSearch("artist=band&about");
      renderGenreTreePage();

      expect(await screen.findByRole("region", { name: "TheMusicTree" })).toBeInTheDocument();
      await waitFor(() => expect(replaceState).toHaveBeenCalledWith(null, "", "/?about="));
    });

    it("collapses the tracklist when the artist panel expands, and the panel when the tracklist expands", async () => {
      setSearch("artist=band");
      const { rerender } = renderGenreTreePage();

      fireEvent.click(await screen.findByRole("button", { name: "Expand artist" }));
      expect(screen.getByTestId("artist-expanded")).toHaveTextContent("true");
      expect(setTracklistExpandedMock).toHaveBeenCalledWith(false);

      tracklistExpanded = true;
      rerender(<GenreTreePage />);
      await waitFor(() => expect(screen.getByTestId("artist-expanded")).toHaveTextContent("false"));
    });
  });

  it("shows the pop-core view while the genre tree is still loading", async () => {
    useVisibleGenresMock.mockReturnValue({ nodes: [], isLoading: true });
    hasMainstreamPopRootMock.mockReturnValue(false);

    renderGenreTreePage();

    const view = await screen.findByTestId("genre-tree-view");
    expect(view).toBeInTheDocument();
  });

  it("throws once loading finishes and the tree has no Mainstream Pop root", async () => {
    useVisibleGenresMock.mockReturnValue({
      nodes: [treeNode("rock", "rock")],
      isLoading: false,
    });
    hasMainstreamPopRootMock.mockReturnValue(false);
    // Swallow React's console.error noise from the thrown render error in this test only.
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(() => renderGenreTreePage()).toThrow(
      'Cannot show "pop-core" view: the loaded genre tree has no "Mainstream Pop" root',
    );

    consoleErrorSpy.mockRestore();
  });

  it("does not blame a missing Mainstream Pop root when the genre tree fetch failed", async () => {
    useVisibleGenresMock.mockReturnValue({ nodes: [], isLoading: false });
    hasMainstreamPopRootMock.mockReturnValue(false);

    renderGenreTreePage();

    expect(await screen.findByTestId("genre-tree-view")).toBeInTheDocument();
  });

  it("ignores unaccepted roots and their subtrees when checking for a Mainstream Pop root", async () => {
    const row = (uuid: string, rootId: string, isUnacceptedRoot = false) =>
      treeNode(uuid, uuid, uuid === rootId ? null : rootId, { isUnacceptedRoot });
    useVisibleGenresMock.mockReturnValue({
      nodes: [row("pop", "pop"), row("pop-child", "pop"), row("new", "new", true), row("new-child", "new")],
      isLoading: false,
    });

    renderGenreTreePage();

    await screen.findByTestId("genre-tree-view");
    expect(hasMainstreamPopRootMock).toHaveBeenLastCalledWith([expect.objectContaining({ name: "pop" })]);
  });

  it("renders the danger zone for the node's genre uuid, with its parent genre", async () => {
    useIsAdminMock.mockReturnValue(true);
    useVisibleGenresMock.mockReturnValue({
      nodes: [
        treeNode(makeGenreUuid("criteria-pop"), "Pop"),
        treeNode(makeGenreUuid("criteria-core"), "Core electronic", makeGenreUuid("criteria-pop")),
      ],
      isLoading: false,
    });

    renderGenreTreePage();

    expect(await screen.findByText(`Danger zone ${makeGenreUuid("criteria-core")} under ${makeGenreUuid("criteria-pop")}`)).toBeInTheDocument();
  });

  it("renders the danger zone without a parent for a genre with several parents", async () => {
    useIsAdminMock.mockReturnValue(true);
    const nodes = [
      treeNode(makeGenreUuid("criteria-pop"), "Pop"),
      treeNode(makeGenreUuid("criteria-rock"), "Rock"),
      treeNode(makeGenreUuid("criteria-core"), "Core electronic", makeGenreUuid("criteria-pop")),
    ];
    withEdges({ nodes, isLoading: false });
    edgesByNodes.get(nodes)!.push({
      parentId: makeGenreUuid("criteria-rock"),
      childId: makeGenreUuid("criteria-core"),
      type: "classification",
    });
    useVisibleGenresMock.mockReturnValue({ nodes, isLoading: false });

    renderGenreTreePage();

    expect(await screen.findByText(`Danger zone ${makeGenreUuid("criteria-core")}`)).toBeInTheDocument();
  });

  describe("path", () => {
    const pop = makeGenreUuid("pop");
    const rock = makeGenreUuid("rock");
    const nodes = [treeNode(pop, "Pop"), treeNode(rock, "Rock", pop)];

    it("removes a ?path= that leads nowhere once the tree has loaded", async () => {
      setSearch(`genre=${rock}&path=${rock}`);
      useVisibleGenresMock.mockReturnValue({ nodes, isLoading: false });

      renderGenreTreePage();
      await flushNavigation();

      expect(replaceState).toHaveBeenLastCalledWith(null, "", `/?genre=${rock}`);
    });

    it.each([
      ["a valid ?path=", `${pop}.${rock}`, false],
      ["?path= while the tree is loading", rock, true],
    ])("keeps %s", async (_, path, isLoading) => {
      setSearch(`genre=${rock}&path=${path}`);
      useVisibleGenresMock.mockReturnValue({ nodes, isLoading });
      replaceState.mockClear();

      renderGenreTreePage();
      await flushNavigation();

      expect(replaceState).not.toHaveBeenCalled();
    });
  });

  describe("zoom", () => {
    it("passes ?zoom= to the pop-core view as is", async () => {
      setSearch("zoom=pop-rock&other=1");

      renderGenreTreePage();

      await waitFor(() => expect(screen.getByTestId("genre-tree-view").dataset.focus).toBe("pop-rock"));
      await flushNavigation();
      expect(replaceState).not.toHaveBeenCalled();
    });

    it("replaces ?zoom= away when the view rejects it", async () => {
      setSearch("zoom=unknown&other=1");

      renderGenreTreePage();

      fireEvent.click(await screen.findByRole("button", { name: "Reject zoom" }));
      await flushNavigation();
      expect(replaceState).toHaveBeenCalledWith(null, "", "/?other=1");
      expect(pushState).not.toHaveBeenCalled();
    });

    it("pushes the zoomed uuid and removes the param when the user zooms back out", async () => {
      setSearch("zoom=pop-rock&other=1");

      renderGenreTreePage();

      fireEvent.click(await screen.findByRole("button", { name: "Zoom in" }));
      await flushNavigation();
      expect(pushState).toHaveBeenLastCalledWith(null, "", "/?zoom=rock&other=1");

      fireEvent.click(screen.getByRole("button", { name: "All genres" }));
      await flushNavigation();
      expect(pushState).toHaveBeenLastCalledWith(null, "", "/?other=1");
      expect(replaceState).not.toHaveBeenCalled();
    });
  });

  describe("World subtree toggle", () => {
    it("collapses World through its Wikidata identifier", async () => {
      renderGenreTreePage();

      expect(await screen.findByTestId("world-root")).toHaveTextContent("Q205049");
    });

    it("drops only the stale view when the subtree opens", async () => {
      setSearch(`genre=${WORLD_DESCENDANT}&zoom=${WORLD}&view=1.0,2.0,1.50&other=1`);

      renderGenreTreePage();

      fireEvent.click(await screen.findByRole("button", { name: "Show World subtree" }));
      await flushNavigation();
      expect(replaceState).toHaveBeenCalledWith(null, "", `/?genre=${WORLD_DESCENDANT}&zoom=${WORLD}&other=1`);
      expect(pushState).not.toHaveBeenCalled();
    });

    it("clears a direct link's World descendant targets on collapse, and back restores the link", async () => {
      const link = `genre=${WORLD_DESCENDANT}&zoom=${WORLD_DESCENDANT}&view=1.0,2.0,1.50&other=1`;
      setSearch(link);

      const { rerender } = renderGenreTreePage();

      fireEvent.click(await screen.findByRole("button", { name: "Hide World subtree" }));
      await flushNavigation();
      expect(replaceState).toHaveBeenCalledWith(null, "", "/?other=1");
      expect(pushState).not.toHaveBeenCalled();

      setSearch(link);
      rerender(<GenreTreePage />);
      expect(screen.getByTestId("selected-node")).toHaveTextContent(WORLD_DESCENDANT);
      expect(screen.getByTestId("genre-tree-view").dataset.focus).toBe(WORLD_DESCENDANT);
    });

    it("keeps a selected World root and drops only the zoom on World on collapse", async () => {
      setSearch(`genre=${WORLD}&zoom=${WORLD}`);

      renderGenreTreePage();

      fireEvent.click(await screen.findByRole("button", { name: "Hide World subtree" }));
      await flushNavigation();
      expect(replaceState).toHaveBeenCalledWith(null, "", `/?genre=${WORLD}`);
    });

    it("keeps a zoom outside World when only the selection is hidden", async () => {
      setSearch(`genre=${WORLD_DESCENDANT}&zoom=pop-rock`);

      renderGenreTreePage();

      fireEvent.click(await screen.findByRole("button", { name: "Hide World subtree" }));
      await flushNavigation();
      expect(replaceState).toHaveBeenCalledWith(null, "", "/?zoom=pop-rock");
    });
  });

  describe("genre and viewport URL state", () => {
    it("reads the selected genre from ?genre=", async () => {
      setSearch(`genre=${makeGenreUuid("rock")}`);

      renderGenreTreePage();

      expect(await screen.findByTestId("selected-node")).toHaveTextContent(makeGenreUuid("rock"));
    });

    it("pushes ?genre= when the user selects a genre", async () => {
      setSearch("other=1");

      renderGenreTreePage();

      fireEvent.click(await screen.findByRole("button", { name: "Select genre" }));
      await flushNavigation();
      expect(pushState).toHaveBeenCalledWith(null, "", `/?other=1&genre=${makeGenreUuid("rock")}`);
    });

    it("seeds the view from ?view= on load", async () => {
      setSearch("view=12.5,-3,0.75");

      renderGenreTreePage();

      expect(await screen.findByTestId("default-viewport")).toHaveTextContent('{"x":12.5,"y":-3,"zoom":0.75}');
    });

    it("keeps the display params out of the share link", async () => {
      setSearch(`layout=merged&other=1&size=views&view=1,2,3&zoom=${makeGenreUuid("rock")}`);

      renderGenreTreePage();

      expect(await screen.findByTestId("share-url")).toHaveTextContent(`/?other=1&genre=${makeGenreUuid("rock")}`);
    });

    it("replaces a malformed ?view= away without seeding", async () => {
      setSearch("view=1,2");

      renderGenreTreePage();

      await waitFor(() => expect(replaceState).toHaveBeenCalledWith(null, "", "/"));
      expect(screen.getByTestId("default-viewport")).toHaveTextContent("null");
    });

    it("replaces ?view= with the rounded viewport when the view moves", async () => {
      renderGenreTreePage();

      fireEvent.click(await screen.findByRole("button", { name: "Pan" }));
      await flushNavigation();
      expect(replaceState).toHaveBeenCalledWith(null, "", "/?view=10.0%2C-20.0%2C0.50");
      expect(pushState).not.toHaveBeenCalled();
    });

    it("skips the write when the view already matches ?view=", async () => {
      setSearch("view=10.0,-20.0,0.50");

      renderGenreTreePage();

      fireEvent.click(await screen.findByRole("button", { name: "Pan" }));
      await flushNavigation();
      expect(replaceState).not.toHaveBeenCalled();
    });

    it("drops ?view= when the user zooms into a frame", async () => {
      setSearch("view=1,2,1");

      renderGenreTreePage();

      fireEvent.click(await screen.findByRole("button", { name: "Zoom in" }));
      await flushNavigation();
      expect(pushState).toHaveBeenLastCalledWith(null, "", "/?zoom=rock");
    });

    it("hands an unknown genre to the view as is and leaves the URL alone", async () => {
      setSearch("genre=ghost&other=1");
      useVisibleGenresMock.mockReturnValue({
        nodes: [treeNode("rock", "rock")],
        isLoading: false,
      });

      renderGenreTreePage();

      expect(await screen.findByTestId("selected-node")).toHaveTextContent("ghost");
      await flushNavigation();
      expect(replaceState).not.toHaveBeenCalled();
    });

    it("keeps a known ?genre= and waits for the tree before judging it", async () => {
      setSearch(`genre=${makeGenreUuid("rock")}`);
      useVisibleGenresMock.mockReturnValue({ nodes: [], isLoading: true });

      const { rerender } = renderGenreTreePage();
      await screen.findByTestId("genre-tree-view");
      await flushNavigation();
      expect(replaceState).not.toHaveBeenCalled();

      useVisibleGenresMock.mockReturnValue({
        nodes: [treeNode("rock", "rock")],
        isLoading: false,
      });
      rerender(<GenreTreePage />);
      await flushNavigation();
      expect(replaceState).not.toHaveBeenCalled();
    });

    it("does not strip a genre selected after the list loaded, before it refetches", async () => {
      useVisibleGenresMock.mockReturnValue({
        nodes: [treeNode("rock", "rock")],
        isLoading: false,
      });

      const { rerender } = renderGenreTreePage();
      await screen.findByTestId("genre-tree-view");

      setSearch("genre=just-created");
      rerender(<GenreTreePage />);
      await flushNavigation();
      expect(replaceState).not.toHaveBeenCalled();
    });
  });
});
