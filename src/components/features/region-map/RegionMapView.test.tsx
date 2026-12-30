import type { RegionMapCanvasProps } from "@behindthemusictree/region-map";
import { makeGenreUuid } from "@behindthemusictree/grow-core/genre-tree/testing";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import fixture from "@schemas/api/region-map.world.fixture.json";
import { RegionMapIndexSchema, type Region } from "@schemas/api/region-map";
import RegionMapView from "./RegionMapView";
import { ViewStateProvider, useViewState } from "@contexts/ViewStateProvider";

const index = RegionMapIndexSchema.parse(fixture);
let data: typeof index | null = index;
let indexRequests = 0;
let chartMounts = 0;
type ChartProps = Omit<RegionMapCanvasProps, "onRegionClick">;
let lastProps: ChartProps;
let indexPending = false;
let playback: { country: string | null; ready: boolean; error: Error | null } = { country: null, ready: true, error: null };
let search = new URLSearchParams();
let genreDetail: { status: "loading" | "error" | "success"; wikidataId?: string } = { status: "success", wikidataId: "Q1" };
const pushState = vi.spyOn(window.history, "pushState");
const replaceState = vi.spyOn(window.history, "replaceState");
// URL writes go through the History API and start from window.location, so the rendered params must match it.
const setSearch = (query: string) => {
  Object.getPrototypeOf(window.history).replaceState.call(window.history, null, "", query ? `/map?${query}` : "/map");
  search = new URLSearchParams(query);
};
// URL writes are batched into a microtask, so history assertions run after it.
const flushNavigation = () => act(async () => {});

function SnapshotProbe() {
  const { mapSnapshot } = useViewState();
  return <output aria-label="Map snapshot">{JSON.stringify(mapSnapshot)}</output>;
}

vi.mock("@behindthemusictree/grow-core/transport", () => ({
  usePlaybackContext: () => playback,
}));
const useNightModeMock = vi.fn(() => ({ nightMode: false }));
vi.mock("@contexts/NightModeProvider", () => ({ useNightMode: () => useNightModeMock() }));
const useIsAdminMock = vi.fn(() => false);
vi.mock("@hooks/useIsAdmin", () => ({ useIsAdmin: () => useIsAdminMock() }));
let playerExpanded = false;
const setPlayerExpanded = vi.fn();
vi.mock("@contexts/PlayerPanelProvider", () => ({
  usePlayerPanel: () => ({ isExpanded: playerExpanded, setExpanded: setPlayerExpanded }),
}));
vi.mock("@components/features/genre-tree/GenreHistory", () => ({ default: () => <div>Genre history</div> }));

vi.mock("@hooks/useRegionMap", () => ({
  useRegionMapIndex: () => {
    indexRequests += 1;
    return { data, isPending: indexPending, isError: false };
  },
}));

vi.mock("@behindthemusictree/grow-core/genre-tree", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@behindthemusictree/grow-core/genre-tree")>()),
  useArtist: () => ({ status: "idle" }),
  useFetchGenreDetail: (id: string | null) => {
    if (id === null) return { status: "idle" };
    if (genreDetail.status !== "success") return { status: genreDetail.status };
    return { status: "success", genre: { wikidataId: genreDetail.wikidataId } };
  },
  useSong: () => ({ status: "idle" }),
  useRegionGenreLexicon: () => ({ entries: [{ itemId: "Q1", uuid: makeGenreUuid("relative"), name: "Relative" }], isPending: false, isError: false }),
}));

