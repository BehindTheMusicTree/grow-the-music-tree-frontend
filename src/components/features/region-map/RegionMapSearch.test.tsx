import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SHEET_VIEWPORT_QUERY } from "@behindthemusictree/ui";
import type { GenreSearchResult, RegionGenreLexiconEntry } from "@behindthemusictree/grow-core/genre-tree";
import { projectRegionMap } from "@behindthemusictree/region-map/projection";
import fixture from "@schemas/api/region-map.world.fixture.json";
import { RegionMapIndexSchema, type Region } from "@schemas/api/region-map";
import { AccountHost } from "@components/features/menu/AccountHost";
import RegionMapSearch from "./RegionMapSearch";

vi.mock("@components/features/menu/UserMenu", () => ({ UserMenu: () => <button type="button">Account</button> }));

const projected = (input: unknown) => projectRegionMap(RegionMapIndexSchema.parse(input), 2026).regions;
const regions = projected(fixture);
const lexiconEnabled = vi.fn();
const selectedGenre = { uuid: "8f14e45f-ceea-467f-a1d3-2e6f7c1b9a10", name: "Breton punk" };
const brittany = regions.get("Q12130")!;
const lexiconEntry = (itemId: string, uuid: string, name: string) =>
  ({ itemId, uuid, name, treeName: "regional", isUmbrella: false, viewsCount: 3 }) as unknown as RegionGenreLexiconEntry;
const bretonMusic = lexiconEntry("Q2", "00000000-0000-4000-8000-0000000000a2", "Breton music");
let lexicon = { extra: [] as RegionGenreLexiconEntry[], isPending: false, isError: false };
const remoteGenre = {
  uuid: "f2234c80-5949-4ee5-90f5-cd689bd0c693", name: "Breton rock", treeName: "regional",
  wikidataId: "Q47005557", isUmbrella: false,
} as GenreSearchResult;

vi.mock("@behindthemusictree/grow-core/genre-tree", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@behindthemusictree/grow-core/genre-tree")>()),
  useArtist: (uuid: string | null) =>
    uuid === "artist-1" ? { status: "success", artist: { name: "Kassav" } } : { status: "idle" },
  useSong: (uuid: string | null) =>
    uuid === "song-1" ? { status: "success", song: { title: "Zouk la se sel medikaman" } } : { status: "idle" },
  useFetchGenreDetail: (uuid: string | null) => (uuid === selectedGenre.uuid ? { status: "success", genre: selectedGenre } : { status: uuid === null ? "idle" : "not-found" }),
  useRegionGenreLexicon: (_getBaseUrl: unknown, enabled: boolean) => {
    lexiconEnabled(enabled);
    if (!enabled) return { entries: [], isPending: false, isError: false };
    return { entries: [bretonMusic, ...lexicon.extra], isPending: lexicon.isPending, isError: lexicon.isError };
  },
}));

vi.mock("@behindthemusictree/grow-ui/genre-tree", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@behindthemusictree/grow-ui/genre-tree")>()),
  useGenreRemoteSearchGroup: (
    _base: unknown, query: string, onSelect: (genre: GenreSearchResult) => void,
    options: { enabled: boolean; filter: (genre: GenreSearchResult) => boolean },
  ) => ({ key: "other-genres", label: "Other genres", items:
    options.enabled && query.toLowerCase().includes("rock") && options.filter(remoteGenre)
      ? [{ key: remoteGenre.uuid, content: remoteGenre.name, onSelect: () => onSelect(remoteGenre) }]
      : [],
  }),
  useArtistSearchGroup: (_base: unknown, query: string, onSelect: (artist: { uuid: string }) => void) =>
    query === "kassav"
      ? { key: "artists", label: "Artists", items: [{ key: "a", content: "Kassav", onSelect: () => onSelect({ uuid: "artist-1" }) }] }
      : undefined,
  useSongSearchGroup: (_base: unknown, query: string, onSelect: (song: { uuid: string }) => void) =>
    query === "zouk"
      ? { key: "songs", label: "Songs", items: [{ key: "s", content: "Zouk la", onSelect: () => onSelect({ uuid: "song-1" }) }] }
      : undefined,
}));

afterEach(() => {
  cleanup();
  lexicon = { extra: [], isPending: false, isError: false };
  vi.clearAllMocks();
});

const setup = () => {
  const onPick = vi.fn();
  const onPickArtist = vi.fn();
  const onPickSong = vi.fn();
  render(
    <AccountHost>
      <RegionMapSearch
      regions={regions} onPick={onPick} onPickArtist={onPickArtist} onPickSong={onPickSong}
      selectedRegion={undefined} selectedGenreUuid={null} selectedArtistUuid={null} selectedSongUuid={null}
      onClosePanel={vi.fn()}
      />
    </AccountHost>,
  );
  return Object.assign(onPick, { onPickArtist, onPickSong });
};

