import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { projectRegionMap } from "@behindthemusictree/region-map/projection";
import fixture from "@schemas/api/region-map.world.fixture.json";
import { RegionMapIndexSchema, type Region } from "@schemas/api/region-map";
import RegionDetailPanel from "./RegionDetailPanel";

const france = projectRegionMap(RegionMapIndexSchema.parse(fixture), 2026).regions.get("Q142")!;
type Lexicon = { entries: { itemId: string; uuid: string; name: string }[]; isPending: boolean; isError: boolean };
const loaded = (...entries: Lexicon["entries"]): Lexicon => ({ entries, isPending: false, isError: false });
let lexicon: Lexicon = { entries: [], isPending: true, isError: false };
const lexiconEnabled = vi.fn();

vi.mock("@behindthemusictree/grow-core/genre-tree", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRegionGenreLexicon: (_getBaseUrl: unknown, enabled: boolean) => {
    lexiconEnabled(enabled);
    return enabled ? lexicon : { entries: [], isPending: false, isError: false };
  },
}));

vi.mock("@behindthemusictree/grow-ui/genre-tree", () => ({
  GenreDetailPanel: ({
    genreUuid,
    onZoomIn,
    collapsed,
    edgeTab,
    expanded,
    onExpandedChange,
  }: {
    expanded?: boolean;
    onExpandedChange?: (expanded: boolean) => void;
    genreUuid: string;
    onZoomIn?: () => void;
    collapsed?: boolean;
    edgeTab?: { center?: { label: string; onClick: () => void } | null };
  }) => (
    <section aria-label={`Genre ${genreUuid}`} data-collapsed={collapsed ? "true" : undefined} data-expanded={String(expanded)}>
      <button type="button" onClick={() => onExpandedChange?.(true)}>
        Extend genre
      </button>
      {edgeTab?.center && (
        <button type="button" onClick={edgeTab.center.onClick}>
          {edgeTab.center.label}
        </button>
      )}
      {onZoomIn && (
        <button type="button" onClick={onZoomIn}>
          Zoom in
        </button>
      )}
    </section>
  ),
}));

const props = {
  genreUuid: null,
  onSelectGenre: vi.fn(),
  onZoomTo: vi.fn(),
  onClose: vi.fn(),
  collapsed: false,
  onCollapsedChange: vi.fn(),
  expanded: false,
  onExpandedChange: vi.fn(),
};
const withOverview = (id: string | null, inherited: string | null = null): Region => ({
  ...france,
  overviewItemId: id,
  inheritedOverviewItemId: inherited,
  drillable: true,
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  lexicon = { entries: [], isPending: true, isError: false };
  vi.clearAllMocks();
});

