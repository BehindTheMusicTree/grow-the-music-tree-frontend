import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { useEffect } from "react";
import NavButtons from "./NavButtons";
import { NightModeProvider } from "@contexts/NightModeProvider";
import { ViewStateProvider, useViewState, type MapSnapshot, type TreeFraming } from "@contexts/ViewStateProvider";

function RememberFraming({ framing }: { framing: TreeFraming }) {
  const { rememberFraming } = useViewState();
  useEffect(() => rememberFraming(framing), [framing, rememberFraming]);
  return null;
}

function RememberMapSnapshot({ snapshot }: { snapshot: MapSnapshot }) {
  const { rememberMapSnapshot } = useViewState();
  useEffect(() => rememberMapSnapshot(snapshot), [snapshot, rememberMapSnapshot]);
  return null;
}

let searchParams = new URLSearchParams();
let pathname = "/";
let suspendSearchParams = false;
const pendingSearchParams = new Promise<never>(() => {});

vi.mock("./UserMenu", () => ({ UserMenu: () => null }));
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useSearchParams: () => {
    if (suspendSearchParams) throw pendingSearchParams;
    return searchParams;
  },
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@lib/site-urls", () => ({ getGrowBackendBaseUrl: () => "/api", getAudiometaUrl: () => "" }));

function renderHeader() {
  render(
    <NightModeProvider>
      <ViewStateProvider>
        <NavButtons />
      </ViewStateProvider>
    </NightModeProvider>,
  );
}

