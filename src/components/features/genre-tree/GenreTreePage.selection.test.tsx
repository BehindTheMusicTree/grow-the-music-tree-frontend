import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import Providers from "@app/providers";
import { AccountHost } from "@components/features/menu/AccountHost";
import regionMapFixture from "@schemas/api/region-map.current.fixture.json";
import GenreTreePageContent from "./GenreTreePage";
import { ViewStateProvider } from "@contexts/ViewStateProvider";

function GenreTreePage() {
  return (
    <ViewStateProvider>
      <GenreTreePageContent />
    </ViewStateProvider>
  );
}

const flushNavigation = () => act(async () => {});

let searchParams = new URLSearchParams();
const setSearch = (query: string) => {
  window.history.replaceState(null, "", query ? `/?${query}` : "/");
  searchParams = new URLSearchParams(query);
};

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => searchParams,
}));

vi.mock("@hooks/useIsAdmin", () => ({ useIsAdmin: () => false }));
vi.mock("@contexts/PlayerPanelProvider", () => ({ usePlayerPanel: () => ({ isVisible: false, isExpanded: false, setExpanded: vi.fn() }) }));

vi.mock("@lib/site-urls", () => ({
  getGrowBackendBaseUrl: () => "/api/grow-proxy",
}));

const POP_UUID = "a0000000-0000-4000-8000-000000000001";
const DANCE_POP_UUID = "b0000000-0000-4000-8000-000000000002";
const ARTIST_UUID = "00000000-0000-4000-8000-0000000000a1";

function treeNode(uuid: string, name: string, displayParentId: string | null) {
  return {
    uuid,
    name,
    treeName: "global",
    displayParentId,
    rootId: POP_UUID,
    classificationRootId: POP_UUID,
    scene: null,
    isUnacceptedRoot: false,
    tmtId: null,
    side: null,
    isUmbrella: false,
    wikidataId: null,
    viewsCount: 0,
  };
}

const selectionTree = {
  revision: "00000000-0000-4000-8000-0000000000ff",
  nodes: [treeNode(POP_UUID, "Mainstream Pop", null), treeNode(DANCE_POP_UUID, "Dance Pop", POP_UUID)],
  edges: [{ parentId: POP_UUID, childId: DANCE_POP_UUID, type: "classification" }],
};

const searchHit = {
  uuid: DANCE_POP_UUID,
  name: "Dance Pop",
  wikidataId: null,
  tmtId: null,
  treeName: "global",
  genrePlaylistUuid: null,
  isUmbrella: false,
  root: { uuid: POP_UUID, name: "Mainstream Pop" },
  classificationRoot: null,
  viewsCount: 0,
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

// Every request the page makes, so tests can assert what was asked and reject anything unexpected.
let requests: URL[] = [];
let unexpected: string[] = [];

function respond(url: URL): Response {
  // next-auth's session probe from Providers; not a Grow request.
  if (url.pathname === "/api/auth/session") return jsonResponse({});
  const endpoint = url.pathname.replace("/api/grow-proxy/", "").replace(/\/$/, "");
  if (endpoint === "genres/tree") return jsonResponse(selectionTree);
  if (endpoint === "genres/search") return jsonResponse(url.searchParams.get("q") ? [searchHit] : []);
  if (endpoint === "genres/selection-counts/grouped") return jsonResponse({ results: [] });
  if (endpoint === "genres/selection-counts") {
    return jsonResponse({ genreId: url.searchParams.get("genre"), catalogueCount: 0, playableCount: 0 });
  }
  // Detail panels are not under test here; a 404 keeps them empty while still recording the request.
  if (/^(genres|artists)\/[^/]+$/.test(endpoint)) return jsonResponse({ detail: "Not found." }, 404);
  if (endpoint === "playback/context") return jsonResponse({ country: null });
  if (endpoint === "regions/map") return jsonResponse(regionMapFixture);
  if (endpoint === "library/songs/search") return jsonResponse([]);
  unexpected.push(`${url.pathname}${url.search}`);
  return jsonResponse({ detail: "unexpected route" }, 500);
}

function renderGenreTreePage() {
  return render(
    <Providers>
      <AccountHost>
        <GenreTreePage />
      </AccountHost>
    </Providers>,
  );
}

function requestKey(url: URL): string {
  return `${url.pathname}${url.search}`;
}

function requestsTo(endpoint: string): URL[] {
  return requests.filter((url) => url.pathname.replace("/api/grow-proxy/", "").replace(/\/$/, "") === endpoint);
}

describe("GenreTreePage selection paths", () => {
  beforeAll(async () => {
    await import("@behindthemusictree/grow-ui/genre-tree");
  });

  beforeEach(() => {
    requests = [];
    unexpected = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input), "http://localhost");
        requests.push(url);
        return respond(url);
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    setSearch("");
  });

  it("opens a deep-linked ?genre= by uuid without any playlist request", async () => {
    setSearch(`genre=${DANCE_POP_UUID}`);

    renderGenreTreePage();

    await waitFor(() => expect(requests.map(requestKey)).toContain(`/api/grow-proxy/genres/${DANCE_POP_UUID}/`));
    expect(requests.every((url) => !url.pathname.includes("playlist"))).toBe(true);
    expect(unexpected).toEqual([]);
  });

  it("finds a genre through the search endpoint and opens it by uuid", async () => {
    renderGenreTreePage();
    await screen.findByRole("button", { name: "Zoom in" });

    fireEvent.focus(screen.getByRole("combobox"));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "dance" } });
    // The remote group only stays enabled while the search is open, so wait for its request before picking.
    await waitFor(() => expect(requests.map(requestKey)).toContainEqual(expect.stringContaining("genres/search/?q=dance")));
    const [option] = await screen.findAllByRole("option", { name: /Dance Pop/ });
    fireEvent.mouseDown(option);
    await flushNavigation();
    expect(new URL(window.location.href).searchParams.get("genre")).toBe(DANCE_POP_UUID);
    expect(requests.every((url) => !url.pathname.includes("playlist"))).toBe(true);
    expect(unexpected).toEqual([]);
  });

  it("follows a history step to another ?genre= without playlist requests", async () => {
    setSearch(`genre=${POP_UUID}`);
    const { rerender } = renderGenreTreePage();
    await waitFor(() => expect(requests.map(requestKey)).toContain(`/api/grow-proxy/genres/${POP_UUID}/`));

    // Back and forward rewrite the URL and re-render the page; the selection must follow it.
    setSearch(`genre=${DANCE_POP_UUID}`);
    rerender(
      <Providers>
        <AccountHost>
          <GenreTreePage />
        </AccountHost>
      </Providers>,
    );

    await waitFor(() => expect(requests.map(requestKey)).toContain(`/api/grow-proxy/genres/${DANCE_POP_UUID}/`));
    expect(requests.every((url) => !url.pathname.includes("playlist"))).toBe(true);
    expect(unexpected).toEqual([]);
  });

  it("scopes the grouped counts to the focused artist", async () => {
    setSearch(`artist=${ARTIST_UUID}`);

    renderGenreTreePage();
    await screen.findByRole("button", { name: "Zoom in" });

    await waitFor(() =>
      expect(requestsTo("genres/selection-counts/grouped").some((url) => url.searchParams.get("artist") === ARTIST_UUID)).toBe(true),
    );
    expect(requests.every((url) => !url.pathname.includes("playlist"))).toBe(true);
    expect(unexpected).toEqual([]);
  });
});