describe("RegionDetailPanel", () => {
  it("shows the overview genre of the region without a focus button", () => {
    lexicon = loaded({ itemId: "Q672134", uuid: "11111111-1111-4111-8111-111111111111", name: "French music" });
    const region = withOverview("Q672134");
    render(<RegionDetailPanel {...props} region={region} />);

    expect(screen.getByRole("region", { name: /Genre 11111111/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Zoom|Focus/ })).toBeNull();
  });

  it("offers no extend control below md, without an overview genre", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: true, media: query, addEventListener() {}, removeEventListener() {} }));
    render(<RegionDetailPanel {...props} region={withOverview(null)} />);

    expect(screen.getByRole("button", { name: "Resize panel" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Extend panel" })).toBeNull();
  });

  it("forwards the expanded state to the overview genre panel", () => {
    lexicon = loaded({ itemId: "Q672134", uuid: "11111111-1111-4111-8111-111111111111", name: "French music" });
    render(<RegionDetailPanel {...props} expanded region={withOverview("Q672134")} />);

    expect(screen.getByRole("region", { name: /Genre 11111111/ })).toHaveAttribute("data-expanded", "true");
    fireEvent.click(screen.getByRole("button", { name: "Extend genre" }));
    expect(props.onExpandedChange).toHaveBeenCalledWith(true);
  });

  it("shows a placeholder while the lexicon loads, requesting it on a cold load", () => {
    render(<RegionDetailPanel {...props} region={withOverview("LOCAL:region-q10690")} />);

    expect(lexiconEnabled).toHaveBeenCalledWith(true);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("region", { name: /Genre/ })).toBeNull();
  });

  it.each([
    ["direct", withOverview("LOCAL:region-q10690")],
    ["inherited", withOverview(null, "LOCAL:region-q10690")],
  ])("opens a LOCAL %s overview by its uuid", (_label, region) => {
    lexicon = loaded({ itemId: "LOCAL:region-q10690", uuid: "44444444-4444-4444-8444-444444444444", name: "Music of Aquitaine" });
    render(<RegionDetailPanel {...props} region={region} />);

    expect(screen.getByRole("region", { name: "Genre 44444444-4444-4444-8444-444444444444" })).toBeTruthy();
  });

  it("reports a lexicon that fails to load", () => {
    lexicon = { entries: [], isPending: false, isError: true };
    render(<RegionDetailPanel {...props} region={withOverview("Q672134")} />);

    expect(screen.getByRole("alert").textContent).toBe(`The music genre covering ${france.name} could not be loaded.`);
  });

  it("offers a Retry for a regional genre whose lexicon failed, instead of calling it unavailable", () => {
    const retry = vi.fn();
    lexicon = { entries: [], isPending: false, isError: true, retry } as Lexicon;
    const region: Region = { ...withOverview(null), genres: [{ itemId: "Q3121396", relation: "regional" }] };
    render(<RegionDetailPanel {...props} region={region} />);

    expect(screen.getByText("Genre Q3121396 could not be loaded.")).toBeInTheDocument();
    expect(screen.queryByText("Genre Q3121396 is unavailable.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("reports an overview genre the API does not know", () => {
    lexicon = loaded();
    render(<RegionDetailPanel {...props} region={withOverview("Q672134")} />);

    expect(screen.getByRole("alert").textContent).toBe(`The music genre covering ${france.name} could not be loaded.`);
  });

  it("prefers the region's own overview over an inherited one", () => {
    lexicon = loaded(
      { itemId: "Q672134", uuid: "11111111-1111-4111-8111-111111111111", name: "Own" },
      { itemId: "Q1", uuid: "55555555-5555-4555-8555-555555555555", name: "Inherited" },
    );
    render(<RegionDetailPanel {...props} region={withOverview("Q672134", "Q1")} />);

    expect(screen.getByRole("region", { name: "Genre 11111111-1111-4111-8111-111111111111" })).toBeTruthy();
  });

  it("shows the inherited overview genre when the region has none of its own", () => {
    lexicon = loaded({ itemId: "Q672134", uuid: "22222222-2222-4222-8222-222222222222", name: "French music" });
    const region = withOverview(null, "Q672134");
    render(<RegionDetailPanel {...props} region={region} />);

    expect(screen.getByRole("region", { name: /Genre 22222222/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Zoom|Focus/ })).toBeNull();
  });

  it("does not name an inherited overview after the region when it fails to load", () => {
    lexicon = loaded();
    render(<RegionDetailPanel {...props} region={withOverview(null, "Q672134")} />);

    expect(screen.getByRole("alert").textContent).toBe(`The music genre covering ${france.name} could not be loaded.`);
  });

  it("falls back to the region facts when it has no overview", () => {
    render(<RegionDetailPanel {...props} region={withOverview(null)} />);

    expect(screen.getByText(france.name)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: `Zoom to ${france.name}` }));
    expect(props.onZoomTo).toHaveBeenCalled();
  });

  it("opens retained genres for a missing boundary with no overview", () => {
    const uuid = "33333333-3333-4333-8333-333333333333";
    lexicon = loaded({ itemId: "Q3121396", uuid, name: "Basque music" });
    const region: Region = {
      ...withOverview(null),
      boundaryStatus: "missing",
      bbox: null,
      mainBbox: null,
      centroid: null,
      genres: [{ itemId: "Q3121396", relation: "regional" }],
    };
    render(<RegionDetailPanel {...props} region={region} />);
    fireEvent.click(screen.getByRole("button", { name: "Basque music" }));
    expect(props.onSelectGenre).toHaveBeenCalledWith(uuid);
    expect(screen.queryByRole("button", { name: /Zoom/ })).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(`Boundary unavailable for ${region.name}`);
  });

  it("opens a LOCAL regional genre choice by its uuid and reports an unknown one", () => {
    const uuid = "66666666-6666-4666-8666-666666666666";
    lexicon = loaded({ itemId: "LOCAL:region-q10690", uuid, name: "Music of Aquitaine" });
    const genres = [
      { itemId: "LOCAL:region-q10690", relation: "regional" },
      { itemId: "Q404", relation: "global" },
    ];
    render(<RegionDetailPanel {...props} region={{ ...withOverview(null), genres }} />);

    fireEvent.click(screen.getByRole("button", { name: "Music of Aquitaine" }));
    expect(props.onSelectGenre).toHaveBeenCalledWith(uuid);
    expect(screen.getByText("Genre Q404 is unavailable.")).toBeTruthy();
  });

  it("lists only the global and regional genres of a region without an overview", () => {
    const genres = ["global", "regional", "tradition", "future"].map((relation) => ({ itemId: `Q-${relation}`, relation }));
    render(<RegionDetailPanel {...props} region={{ ...withOverview(null), genres }} />);

    expect(screen.getByRole("list", { name: "Region genres" }).children).toHaveLength(2);
  });

  it("closes on Escape", () => {
    render(<RegionDetailPanel {...props} region={withOverview(null)} />);

    fireEvent.keyDown(document, { key: "Escape" });

    expect(props.onClose).toHaveBeenCalled();
  });

  it("hides and shows through its edge tab", () => {
    const { rerender } = render(<RegionDetailPanel {...props} region={withOverview(null)} />);

    fireEvent.click(screen.getByRole("button", { name: "Hide panel" }));
    expect(props.onCollapsedChange).toHaveBeenCalledWith(true);

    rerender(<RegionDetailPanel {...props} collapsed region={withOverview(null)} />);
    fireEvent.click(screen.getByRole("button", { name: "Show panel", hidden: true }));
    expect(props.onCollapsedChange).toHaveBeenCalledWith(false);
  });

  it("forwards its collapse state and edge tab to the genre panel", () => {
    lexicon = loaded({ itemId: "Q672134", uuid: "11111111-1111-4111-8111-111111111111", name: "French music" });
    render(<RegionDetailPanel {...props} collapsed region={withOverview("Q672134")} />);

    expect(screen.getByRole("region", { name: /Genre 11111111/ }).getAttribute("data-collapsed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Show panel" }));
    expect(props.onCollapsedChange).toHaveBeenCalledWith(false);
  });
});