vi.mock("./RegionMapSearch", () => ({
  default: ({ onPick, onPickArtist, onPickSong }: { onPick: (region: string | null, genre: string | null) => void; onPickArtist: (uuid: string) => void; onPickSong: (uuid: string) => void }) => (
    <>
      <button onClick={() => onPick(null, makeGenreUuid("regional"))}>Pick regional genre</button>
      <button onClick={() => onPick(null, makeGenreUuid("relative"))}>Pick relative genre</button>
      <button onClick={() => onPick("JO", null)}>Pick Joseon</button>
      <button onClick={() => onPickArtist("artist-1")}>Pick artist</button>
      <button onClick={() => onPickSong("song-1")}>Pick song</button>
    </>
  ),
}));
vi.mock("@behindthemusictree/grow-ui/genre-tree", () => ({
  RegionGlobeIcon: () => <svg data-testid="region-globe-icon" />,
  EntityDetailPanel: ({ songUuid, artistUuid, onSongUuidChange, onArtistUuidChange, onSelectGenre }: { songUuid: string | null; artistUuid: string | null; onSongUuidChange: (uuid: string | null) => void; onArtistUuidChange: (uuid: string | null) => void; onSelectGenre: (genre: { uuid: string }) => void }) => (
    <section aria-label="Entity detail">
      {songUuid ?? artistUuid}
      <button onClick={() => onSongUuidChange(null)}>Close song</button>
      <button onClick={() => onArtistUuidChange(null)}>Close artist</button>
      <button onClick={() => onSelectGenre({ uuid: makeGenreUuid("relative") })}>Open song genre</button>
    </section>
  ),
  GenreDetailPanel: ({ genreUuid, onClose, onSelectGenre, collapsed, expanded, onExpandedChange, edgeTab, extras, shareUrl }: { shareUrl?: string; expanded?: boolean; onExpandedChange?: (expanded: boolean) => void; extras?: { renderGenreDetailExtras?: (overview: { uuid: string }) => React.ReactNode }; genreUuid: string; onClose: () => void; onSelectGenre: (uuid: string) => void; collapsed: boolean; edgeTab: { edge: { label: string; onClick: () => void } | null; center: { label: string; onClick: () => void } | null } }) => (
    <section aria-label="Genre detail" data-collapsed={String(collapsed)} data-expanded={String(expanded)}>
      <button onClick={() => onExpandedChange?.(true)}>Extend genre</button>
      {genreUuid}<button onClick={onClose}>Close genre</button>
      <span data-testid="share-url">{shareUrl}</span>
      {extras?.renderGenreDetailExtras?.({ uuid: genreUuid })}
      <button onClick={() => onSelectGenre(makeGenreUuid("relative"))}>Relative</button>
      <button onClick={(edgeTab.edge ?? edgeTab.center)!.onClick}>{(edgeTab.edge ?? edgeTab.center)!.label}</button>
    </section>
  ),
}));

vi.mock("./RegionDetailPanel", () => ({
  default: ({ region, onZoomTo, onClose }: { region: Region; onZoomTo: (r: Region) => void; onClose: () => void }) => (
    <section aria-label={`Panel ${region.name}`} data-detail-panel="">
      <button type="button" onClick={() => onZoomTo(region)}>
        Zoom to
      </button>
      <button type="button" onClick={onClose}>
        Close
      </button>
    </section>
  ),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/map",
  useSearchParams: () => search,
}));

let chartLoading = false;
vi.mock("next/dynamic", () => ({
  default: (_load: unknown, options?: { loading?: () => unknown }) =>
    function Chart({
      onRegionClick,
      ...props
    }: RegionMapCanvasProps) {
      lastProps = props;
      useEffect(() => {
        chartMounts += 1;
      }, []);
      if (chartLoading) return options?.loading?.() ?? null;
      return (
        <>
          {Array.from(props.projection.regions.values()).map((region) => (
            <button key={region.id} type="button" onClick={() => onRegionClick(region)}>
              {`click ${region.id}`}
            </button>
          ))}
        </>
      );
    },
}));

const titledEntities = vi.fn();
vi.mock("@hooks/useEntityDocumentTitle", () => ({
  useEntityDocumentTitle: (artist: string | null, song: string | null) => titledEntities(artist, song),
}));

const url = (call: unknown[]) => new URL(String(call[2]), "http://localhost");

beforeEach(() => {
  setSearch("");
  pushState.mockClear();
  replaceState.mockClear();
});

afterEach(() => {
  cleanup();
  chartMounts = 0;
  indexRequests = 0;
  chartLoading = false;
  indexPending = false;
  data = index;
  playback = { country: null, ready: true, error: null };
  genreDetail = { status: "success", wikidataId: "Q1" };
});

