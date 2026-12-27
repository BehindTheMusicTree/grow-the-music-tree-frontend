import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, fireEvent, renderHook, within } from "@testing-library/react";
import { render, TrackNounWrapper } from "../test-utils";

const { useFetchGenreDetailMock, useFetchGenreOverviewMock, bodyMock, useGenrePlayCountsMock, useGenreSelectionTreeMock } = vi.hoisted(() => ({ useGenreSelectionTreeMock: vi.fn(), useFetchGenreDetailMock: vi.fn(), useFetchGenreOverviewMock: vi.fn(), bodyMock: vi.fn(), useGenrePlayCountsMock: vi.fn() }));

vi.mock("@behindthemusictree/grow-core/genre-tree", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useFetchGenreDetail: () => useFetchGenreDetailMock(),
  useFetchGenreOverview: () => useFetchGenreOverviewMock(),
  useGenrePlayCountsState: (...args: unknown[]) => useGenrePlayCountsMock(...args),
  useGenreSelectionTree: () => useGenreSelectionTreeMock(),
}));
vi.mock("./GenreInfoPanelBody", () => ({
  GenreInfoPanelBody: (props: { band: { onZoomIn?: () => void }; family: React.ReactNode }) => {
    bodyMock(props);
    const { band, family } = props;
    return (
    <div>
      {family}
      {band.onZoomIn && <button onClick={band.onZoomIn}>Focus</button>}
    </div>
  );
  },
}));
vi.mock("./tree/useGenreSelectionPlayback", () => ({
  useGenreSelectionPlayback: () => ({ playing: null, play: vi.fn() }),
}));

import { GenreDetailPanel, useGenreDetailContent } from "./GenreDetailPanel";
import { getGenreTreeColorByTmtId, getTextColorOnFill, TEXT_COLOR, tintSurface } from "@behindthemusictree/genre-tree-view";
import { makeGenreUuid } from "@behindthemusictree/grow-core/genre-tree/testing";

const root = { uuid: makeGenreUuid("root"), name: "World music", wikidataId: "Q1", tmtId: "tmtg_zs7ty43dt0" };
const west = { uuid: makeGenreUuid("west"), name: "Music of Western Europe", isOverview: false };
const europe = { uuid: makeGenreUuid("europe"), name: "Music of Europe" };
const franceUuid = makeGenreUuid("france");
const detail = {
  uuid: franceUuid,
  name: "Music of France",
  wikidataId: "Q672134",
  isOverview: false,
  classificationParents: [west],
  ascendants: [
    { ascendant: west, degree: 1 },
    { ascendant: root, degree: 3 },
    { ascendant: europe, degree: 2 },
  ],
  ancestorEdges: [
    { parentUuid: west.uuid, childUuid: franceUuid },
    { parentUuid: europe.uuid, childUuid: west.uuid },
    { parentUuid: root.uuid, childUuid: europe.uuid },
  ],
  classificationRoot: root,
  children: [{ uuid: makeGenreUuid("brittany"), name: "Music of Brittany", isOverview: false }],
  catalogue: { genreOnlyTracksCount: 0, genreAndSubgenresTracksCount: { all: 4 } },
  tracksCount: 4,
};

const renderPanel = (props: Partial<React.ComponentProps<typeof GenreDetailPanel>> = {}) =>
  render(
    <GenreDetailPanel
      genreUuid={detail.uuid}
      scope="reference"
      getBackendBaseUrl={() => "https://b"}
      onClose={vi.fn()}
      onSelectGenre={vi.fn()}
      {...props}
    />,
  );

