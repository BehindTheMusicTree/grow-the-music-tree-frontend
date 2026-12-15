import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import Providers from "@app/providers";
import GenreTreePage from "./GenreTreePage";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@hooks/useIsAdmin", () => ({ useIsAdmin: () => false }));
vi.mock("@contexts/PlayerPanelProvider", () => ({ usePlayerPanel: () => ({ isVisible: false, isExpanded: false, setExpanded: vi.fn() }) }));

vi.mock("@lib/site-urls", () => ({
  getGrowBackendBaseUrl: () => "/api/grow-proxy",
}));

const POP_UUID = "00000000-0000-4000-8000-000000000001";
const DANCE_POP_UUID = "00000000-0000-4000-8000-000000000002";

function treeNode(uuid: string, name: string, displayParentId: string | null) {
  return {
    uuid,
    name,
    treeName: "global",
    displayParentId,
    rootId: POP_UUID,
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
  edges: [{ parentId: POP_UUID, childId: DANCE_POP_UUID }],
};

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}

function renderGenreTreePage() {
  return render(
    <Providers>
      <GenreTreePage />
    </Providers>,
  );
}

describe("GenreTreePage zoom controls", () => {
  beforeAll(async () => {
    await import("@behindthemusictree/app-kit-ui/genre-tree");
  });

  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("playback/context")) return jsonResponse({ country: null });
        if (url.includes("genres/tree")) return jsonResponse(selectionTree);
        if (url.includes("genres/selection-counts/grouped")) return jsonResponse({ results: [] });
        return jsonResponse({});
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("floats the pop-core zoom controls in the bottom-right wrapper, out of the actions row", async () => {
    renderGenreTreePage();

    await screen.findByRole("button", { name: "Zoom in" }, { timeout: 4000 });
    for (const name of ["Zoom in", "Zoom out", "Fit to frame"]) {
      const button = screen.getByRole("button", { name });
      expect(button.closest(".gtv-wheel-floating-controls")).not.toBeNull();
      expect(button.closest(".actions-container")).toBeNull();
    }
  });

  it("hides the zoom controls on touch screens by default", async () => {
    renderGenreTreePage();

    const zoomIn = await screen.findByRole("button", { name: "Zoom in" }, { timeout: 4000 });
    expect(zoomIn.closest(".gtv-zoom-controls--auto")).not.toBeNull();
  });
});