describe("RegionMapView", () => {
  beforeEach(() => {
    useIsAdminMock.mockReturnValue(false);
    useNightModeMock.mockReturnValue({ nightMode: false });
  });

  it("passes the configured tile origin and night mode to the canvas", () => {
    useNightModeMock.mockReturnValue({ nightMode: true });
    render(<ViewStateProvider><RegionMapView /></ViewStateProvider>);

    expect(lastProps.tilesBaseUrl).toBe("https://tiles.example.com");
    expect(lastProps.nightMode).toBe(true);
  });

  const datedFrance = (dates: { startYear: number | null; endYear: number | null }) =>
    RegionMapIndexSchema.parse({
      ...fixture,
      regions: fixture.regions.map((region) => (region.id === "Q12130" ? { ...region, ...dates } : region)),
    });

  it("ignores a deep link to a region inactive in the current year, keeping the other parameters", async () => {
    data = datedFrance({ startYear: 1600, endYear: 1713 });
    setSearch("region=Q12130&artist=artist-1");
    render(<RegionMapView />, { wrapper: ViewStateProvider });
    await flushNavigation();

    expect(screen.queryByRole("button", { name: "click Q12130" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Panel Brittany" })).not.toBeInTheDocument();
    expect(lastProps.focus).toBeNull();
    expect(lastProps.selectedId).toBeNull();
    expect(replaceState).toHaveBeenCalledWith(null, "", "/map?artist=artist-1");
  });

  it("follows the clock across a region's end and back, on one request's snapshot", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      data = datedFrance({ startYear: 1600, endYear: 1713 });
      vi.setSystemTime(new Date(1712, 5, 1));
      const { rerender } = render(<RegionMapView />, { wrapper: ViewStateProvider });
      expect(screen.getByRole("button", { name: "click Q12130" })).toBeInTheDocument();

      vi.setSystemTime(new Date(1713, 5, 1));
      rerender(<RegionMapView />);
      expect(screen.queryByRole("button", { name: "click Q12130" })).not.toBeInTheDocument();

      vi.setSystemTime(new Date(1712, 5, 1));
      rerender(<RegionMapView />);
      expect(screen.getByRole("button", { name: "click Q12130" })).toBeInTheDocument();
      // The query is keyed without the year, so a year change asks the hook nothing new.
      expect(indexRequests).toBeGreaterThan(0);
      expect(chartMounts).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("drops the selection when the selected region's period ends", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      data = datedFrance({ startYear: 1600, endYear: 1713 });
      vi.setSystemTime(new Date(1712, 5, 1));
      setSearch("region=Q12130");
      const { rerender } = render(<RegionMapView />, { wrapper: ViewStateProvider });
      expect(lastProps.selectedId).toBe("Q12130");

      vi.setSystemTime(new Date(1713, 5, 1));
      rerender(<RegionMapView />);
      await flushNavigation();

      expect(lastProps.selectedId).toBeNull();
      expect(replaceState).toHaveBeenCalledWith(null, "", "/map");
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows the genre history (Modifications) to admins only", () => {
    setSearch(`genre=${makeGenreUuid("regional")}`);
    const { unmount } = render(<RegionMapView />, { wrapper: ViewStateProvider });
    expect(screen.queryByText("Genre history")).toBeNull();
    unmount();

    useIsAdminMock.mockReturnValue(true);
    render(<RegionMapView />, { wrapper: ViewStateProvider });
    expect(screen.getByText("Genre history")).toBeInTheDocument();
  });

  it("opens an explicit genre without a region and preserves the camera on close", async () => {
    setSearch(`genre=${makeGenreUuid("regional")}&at=2,46,5`);
    render(<RegionMapView />, { wrapper: ViewStateProvider });
    expect(screen.getByRole("region", { name: "Genre detail" })).toHaveTextContent(makeGenreUuid("regional"));
    expect(screen.queryByRole("region", { name: /Panel/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close genre" }));
    await flushNavigation();
    expect(url(pushState.mock.calls.at(-1)! ).searchParams.get("genre")).toBeNull();
    expect(url(pushState.mock.calls.at(-1)! ).searchParams.get("at")).toBe("2,46,5");
  });

  it("hands a malformed genre to the panel as is, with no separate unavailable overlay", () => {
    setSearch("genre=not-a-uuid");
    render(<RegionMapView />, { wrapper: ViewStateProvider });

    expect(screen.getByRole("region", { name: "Genre detail" })).toHaveTextContent("not-a-uuid");
    expect(screen.queryByText("Genre unavailable")).toBeNull();
  });

  it("treats an empty ?genre= as no selection", () => {
    setSearch("genre=");
    render(<RegionMapView />, { wrapper: ViewStateProvider });

    expect(screen.queryByRole("region", { name: "Genre detail" })).toBeNull();
  });

  it("unselects both the genre and its region when the genre panel closes", async () => {
    setSearch(`genre=${makeGenreUuid("regional")}&region=Q142`);
    render(<RegionMapView />, { wrapper: ViewStateProvider });
    fireEvent.click(screen.getByRole("button", { name: "Close genre" }));
    await flushNavigation();
    const params = url(pushState.mock.calls.at(-1)!).searchParams;
    expect(params.get("genre")).toBeNull();
    expect(params.get("region")).toBeNull();
  });

  it("follows a released sheet on every frame, while it moves by transform alone", async () => {
    setSearch("region=Q142");
    const { container } = render(<RegionMapView />, { wrapper: ViewStateProvider });
    const panel = container.querySelector<HTMLElement>("[data-detail-panel]")!;
    let top = -300;
    vi.spyOn(panel, "getBoundingClientRect").mockImplementation(() => ({ top }) as DOMRect);
    const inset = () => container.querySelector<HTMLElement>('[style*="--region-sheet-inset"]')?.style.getPropertyValue("--region-sheet-inset");

    panel.setAttribute("data-sheet-resizing", "");
    await waitFor(() => expect(inset()).toBe("300px"));
    // A running transition mutates nothing: only the box moves.
    top = -200;
    await waitFor(() => expect(inset()).toBe("200px"));
  });

  it("opens About over the map without leaving it", () => {
    setSearch("about");
    render(<RegionMapView />, { wrapper: ViewStateProvider });

    expect(screen.getByText("The map of the world's music.")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/map");
  });

  it("lists the map data sources in About", () => {
    setSearch("about");
    render(<RegionMapView />, { wrapper: ViewStateProvider });

    expect(screen.getByRole("heading", { name: "Map data" })).toBeInTheDocument();
  });

  it("hides the map credit label once WebGL is refused", () => {
    data = RegionMapIndexSchema.parse({
      ...fixture,
      sources: {
        geography: {
          ...fixture.sources.geography,
          credits: [
            { credit: "© OpenStreetMap contributors", license: "ODbL-1.0", licenseUrl: "https://www.openstreetmap.org/copyright", sourceUrl: null, citation: null },
          ],
        },
      },
    });
    render(<RegionMapView />, { wrapper: ViewStateProvider });
    const credit = screen.getByRole("link", { name: "© OpenStreetMap contributors" });
    expect(credit).toBeInTheDocument();

    act(() => lastProps.onWebglFailed());

    expect(credit).not.toBeInTheDocument();
  });

  it("closes About with its button, keeping the camera", async () => {
    setSearch("about&at=2.5,46,5");
    render(<RegionMapView />, { wrapper: ViewStateProvider });
    fireEvent.click(screen.getByRole("button", { name: "TheMusicTree" }));
    await flushNavigation();

    const params = url(pushState.mock.calls.at(-1)!).searchParams;
    expect(params.has("about")).toBe(false);
    expect(params.get("at")).toBe("2.5,46,5");
  });

  it("starts compact again when another genre is selected", async () => {
    setSearch(`genre=${makeGenreUuid("rock")}`);
    const { rerender } = render(<RegionMapView />, { wrapper: ViewStateProvider });
    const panel = () => screen.getByRole("region", { name: "Genre detail" });

    fireEvent.click(screen.getByRole("button", { name: "Extend genre" }));
    expect(panel()).toHaveAttribute("data-expanded", "true");

    setSearch(`genre=${makeGenreUuid("relative")}`);
    rerender(<RegionMapView />);
    expect(panel()).toHaveAttribute("data-expanded", "false");
  });

  it("opening About collapses an expanded tracklist", () => {
    playerExpanded = true;
    setSearch("about");
    render(<RegionMapView />, { wrapper: ViewStateProvider });

    expect(setPlayerExpanded).toHaveBeenCalledWith(false);
    playerExpanded = false;
  });

  it("expanding the tracklist closes About", async () => {
    setSearch("about");
    const { rerender } = render(<RegionMapView />, { wrapper: ViewStateProvider });
    playerExpanded = true;
    rerender(<RegionMapView />);
    await flushNavigation();

    const params = url(pushState.mock.calls.at(-1)!).searchParams;
    expect(params.has("about")).toBe(false);
    playerExpanded = false;
  });

  it("picking a region on the map closes About", async () => {
    setSearch("about");
    render(<RegionMapView />, { wrapper: ViewStateProvider });
    fireEvent.click(screen.getByRole("button", { name: "click Q12130" }));
    await flushNavigation();

    const params = url(pushState.mock.calls.at(-1)!).searchParams;
    expect(params.has("about")).toBe(false);
    expect(params.get("region")).toBe("Q12130");
  });

  it("drops a selection carried in with About, keeping About open", async () => {
    setSearch("about&region=Q12130&genre=" + makeGenreUuid("regional"));
    render(<RegionMapView />, { wrapper: ViewStateProvider });
    await flushNavigation();

    const params = url(replaceState.mock.calls.at(-1)!).searchParams;
    expect(params.has("about")).toBe(true);
    expect(params.get("region")).toBeNull();
    expect(params.get("genre")).toBeNull();
    expect(lastProps.focus).toBeNull();
  });

  it("does not frame a genre carried in with About", async () => {
    setSearch("about&genre=" + makeGenreUuid("relative"));
    render(<RegionMapView />, { wrapper: ViewStateProvider });
    await flushNavigation();

    expect(lastProps.focus).toBeNull();
  });

  it("reopens a collapsed panel when the same genre is picked again", () => {
    setSearch(`genre=${makeGenreUuid("regional")}&region=Q142`);
    render(<RegionMapView />, { wrapper: ViewStateProvider });
    fireEvent.click(screen.getByRole("button", { name: "Hide panel" }));
    expect(screen.getByRole("region", { name: "Genre detail" })).toHaveAttribute("data-collapsed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Pick regional genre" }));
    expect(screen.getByRole("region", { name: "Genre detail" })).toHaveAttribute("data-collapsed", "false");
  });

  it("keeps map context during family navigation", async () => {
    setSearch(`genre=${makeGenreUuid("regional")}&region=Q142&at=2,46,5`);
    render(<RegionMapView />, { wrapper: ViewStateProvider });
    fireEvent.click(screen.getByRole("button", { name: "Relative" }));
    await flushNavigation();
    const params = url(pushState.mock.calls.at(-1)! ).searchParams;
    expect(params.get("genre")).toBe(makeGenreUuid("relative"));
    expect(params.get("region")).toBe("Q142");
    expect(params.get("at")).toBe("2,46,5");
  });

  describe("home country", () => {
    const frenchIndex = () =>
      RegionMapIndexSchema.parse({
        ...fixture,
        regions: fixture.regions.map((region) =>
          region.id === "Q142" ? { ...region, isoCode: "FR", mainBbox: [-5, 42, 9, 51] } : region,
        ),
      });

    it("centres the opening globe on the visitor's country", () => {
      data = frenchIndex();
      playback = { country: "FR", ready: true, error: null };
      render(<RegionMapView />, { wrapper: ViewStateProvider });

      expect(lastProps.homeCenter).toEqual([2, 46.5]);
    });

    it("waits for the playback context before opening, then does not move the globe again", () => {
      data = frenchIndex();
      playback = { country: null, ready: false, error: null };
      const { rerender } = render(<RegionMapView />, { wrapper: ViewStateProvider });
      expect(screen.getByRole("region", { name: "Loading region map" })).toBeInTheDocument();
      expect(chartMounts).toBe(0);

      playback = { country: "FR", ready: true, error: null };
      rerender(<RegionMapView />);
      expect(lastProps.homeCenter).toEqual([2, 46.5]);

      playback = { country: "US", ready: true, error: null };
      rerender(<RegionMapView />);
      expect(lastProps.homeCenter).toEqual([2, 46.5]);
    });

    it("opens on the world when the playback context fails", () => {
      data = frenchIndex();
      playback = { country: null, ready: false, error: new Error("down") };
      render(<RegionMapView />, { wrapper: ViewStateProvider });

      expect(lastProps.homeCenter).toBeNull();
    });

    it("leaves a URL camera or region alone and does not wait for the context", () => {
      data = frenchIndex();
      playback = { country: "FR", ready: false, error: null };
      setSearch("at=2,46,5");
      render(<RegionMapView />, { wrapper: ViewStateProvider });
      expect(lastProps.homeCenter).toBeNull();
      cleanup();

      setSearch("region=Q142");
      render(<RegionMapView />, { wrapper: ViewStateProvider });
      expect(lastProps.homeCenter).toBeNull();
    });
  });

  it("shows one named busy region while the index loads, then the map", () => {
    data = index;
    indexPending = true;
    const { rerender } = render(<RegionMapView />, { wrapper: ViewStateProvider });
    expect(screen.getByRole("region", { name: "Loading region map" })).toHaveAttribute("aria-busy", "true");

    indexPending = false;
    rerender(<RegionMapView />);
    expect(screen.queryByRole("region", { name: "Loading region map" })).toBeNull();
  });

  it("shows the same busy region while the canvas loads, then the map", () => {
    data = index;
    chartLoading = true;
    const { rerender } = render(<RegionMapView />, { wrapper: ViewStateProvider });
    expect(screen.getByRole("region", { name: "Loading region map" })).toHaveAttribute("aria-busy", "true");

    chartLoading = false;
    rerender(<RegionMapView />);
    expect(screen.queryByRole("region", { name: "Loading region map" })).toBeNull();
    expect(screen.getAllByRole("button", { name: /^click / }).length).toBeGreaterThan(0);
  });

  it("renders nothing before the region map is computed", () => {
    data = null;
    const { container } = render(<RegionMapView />, { wrapper: ViewStateProvider });

    expect(container.childElementCount).toBe(0);
  });

  it("opens a region without a boundary without moving the camera", async () => {
    data = RegionMapIndexSchema.parse({
      ...fixture,
      regions: [...fixture.regions, {
        ...fixture.regions[0],
        id: "JO",
        name: "Joseon",
        kind: "cultural_region",
        drawingId: null,
        bbox: null,
        mainBbox: undefined,
        centroid: null,
      }],
    });
    setSearch("region=JO");
    const { unmount } = render(<RegionMapView />, { wrapper: ViewStateProvider });

    expect(screen.getByRole("region", { name: "Panel Joseon" })).toBeInTheDocument();
    expect(lastProps.focus).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Zoom to" }));
    expect(lastProps.focus).toBeNull();
    await flushNavigation();
    expect(pushState).not.toHaveBeenCalled();
    unmount();

    setSearch("");
    render(<RegionMapView />, { wrapper: ViewStateProvider });
    fireEvent.click(screen.getByRole("button", { name: "Pick Joseon" }));
    await flushNavigation();
    expect(url(pushState.mock.calls[0]).searchParams.get("region")).toBe("JO");
  });

  it("selects a region on click without drilling into it", async () => {
    render(<RegionMapView />, { wrapper: ViewStateProvider });

    fireEvent.click(screen.getByText("click Q142"));

    await flushNavigation();
    expect(url(pushState.mock.calls[0]).searchParams.get("region")).toBe("Q142");
  });

  it("frames a region selected through the URL, such as browser back", () => {
    const { rerender } = render(<RegionMapView />, { wrapper: ViewStateProvider });
    const before = lastProps.focus;

    setSearch("region=Q142");
    rerender(<RegionMapView />);

    expect(lastProps.focus).toEqual({ ids: ["Q142"], seq: (before?.seq ?? 0) + 1 });
  });

  it("frames the region a newly selected genre is listed under", () => {
    setSearch("region=Q12130&genre=" + makeGenreUuid("regional"));
    const { rerender } = render(<RegionMapView />, { wrapper: ViewStateProvider });
    const before = lastProps.focus;

    setSearch("region=Q12130&genre=" + makeGenreUuid("relative"));
    rerender(<RegionMapView />);

    expect(lastProps.focus).toEqual({ ids: ["Q142"], seq: (before?.seq ?? 0) + 1 });
  });

  it("frames a region again when it is reselected after the selection was cleared", () => {
    setSearch("region=Q142");
    const { rerender } = render(<RegionMapView />, { wrapper: ViewStateProvider });

    setSearch("");
    rerender(<RegionMapView />);
    const before = lastProps.focus;
    setSearch("region=Q142");
    rerender(<RegionMapView />);

    expect(lastProps.focus).toEqual({ ids: ["Q142"], seq: (before?.seq ?? 0) + 1 });
  });

  it("keeps the framing when the selected region already lists the genre", () => {
    setSearch("region=Q142&genre=" + makeGenreUuid("regional"));
    const { rerender } = render(<RegionMapView />, { wrapper: ViewStateProvider });
    const before = lastProps.focus;

    setSearch("region=Q142&genre=" + makeGenreUuid("relative"));
    rerender(<RegionMapView />);

    expect(lastProps.focus).toEqual(before);
  });

  it("frames the region of a genre carried in by the URL on opening", () => {
    setSearch("genre=" + makeGenreUuid("relative"));
    render(<RegionMapView />, { wrapper: ViewStateProvider });

    expect(lastProps.focus).toEqual({ ids: ["Q142"], seq: 1 });
  });

  it("frames the genre when the region of the link is dropped", () => {
    setSearch("region=Q0&genre=" + makeGenreUuid("relative"));
    render(<RegionMapView />, { wrapper: ViewStateProvider });

    expect(lastProps.focus).toEqual({ ids: ["Q142"], seq: 1 });
  });

  it("outlines and frames every region listing the genre", () => {
    data = RegionMapIndexSchema.parse({
      ...fixture,
      regions: fixture.regions.map((region) =>
        region.id === "Q183" ? { ...region, genres: [{ itemId: "Q1", relation: "regional" }] } : region,
      ),
    });
    setSearch("genre=" + makeGenreUuid("relative"));
    render(<RegionMapView />, { wrapper: ViewStateProvider });

    expect([...lastProps.highlightIds].sort()).toEqual(["Q142", "Q183"]);
    expect([...(lastProps.focus?.ids ?? [])].sort()).toEqual(["Q142", "Q183"]);
  });

  it("frames the genre again when it is picked while already open", () => {
    setSearch("genre=" + makeGenreUuid("relative"));
    render(<RegionMapView />, { wrapper: ViewStateProvider });
    const before = lastProps.focus;

    fireEvent.click(screen.getByRole("button", { name: "Pick relative genre" }));

    expect(lastProps.focus).toEqual({ ids: ["Q142"], seq: (before?.seq ?? 0) + 1 });
  });

  it("outlines nothing without a selected genre", () => {
    render(<RegionMapView />, { wrapper: ViewStateProvider });

    expect(lastProps.highlightIds).toEqual([]);
  });

  it("shares only the genre from the genre panel", () => {
    const genre = makeGenreUuid("relative");
    setSearch("region=Q142&at=2,46,5&artist=" + makeGenreUuid("regional") + "&genre=" + genre);
    render(<RegionMapView />, { wrapper: ViewStateProvider });

    expect(screen.getByTestId("share-url")).toHaveTextContent(new RegExp(`^/map\\?genre=${genre}$`));
  });

  it("keeps a shared camera instead of framing the genre on opening", () => {
    setSearch("at=2,46,5&genre=" + makeGenreUuid("relative"));
    render(<RegionMapView />, { wrapper: ViewStateProvider });

    expect(lastProps.focus).toBeNull();
  });

  it("says so when the open genre has no region on the map", () => {
    setSearch("genre=" + makeGenreUuid("regional"));
    render(<RegionMapView />, { wrapper: ViewStateProvider });

    expect(screen.getByRole("status")).toHaveTextContent("This genre has no region on the map.");
  });

  it("shows only the root crumb for World music", () => {
    genreDetail = { status: "success", wikidataId: "Q205049" };
    setSearch("genre=" + makeGenreUuid("regional"));
    render(<RegionMapView />, { wrapper: ViewStateProvider });

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    const breadcrumb = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(breadcrumb).getAllByRole("button")).toHaveLength(1);
    expect(within(breadcrumb).getByRole("button", { name: "World" })).toContainElement(within(breadcrumb).getByTestId("region-globe-icon"));
  });

  it("clears World music from its root crumb", async () => {
    genreDetail = { status: "success", wikidataId: "Q205049" };
    setSearch("genre=" + makeGenreUuid("regional"));
    render(<RegionMapView />, { wrapper: ViewStateProvider });

    fireEvent.click(screen.getByRole("button", { name: "World" }));
    await flushNavigation();

    expect(url(pushState.mock.lastCall!).searchParams.has("genre")).toBe(false);
  });

  it("keeps the region breadcrumb when World music is open beside a region", () => {
    genreDetail = { status: "success", wikidataId: "Q205049" };
    setSearch("region=Q142&genre=" + makeGenreUuid("regional"));
    render(<RegionMapView />, { wrapper: ViewStateProvider });

    const breadcrumb = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(breadcrumb).getByText("France")).toBeInTheDocument();
  });

  it("waits for the genre before saying it has no region", () => {
    genreDetail = { status: "loading" };
    setSearch("genre=" + makeGenreUuid("regional"));
    render(<RegionMapView />, { wrapper: ViewStateProvider });

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Breadcrumb" })).not.toBeInTheDocument();
  });

  it("still says so when the genre cannot be read", () => {
    genreDetail = { status: "error" };
    setSearch("genre=" + makeGenreUuid("regional"));
    render(<RegionMapView />, { wrapper: ViewStateProvider });

    expect(screen.getByRole("status")).toHaveTextContent("This genre has no region on the map.");
  });

  it("leaves the breadcrumb alone when a region is open beside a genre without region", () => {
    setSearch("region=Q142&genre=" + makeGenreUuid("regional"));
    render(<RegionMapView />, { wrapper: ViewStateProvider });

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("stays silent when the open genre is listed under a region", () => {
    setSearch("genre=" + makeGenreUuid("relative"));
    render(<RegionMapView />, { wrapper: ViewStateProvider });

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("zooms to the selected region from its panel without touching the URL selection", async () => {
    setSearch("region=Q142");
    render(<RegionMapView />, { wrapper: ViewStateProvider });
    const before = lastProps.focus;

    fireEvent.click(screen.getByRole("button", { name: "Zoom to" }));

    expect(lastProps.focus).toEqual({ ids: ["Q142"], seq: (before?.seq ?? 0) + 1 });
    await flushNavigation();
    expect(pushState).not.toHaveBeenCalled();
  });

  it("opens on the URL camera, else on the selected region", () => {
    setSearch("at=2,46,5&region=Q142");
    const { unmount } = render(<RegionMapView />, { wrapper: ViewStateProvider });
    expect(lastProps.initialCamera).toEqual({ lng: 2, lat: 46, zoom: 5 });
    expect(lastProps.focus).toBeNull();
    unmount();

    setSearch("region=Q142");
    render(<RegionMapView />, { wrapper: ViewStateProvider });
    expect(lastProps.initialCamera).toBeNull();
    expect(lastProps.focus).toEqual({ ids: ["Q142"], seq: 0 });
  });

  it("remembers the settled camera with the selection it was taken with, and forgets it without a camera", () => {
    setSearch("genre=g1&at=2,46,5");
    const { unmount } = render(
      <>
        <RegionMapView />
        <SnapshotProbe />
      </>,
      { wrapper: ViewStateProvider },
    );
    expect(screen.getByRole("status", { name: "Map snapshot" })).toHaveTextContent(
      JSON.stringify({ at: "2,46,5", genre: "g1", artist: null, song: null }),
    );
    unmount();

    setSearch("genre=g1");
    render(
      <>
        <RegionMapView />
        <SnapshotProbe />
      </>,
      { wrapper: ViewStateProvider },
    );
    expect(screen.getByRole("status", { name: "Map snapshot" })).toHaveTextContent(/^null$/);
  });

  it("writes the camera with replace, adding no history entry", async () => {
    render(<RegionMapView />, { wrapper: ViewStateProvider });

    act(() => lastProps.onCameraChange({ lng: 2, lat: 46, zoom: 5 }));

    await flushNavigation();
    expect(pushState).not.toHaveBeenCalled();
    expect(url(replaceState.mock.calls.at(-1)!).searchParams.get("at")).toBe("2,46,5");
  });

  it("traces the selection's ancestry in the breadcrumb and flies along it", async () => {
    setSearch("region=Q12130");
    render(<RegionMapView />, { wrapper: ViewStateProvider });
    const breadcrumb = within(screen.getByRole("navigation", { name: "Breadcrumb" }));
    expect(breadcrumb.getByRole("button", { name: "Brittany" }).getAttribute("aria-current")).toBe("page");

    fireEvent.click(breadcrumb.getByRole("button", { name: "France" }));
    await flushNavigation();
    expect(url(pushState.mock.calls[0]).searchParams.get("region")).toBe("Q142");
    expect(lastProps.focus).toMatchObject({ ids: ["Q142"] });

    fireEvent.click(breadcrumb.getByRole("button", { name: "World" }));
    await flushNavigation();
    expect(url(pushState.mock.calls[1]).searchParams.get("region")).toBeNull();
    expect(lastProps.focus).toMatchObject({ ids: [] });
  });

  it("drops an unknown region with replace", async () => {
    setSearch("region=nope");
    render(<RegionMapView />, { wrapper: ViewStateProvider });

    await flushNavigation();
    expect(url(replaceState.mock.calls.at(-1)!).searchParams.get("region")).toBeNull();
  });

  it("fills the selected zone", () => {
    setSearch("region=Q236626");
    render(<RegionMapView />, { wrapper: ViewStateProvider });

    expect(lastProps.zoneId).toBe("Q236626");
  });

  it("keeps one map mounted as the selection changes", async () => {
    render(<RegionMapView />, { wrapper: ViewStateProvider });

    fireEvent.click(screen.getByText("click Q142"));
    await flushNavigation();
    setSearch("region=Q142");
    fireEvent.click(screen.getByText("click Q183"));

    expect(chartMounts).toBe(1);
    expect(lastProps.projection.tileset).toBe(index.tileset);
  });

  describe("artist and song panels", () => {
    it("opens an artist from the URL and keeps the camera when it closes", async () => {
      setSearch("artist=artist-1&at=2,46,5");
      render(<RegionMapView />, { wrapper: ViewStateProvider });
      expect(screen.getByRole("region", { name: "Entity detail" })).toHaveTextContent("artist-1");
      fireEvent.click(screen.getByRole("button", { name: "Close artist" }));
      await flushNavigation();
      const params = url(pushState.mock.calls.at(-1)!).searchParams;
      expect(params.get("artist")).toBeNull();
      expect(params.get("at")).toBe("2,46,5");
    });

    it("titles the tab after the displayed panel, not a hidden artist", () => {
      setSearch(`genre=${makeGenreUuid("regional")}&artist=artist-1`);
      render(<RegionMapView />, { wrapper: ViewStateProvider });
      expect(titledEntities).toHaveBeenLastCalledWith(null, null);
      cleanup();
      setSearch("artist=artist-1");
      render(<RegionMapView />, { wrapper: ViewStateProvider });
      expect(titledEntities).toHaveBeenLastCalledWith("artist-1", null);
    });

    it("lets a genre outrank a song and a song outrank a region", () => {
      setSearch(`genre=${makeGenreUuid("regional")}&song=song-1&region=Q12130`);
      render(<RegionMapView />, { wrapper: ViewStateProvider });
      expect(screen.getByRole("region", { name: "Genre detail" })).toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "Entity detail" })).not.toBeInTheDocument();
      cleanup();
      setSearch("song=song-1&region=Q12130");
      render(<RegionMapView />, { wrapper: ViewStateProvider });
      expect(screen.getByRole("region", { name: "Entity detail" })).toHaveTextContent("song-1");
      expect(screen.queryByRole("region", { name: /Panel/ })).not.toBeInTheDocument();
    });

    it("opens a picked song and replaces the genre and artist", async () => {
      setSearch(`genre=${makeGenreUuid("regional")}&artist=artist-1`);
      render(<RegionMapView />, { wrapper: ViewStateProvider });
      fireEvent.click(screen.getByRole("button", { name: "Pick song" }));
      await flushNavigation();
      const params = url(pushState.mock.calls.at(-1)!).searchParams;
      expect(params.get("song")).toBe("song-1");
      expect(params.get("genre")).toBeNull();
      expect(params.get("artist")).toBeNull();
    });

    it("opens a song's genre in the genre panel and drops the song", async () => {
      setSearch("song=song-1");
      render(<RegionMapView />, { wrapper: ViewStateProvider });
      fireEvent.click(screen.getByRole("button", { name: "Open song genre" }));
      await flushNavigation();
      const params = url(pushState.mock.calls.at(-1)!).searchParams;
      expect(params.get("genre")).toBe(makeGenreUuid("relative"));
      expect(params.get("song")).toBeNull();
    });

    it("clears an artist when a region is picked", async () => {
      setSearch("artist=artist-1");
      render(<RegionMapView />, { wrapper: ViewStateProvider });
      fireEvent.click(screen.getByRole("button", { name: "click Q12130" }));
      await flushNavigation();
      const params = url(pushState.mock.calls.at(-1)!).searchParams;
      expect(params.get("region")).toBe("Q12130");
      expect(params.get("artist")).toBeNull();
    });
  });
});