const setupSelected = (selection: { region?: Region; genre?: string; artist?: string; song?: string }) => {
  const onClosePanel = vi.fn();
  const element = (region = selection.region, genre = selection.genre ?? null) => (
    <AccountHost>
      <RegionMapSearch
      regions={regions} onPick={vi.fn()} onPickArtist={vi.fn()} onPickSong={vi.fn()}
      selectedRegion={region} selectedGenreUuid={genre}
      selectedArtistUuid={selection.artist ?? null} selectedSongUuid={selection.song ?? null}
      onClosePanel={onClosePanel}
      />
    </AccountHost>
  );
  const { rerender } = render(element());
  return { onClosePanel, closeSelection: () => rerender(element(undefined, null)) };
};

const withOverview = (id: string | null): Region => ({ ...brittany, overviewItemId: id, inheritedOverviewItemId: null });
const searchInput = () => screen.getByRole("combobox", { name: "Search the map" });
const closeButton = () => screen.queryByRole("button", { name: "Close panel" });

describe("RegionMapSearch", () => {
  it.each(["click", "keyboard"])("opens a remote descendant without a playlist or map entry by %s", (method) => {
    const onPick = setup();
    const input = screen.getByRole("combobox", { name: "Search the map" });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "Breton rock" } });
    if (method === "click") {
      fireEvent.mouseDown(screen.getByRole("option", { name: "Breton rock" }));
    } else {
      fireEvent.keyDown(input, { key: "ArrowDown" });
      fireEvent.keyDown(input, { key: "Enter" });
    }
    expect(onPick).toHaveBeenCalledWith(null, remoteGenre.uuid);
  });

  it("loads the lexicon only once the input is focused", () => {
    setup();
    expect(lexiconEnabled).not.toHaveBeenCalledWith(true);
    fireEvent.focus(screen.getByRole("combobox", { name: "Search the map" }));
    expect(lexiconEnabled).toHaveBeenCalledWith(true);
  });

  it("finds a LOCAL overview genre by its item ID and opens it by uuid", () => {
    const local = "LOCAL:region-q10690";
    const uuid = "44444444-4444-4444-8444-444444444444";
    lexicon.extra = [lexiconEntry(local, uuid, "Music of Aquitaine")];
    const withLocal = projected({
      ...fixture,
      regions: fixture.regions.map((region) => (region.id === "Q12130" ? { ...region, overviewItemId: local } : region)),
    });
    const onPick = vi.fn();
    render(
      <AccountHost>
        <RegionMapSearch
        regions={withLocal} onPick={onPick} onPickArtist={vi.fn()} onPickSong={vi.fn()}
        selectedRegion={undefined} selectedGenreUuid={null} selectedArtistUuid={null} selectedSongUuid={null}
        onClosePanel={vi.fn()}
        />
      </AccountHost>,
    );
    fireEvent.focus(searchInput());
    fireEvent.change(searchInput(), { target: { value: "aquitaine" } });
    fireEvent.mouseDown(screen.getByRole("option", { name: /Music of Aquitaine/ }));

    expect(onPick).toHaveBeenCalledWith(null, uuid);
  });

  it("requests the lexicon for a selected region's overview before any focus", () => {
    setupSelected({ region: withOverview("LOCAL:region-q10690") });
    expect(lexiconEnabled).toHaveBeenCalledWith(true);
  });

  it("opens a picked place", () => {
    const onPick = setup();
    const input = screen.getByRole("combobox", { name: "Search the map" });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "brittany" } });
    fireEvent.mouseDown(screen.getByRole("option", { name: /Brittany/ }));
    expect(onPick).toHaveBeenCalledWith("Q12130", null);
  });

  it("shows no kind label for a place of a kind it does not know", () => {
    const village = { ...brittany, id: "village", name: "Brocéliande", kind: "village" as Region["kind"], parents: [] };
    render(
      <AccountHost>
        <RegionMapSearch
          regions={new Map(regions).set(village.id, village)} onPick={vi.fn()} onPickArtist={vi.fn()}
          onPickSong={vi.fn()} selectedRegion={undefined} selectedGenreUuid={null} selectedArtistUuid={null}
          selectedSongUuid={null} onClosePanel={vi.fn()}
        />
      </AccountHost>,
    );
    fireEvent.focus(searchInput());
    fireEvent.change(searchInput(), { target: { value: "Brocéliande" } });

    expect(screen.getByRole("option", { name: "Brocéliande" })).toBeTruthy();
  });

  it("does not offer a place that is inactive in the projected year", () => {
    const expired = projected({
      ...fixture,
      regions: fixture.regions.map((region) => (region.id === "Q12130" ? { ...region, endYear: 1700 } : region)),
    });
    render(
      <AccountHost>
        <RegionMapSearch
          regions={expired} onPick={vi.fn()} onPickArtist={vi.fn()} onPickSong={vi.fn()} selectedRegion={undefined}
          selectedGenreUuid={null} selectedArtistUuid={null} selectedSongUuid={null} onClosePanel={vi.fn()}
        />
      </AccountHost>,
    );
    fireEvent.focus(searchInput());
    fireEvent.change(searchInput(), { target: { value: "brittany" } });

    expect(screen.queryByRole("option", { name: /Brittany/ })).toBeNull();
  });

  it("opens a picked genre without choosing a region", () => {
    const onPick = setup();
    const input = screen.getByRole("combobox", { name: "Search the map" });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "breton" } });
    fireEvent.mouseDown(screen.getByRole("option", { name: /Breton music/ }));
    expect(onPick).toHaveBeenCalledWith(null, "00000000-0000-4000-8000-0000000000a2");
  });

  it.each([
    ["artist", "kassav", "Kassav", "onPickArtist", "artist-1"],
    ["song", "zouk", "Zouk la", "onPickSong", "song-1"],
  ] as const)("opens a picked %s through the map", (_kind, text, option, callback, uuid) => {
    const onPick = setup();
    fireEvent.focus(searchInput());
    fireEvent.change(searchInput(), { target: { value: text } });
    fireEvent.mouseDown(screen.getByRole("option", { name: option }));
    expect(onPick[callback]).toHaveBeenCalledWith(uuid);
    expect(onPick).not.toHaveBeenCalled();
  });

  it("shows the open artist or song by its name and offers to close it", () => {
    setupSelected({ artist: "artist-1" });
    expect(searchInput()).toHaveProperty("value", "Kassav");
    expect(closeButton()).not.toBeNull();
    cleanup();
    setupSelected({ artist: "artist-1", song: "song-1" });
    expect(searchInput()).toHaveProperty("value", "Zouk la se sel medikaman");
  });

  it("offers no close button with nothing selected, even with typed text", () => {
    setup();
    fireEvent.change(searchInput(), { target: { value: "brittany" } });
    expect(closeButton()).toBeNull();
  });

  it("shows a region without an overview by its own name", () => {
    setupSelected({ region: withOverview(null) });
    expect(searchInput()).toHaveProperty("value", brittany.name);
  });

  it("waits for the overview genre before naming a region", () => {
    lexicon.isPending = true;
    setupSelected({ region: withOverview("Q1") });
    expect(searchInput()).toHaveProperty("value", "");
    expect(closeButton()).not.toBeNull();
  });

  it("shows the overview genre's name for a region that has one", () => {
    lexicon.extra = [lexiconEntry("Q1", "uuid-overview", "Music of Brittany")];
    setupSelected({ region: withOverview("Q1") });
    expect(searchInput()).toHaveProperty("value", "Music of Brittany");
  });

  it("falls back to the region's name when its overview fails", () => {
    lexicon.isError = true;
    setupSelected({ region: withOverview("Q1") });
    expect(searchInput()).toHaveProperty("value", brittany.name);
  });

  it("names the selected genre rather than its region", () => {
    setupSelected({ region: withOverview(null), genre: selectedGenre.uuid });
    expect(searchInput()).toHaveProperty("value", selectedGenre.name);
  });

  it("closes the panel and empties the box from the close button", () => {
    const { onClosePanel, closeSelection } = setupSelected({ genre: selectedGenre.uuid });
    fireEvent.click(closeButton() as HTMLElement);
    expect(onClosePanel).toHaveBeenCalledTimes(1);
    closeSelection();
    expect(searchInput()).toHaveProperty("value", "");
    expect(closeButton()).toBeNull();
  });

  it("restores the selected name after picking the item already shown", () => {
    setupSelected({ region: withOverview(null) });
    fireEvent.focus(searchInput());
    fireEvent.change(searchInput(), { target: { value: "brittany" } });
    fireEvent.mouseDown(screen.getByRole("option", { name: /Brittany/ }));
    expect(searchInput()).toHaveProperty("value", brittany.name);
  });

  describe("below md", () => {
    const stubViewport = (mobile: boolean) => {
      vi.stubGlobal("matchMedia", (query: string) => ({
        matches: mobile && query === SHEET_VIEWPORT_QUERY,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }));
    };
    afterEach(() => vi.unstubAllGlobals());

    it("leaves the search empty and offers no close button for a selected genre", () => {
      stubViewport(true);
      setupSelected({ genre: selectedGenre.uuid });
      expect(searchInput()).toHaveProperty("value", "");
      expect(closeButton()).toBeNull();
    });

    it("offers no close button for typed text while a panel is open", () => {
      stubViewport(true);
      setupSelected({ genre: selectedGenre.uuid });
      fireEvent.change(searchInput(), { target: { value: "brittany" } });
      expect(closeButton()).toBeNull();
    });

    it("keeps the search empty after picking the item already shown", () => {
      stubViewport(true);
      setupSelected({ region: withOverview(null) });
      fireEvent.focus(searchInput());
      fireEvent.change(searchInput(), { target: { value: "brittany" } });
      fireEvent.mouseDown(screen.getByRole("option", { name: /Brittany/ }));
      expect(searchInput()).toHaveProperty("value", "");
    });

    it("shows the selected name and its close button from md", () => {
      stubViewport(false);
      setupSelected({ genre: selectedGenre.uuid });
      expect(searchInput()).toHaveProperty("value", selectedGenre.name);
      expect(closeButton()).not.toBeNull();
    });
  });
});