describe("GenreDetailPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    useFetchGenreDetailMock.mockReturnValue({ status: "success", genre: detail });
    useFetchGenreOverviewMock.mockReturnValue({ data: undefined });
    useGenrePlayCountsMock.mockReturnValue({ counts: null, failed: false, retry: vi.fn() });
    useGenreSelectionTreeMock.mockReturnValue({ data: { nodes: [{ uuid: root.uuid, tmtId: root.tmtId }] } });
  });

  it("gives the play actions the playable counts, not the catalogue", () => {
    const playable = { genreOnlyTracksCount: 0, genreAndSubgenresTracksCount: { all: 1 } };
    useGenrePlayCountsMock.mockReturnValue({ counts: playable, failed: false, retry: vi.fn() });
    renderPanel();

    expect(useGenrePlayCountsMock).toHaveBeenCalledWith(
      expect.objectContaining({ scope: "reference" }), franceUuid, detail.catalogue, null,
    );
    expect(bodyMock).toHaveBeenLastCalledWith(expect.objectContaining({ playDetail: playable }));
  });

  it("offers a retry, not zero counts, when the play counts failed", () => {
    const retry = vi.fn();
    useGenrePlayCountsMock.mockReturnValue({ counts: null, failed: true, retry });
    renderPanel();

    expect(bodyMock).toHaveBeenLastCalledWith(expect.objectContaining({ playDetail: null, playUnavailable: { onRetry: retry } }));
  });

  it("gives no play counts while they load, rather than the catalogue", () => {
    renderPanel();

    expect(bodyMock).toHaveBeenLastCalledWith(expect.objectContaining({ playDetail: null }));
  });

  afterEach(() => vi.unstubAllGlobals());

  it("passes the overview image to the panel cover without duplicating it in the body", () => {
    useFetchGenreOverviewMock.mockReturnValue({ data: { name: detail.name, image: { url: "/genre.jpg" } } });
    renderPanel({ titleInSearch: true });
    expect(screen.getByRole("img", { name: detail.name }).closest("[data-panel-cover]")).toBeInTheDocument();
    expect(screen.getAllByRole("img", { name: detail.name })).toHaveLength(1);
    expect(bodyMock.mock.calls.at(-1)?.[0].extras.imageInCover).toBe(true);
  });

  it("shows a skeleton while the genre loads", () => {
    useFetchGenreDetailMock.mockReturnValue({ status: "loading" });
    const onClose = vi.fn();
    renderPanel({ onClose });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledOnce();

    expect(screen.getByTestId("genre-detail-panel-skeleton")).toBeInTheDocument();
  });

  it("shows a not-found state, closable, when the genre does not exist", () => {
    useFetchGenreDetailMock.mockReturnValue({ status: "not-found" });
    const onClose = vi.fn();
    renderPanel({ onClose });

    expect(screen.getByText("Genre not found")).toBeInTheDocument();
    expect(screen.getByText("This genre does not exist.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows an error instead of an empty panel when the genre fails to load", () => {
    useFetchGenreDetailMock.mockReturnValue({ status: "error" });
    renderPanel();

    expect(screen.getByRole("alert")).toHaveTextContent("could not be loaded");
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
  });

  it("offers a Retry that reloads the genre, leaving Close interactive", () => {
    const retry = vi.fn();
    useFetchGenreDetailMock.mockReturnValue({ status: "error", retry });
    renderPanel();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(retry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Close" })).toBeEnabled();
  });

  it("hangs the host's edge tab off the panel", () => {
    const onClick = vi.fn();
    renderPanel({ edgeTab: { edge: { label: "Hide panel", onClick }, center: null } });

    fireEvent.click(screen.getByRole("button", { name: "Hide panel" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("keeps entity metadata for artist-filtered playback outside the tree", () => {
    renderPanel({ extras: { artist: { uuid: "artist", name: "Artist" } } });
    expect(bodyMock).toHaveBeenLastCalledWith(expect.objectContaining({
      genreUuid: detail.uuid,
      extras: expect.objectContaining({ artist: { uuid: "artist", name: "Artist" } }),
    }));
  });

  it("renders the genre's name", () => {
    renderPanel();

    expect(screen.getAllByText("Music of France").length).toBeGreaterThan(0);
  });

  it("renders a shared ancestor once, with both branches, and selects it by genre UUID", () => {
    const left = { uuid: makeGenreUuid("left"), name: "Left branch" };
    const right = { uuid: makeGenreUuid("right"), name: "Right branch" };
    const ancestorEdges = [
      { parentUuid: root.uuid, childUuid: left.uuid },
      { parentUuid: root.uuid, childUuid: right.uuid },
      { parentUuid: left.uuid, childUuid: detail.uuid },
      { parentUuid: right.uuid, childUuid: detail.uuid },
    ];
    useFetchGenreDetailMock.mockReturnValue({ status: "success", genre: {
      ...detail,
      classificationParents: [left],
      ascendants: [{ ascendant: left, degree: 1 }, { ascendant: right, degree: 1 }, { ascendant: root, degree: 2 }],
      ancestorEdges,
    } });
    const onSelectGenre = vi.fn();
    renderPanel({ onSelectGenre });

    const graph = within(screen.getByRole("list", { name: "Genre ancestry" }));
    const shared = graph.getByRole("button", { name: root.name });
    expect(graph.getAllByRole("listitem")).toHaveLength(4);
    expect(graph.getByRole("button", { name: left.name })).toHaveAccessibleDescription(`Parents: ${root.name}`);
    expect(graph.getByRole("button", { name: right.name })).toHaveAccessibleDescription(`Parents: ${root.name}`);
    const current = graph.getByText(detail.name).parentElement;
    expect(current).toHaveAttribute("aria-current", "true");
    expect(current).toHaveAccessibleDescription(`Parents: ${left.name}, ${right.name}`);
    fireEvent.click(shared);
    expect(onSelectGenre).toHaveBeenCalledExactlyOnceWith(root.uuid);
  });

  it("omits ancestry for a reference root even in the expanded panel", () => {
    useFetchGenreDetailMock.mockReturnValue({ status: "success", genre: {
      ...detail, ...root, classificationRoot: root, classificationParents: [], ascendants: [], ancestorEdges: [],
    } });
    renderPanel({ genreUuid: root.uuid, expanded: true });
    expect(screen.queryByText("Ancestors")).not.toBeInTheDocument();
    expect(screen.getByText("Family")).toBeInTheDocument();
  });

  it("selects a family genre when its chip is clicked", () => {
    const onSelectGenre = vi.fn();
    renderPanel({ onSelectGenre });

    fireEvent.click(screen.getByRole("button", { name: /Music of Brittany/ }));

    expect(onSelectGenre).toHaveBeenCalledWith(makeGenreUuid("brittany"));
  });


  it("draws a globe on overview family chips and a dot on the others, with overview children last", () => {
    const overview = { uuid: makeGenreUuid("europe-overview"), name: "Europe overview", isOverview: true };
    const brittany = { uuid: makeGenreUuid("brittany"), name: "Music of Brittany", isOverview: false };
    useFetchGenreDetailMock.mockReturnValue({ status: "success", genre: { ...detail, children: [overview, brittany] } });
    renderPanel();

    const [brittanyChip, overviewChip] = Array.from(document.querySelectorAll<HTMLElement>(".gtv-info-panel-mini-tree-children .gtv-info-panel-child"));
    expect(brittanyChip).toHaveTextContent("Music of Brittany");
    expect(overviewChip).toHaveTextContent("Europe overview");
    expect(within(overviewChip).getAllByTestId("region-globe-path").length).toBeGreaterThan(0);
    expect(overviewChip.querySelector(".gtv-info-panel-mini-dot")).toBeNull();
    expect(within(brittanyChip).queryByTestId("region-globe-path")).toBeNull();
    expect(brittanyChip.querySelector(".gtv-info-panel-mini-dot")).not.toBeNull();
  });

  it("draws the globe on the current genre when it is an overview", () => {
    useFetchGenreDetailMock.mockReturnValue({ status: "success", genre: { ...detail, isOverview: true } });
    renderPanel();

    const current = document.querySelector<HTMLElement>(".gtv-info-panel-mini-tree-current");
    expect(within(current!).getAllByTestId("region-globe-path").length).toBeGreaterThan(0);
  });

  it("tells the info panel body when the current genre is an overview", () => {
    useFetchGenreDetailMock.mockReturnValue({ status: "success", genre: { ...detail, isOverview: true } });
    renderPanel();

    expect(bodyMock).toHaveBeenLastCalledWith(expect.objectContaining({ isOverview: true }));
  });

  it("opens a genre and navigates by genre UUID", () => {
    useFetchGenreDetailMock.mockReturnValue({ status: "success", genre: detail });
    const onSelectGenre = vi.fn();
    renderPanel({ onSelectGenre });
    expect(screen.getByRole("complementary", { name: detail.name })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Music of Brittany/ }));
    expect(onSelectGenre).toHaveBeenCalledWith(makeGenreUuid("brittany"));
  });

  it("replaces previous genre content with a closable loading state on navigation", () => {
    const props = { genreUuid: detail.uuid, scope: "reference" as const, getBackendBaseUrl: () => "https://b", onClose: vi.fn(), onSelectGenre: vi.fn() };
    const view = render(<GenreDetailPanel {...props} />);
    useFetchGenreDetailMock.mockReturnValue({ status: "loading" });
    view.rerender(<GenreDetailPanel {...props} genreUuid={makeGenreUuid("brittany")} />);
    expect(screen.queryByText(detail.name)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
    expect(screen.getByTestId("genre-detail-panel-skeleton")).toBeInTheDocument();
  });

  it("offers Focus only when onZoomIn is given", () => {
    const onZoomIn = vi.fn();
    const { unmount } = renderPanel({ onZoomIn });
    fireEvent.click(screen.getByRole("button", { name: "Focus" }));
    expect(onZoomIn).toHaveBeenCalledTimes(1);
    unmount();

    renderPanel();
    expect(screen.queryByRole("button", { name: "Focus" })).not.toBeInTheDocument();
  });

  describe("colors", () => {
    const options = { genreUuid: detail.uuid, scope: "reference" as const, getBackendBaseUrl: () => "https://b", onSelectGenre: vi.fn() };
    const style = (fill: string, textColor: string) => ({ fill, textColor });
    const content = (treeStyles?: Parameters<typeof useGenreDetailContent>[0]["treeStyles"]) =>
      renderHook(() => useGenreDetailContent({ ...options, treeStyles }), { wrapper: TrackNounWrapper }).result.current;
    const familyProps = () => bodyMock.mock.calls.at(-1)![0].family.props.children[1].props;

    it("paints the header and family with the exact styles the tree draws", () => {
      const west = detail.classificationParents[0].uuid;
      const panel = content(new Map([[detail.uuid, style("#123456", "#abcdef")], [west, style("#111111", "#eeeeee")]]));
      expect(panel.headerAccent).toEqual({ background: "#123456", color: "#abcdef" });
      render(<>{panel.content}</>);
      expect(familyProps().parentNodes[0]).toMatchObject(style("#111111", "#eeeeee"));
    });

    it("falls back to the root color for a relative the tree does not draw", () => {
      const panel = content(new Map([[detail.uuid, style("#123456", "#abcdef")]]));
      render(<>{panel.content}</>);
      expect(familyProps().childNodes[0]).toMatchObject({ fill: tintSurface(getGenreTreeColorByTmtId(root.tmtId)), textColor: TEXT_COLOR });
      expect(familyProps().childNodes[0]).toMatchObject({ fill: tintSurface("#DC2626"), textColor: TEXT_COLOR });
    });

    it("renders the host's placements above the family", () => {
      const panel = renderHook(() => useGenreDetailContent({ ...options, placements: <p>Two placements</p> }), { wrapper: TrackNounWrapper }).result.current;
      render(<>{panel.content}</>);
      expect(screen.getByText("Two placements")).toBeInTheDocument();
    });

    it("paints a genre root with the fallback gray when it has no tmtId", () => {
      useFetchGenreDetailMock.mockReturnValue({ status: "success", genre: detail });
      useGenreSelectionTreeMock.mockReturnValue({ data: { nodes: [{ uuid: root.uuid, tmtId: null }] } });
      const panel = content();
      expect(panel.headerAccent?.background).toBe("#6B7280");
    });

    it("paints a white root with dark text when no tree is mounted", () => {
      useFetchGenreDetailMock.mockReturnValue({ status: "success", genre: detail });
      useGenreSelectionTreeMock.mockReturnValue({ data: { nodes: [{ uuid: root.uuid, tmtId: "tmtg_s0s0qe2xn6" }] } });
      const panel = content();
      expect(panel.headerAccent?.background).toBe("#FFFFFF");
      expect(panel.headerAccent?.color).toBe(getTextColorOnFill("#FFFFFF"));
    });
  });
});