describe("NavButtons", () => {
  afterEach(() => {
    cleanup();
    searchParams = new URLSearchParams();
    pathname = "/";
    suspendSearchParams = false;
  });

  it("lists Tree, Map and About in order with mobile labels", () => {
    renderHeader();

    const names = screen.getAllByRole("link").map((link) => link.getAttribute("aria-label"));
    expect(names).toEqual(["GrowTheMusicTree home", "Region map", "About"]);
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(["Tree", "Map", "About"]);
    expect(screen.getByRole("link", { name: "GrowTheMusicTree home" })).toHaveAttribute("href", "/");
  });

  it("restores the remembered tree framing on the link back from the map", () => {
    pathname = "/map";
    searchParams = new URLSearchParams("genre=abc&region=Q1");
    render(
      <NightModeProvider>
        <ViewStateProvider>
          <RememberFraming framing={{ view: "12.0,34.0,1.50", zoom: "rock", layout: null, path: null }} />
          <NavButtons />
        </ViewStateProvider>
      </NightModeProvider>,
    );

    expect(screen.getByRole("link", { name: "GrowTheMusicTree home" })).toHaveAttribute(
      "href",
      "/?genre=abc&zoom=rock&view=12.0%2C34.0%2C1.50",
    );
  });

  it("restores the remembered map camera on the link to the map, for the same selection only", () => {
    const snapshot = { at: "2,46,3", genre: "abc", artist: null, song: null };
    pathname = "/";
    searchParams = new URLSearchParams("genre=abc");
    const { unmount } = render(
      <NightModeProvider>
        <ViewStateProvider>
          <RememberMapSnapshot snapshot={snapshot} />
          <NavButtons />
        </ViewStateProvider>
      </NightModeProvider>,
    );
    expect(screen.getByRole("link", { name: "Region map" })).toHaveAttribute("href", "/map?genre=abc&at=2%2C46%2C3");
    unmount();

    searchParams = new URLSearchParams("genre=other");
    render(
      <NightModeProvider>
        <ViewStateProvider>
          <RememberMapSnapshot snapshot={snapshot} />
          <NavButtons />
        </ViewStateProvider>
      </NightModeProvider>,
    );
    expect(screen.getByRole("link", { name: "Region map" })).toHaveAttribute("href", "/map?genre=other");
  });

  it("leaves the tree's own Tree link without the remembered framing", () => {
    pathname = "/";
    searchParams = new URLSearchParams("genre=abc");
    render(
      <NightModeProvider>
        <ViewStateProvider>
          <RememberFraming framing={{ view: "12.0,34.0,1.50", zoom: "rock", layout: null, path: null }} />
          <NavButtons />
        </ViewStateProvider>
      </NightModeProvider>,
    );

    expect(screen.getByRole("link", { name: "GrowTheMusicTree home" })).toHaveAttribute("href", "/?genre=abc");
  });

  it("toggles night mode from the current map button without navigating", () => {
    pathname = "/map";
    searchParams = new URLSearchParams("genre=abc&region=Q1");
    renderHeader();

    const button = screen.getByRole("button", { name: "Region map" });
    expect(button).toHaveAttribute("aria-current", "page");
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("link", { name: "Region map" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("map-mark-night-shade")).not.toBeInTheDocument();
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("map-mark-night-shade")).toBeInTheDocument();
    expect(searchParams.toString()).toBe("genre=abc&region=Q1");
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByTestId("map-mark-night-shade")).not.toBeInTheDocument();
  });

  it("offers navigation to the map rather than a night toggle from the tree", () => {
    renderHeader();
    expect(screen.getByRole("link", { name: "Region map" })).toHaveAttribute("href", "/map");
    expect(screen.queryByRole("button", { name: "Region map" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("map-mark-night-shade")).not.toBeInTheDocument();
  });

  it("links the About button to /?about", () => {
    renderHeader();

    expect(screen.getByRole("link", { name: "About" })).toHaveAttribute("href", "/?about");
  });

  it("no longer offers a Genealogy link", () => {
    renderHeader();

    expect(screen.queryByRole("link", { name: "Genealogy" })).not.toBeInTheDocument();
  });

  it("keeps other params when opening About", () => {
    searchParams = new URLSearchParams("zoom=rock");
    renderHeader();

    expect(screen.getByRole("link", { name: "About" })).toHaveAttribute("href", "/?zoom=rock&about");
  });

  it("opens About on the map, where its panel is shown, keeping the map selection", () => {
    pathname = "/map";
    searchParams = new URLSearchParams("region=Q142");
    renderHeader();

    expect(screen.getByRole("link", { name: "About" })).toHaveAttribute("href", "/map?region=Q142&about");
  });

  it("opens About on the map without a query when nothing is selected", () => {
    pathname = "/map";
    renderHeader();

    expect(screen.getByRole("link", { name: "About" })).toHaveAttribute("href", "/map?about");
  });

  it("leads to the tree when About is opened from a page without an About panel", () => {
    pathname = "/genealogy";
    renderHeader();

    expect(screen.getByRole("link", { name: "About" })).toHaveAttribute("href", "/?about");
  });

  it("closes About on the map, keeping the map view", () => {
    pathname = "/map";
    searchParams = new URLSearchParams("about&at=2.5,46,5");
    renderHeader();

    const link = screen.getByRole("link", { name: "About" });
    expect(link).toHaveAttribute("href", "/map?at=2.5%2C46%2C5");
    expect(link).toHaveAttribute("aria-pressed", "true");
  });

  it("toggles About closed, keeping other params, when it is open", () => {
    searchParams = new URLSearchParams("about&zoom=rock");
    renderHeader();

    const link = screen.getByRole("link", { name: "About" });
    expect(link).toHaveAttribute("href", "/?zoom=rock");
    expect(link).toHaveAttribute("aria-pressed", "true");
  });

  it("carries the genre to the map and back, dropping view-specific params", () => {
    searchParams = new URLSearchParams("genre=abc&zoom=rock&region=Q1");
    renderHeader();

    expect(screen.getByRole("link", { name: "Region map" })).toHaveAttribute("href", "/map?genre=abc");
    expect(screen.getByRole("link", { name: /home$/ })).toHaveAttribute("href", "/?genre=abc");
  });

  it("carries the artist and the song across views", () => {
    searchParams = new URLSearchParams("artist=a1&song=s1&zoom=rock");
    renderHeader();

    const mapHref = screen.getByRole("link", { name: "Region map" }).getAttribute("href");
    const homeHref = screen.getByRole("link", { name: /home$/ }).getAttribute("href");
    expect(mapHref).toContain("artist=a1");
    expect(mapHref).toContain("song=s1");
    expect(mapHref).not.toContain("zoom");
    expect(homeHref).toContain("artist=a1");
    expect(homeHref).toContain("song=s1");
  });

  it("keeps the links bare without a genre", () => {
    searchParams = new URLSearchParams("zoom=rock");
    renderHeader();

    expect(screen.getByRole("link", { name: "Region map" })).toHaveAttribute("href", "/map");
  });

  it("does not carry the genre from other pages", () => {
    pathname = "/genealogy";
    searchParams = new URLSearchParams("genre=abc");
    renderHeader();

    expect(screen.getByRole("link", { name: "Region map" })).toHaveAttribute("href", "/map");
  });

  it("selects About instead of Tree when its panel is open", () => {
    searchParams = new URLSearchParams("about&genre=abc");
    renderHeader();

    expect(screen.getByRole("link", { name: "About" })).toHaveAttribute("data-active", "true");
    expect(screen.getByRole("link", { name: "GrowTheMusicTree home" })).toHaveAttribute("data-active", "false");
    expect(screen.getByRole("link", { name: "Region map" })).toHaveAttribute("data-active", "false");
  });

  it("renders Tree, Map and About before the search params are known", () => {
    suspendSearchParams = true;
    renderHeader();

    expect(screen.getAllByRole("link").map((link) => link.getAttribute("aria-label"))).toEqual(["GrowTheMusicTree home", "Region map", "About"]);
    expect(screen.getByRole("link", { name: "About" })).toHaveAttribute("href", "/?about");
    expect(screen.getByRole("link", { name: "About" })).toHaveAttribute("data-active", "false");
  });

  it("keeps About in the server-rendered markup, the HTML a first load shows", () => {
    suspendSearchParams = true;
    const html = renderToStaticMarkup(
      <NightModeProvider>
        <ViewStateProvider>
          <NavButtons />
        </ViewStateProvider>
      </NightModeProvider>,
    );

    expect(html).toContain('aria-label="About"');
  });

  it("points the About fallback at the map panel on the map before the search params are known", () => {
    suspendSearchParams = true;
    pathname = "/map";
    renderHeader();

    expect(screen.getByRole("link", { name: "About" })).toHaveAttribute("href", "/map?about");
  });

  it("keeps the active map tab selected when night mode is off or on", () => {
    pathname = "/map";
    renderHeader();

    const map = screen.getByRole("button", { name: "Region map" });
    expect(map).toHaveAttribute("data-active", "true");
    fireEvent.click(map);
    expect(map).toHaveAttribute("data-active", "true");
    expect(map).toHaveAttribute("aria-pressed", "true");
  });
});
