import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import CurationEdgesPage from "./page";

const authMock = vi.fn();
const fetchEdgesMock = vi.fn();
const edgesPropsMock = vi.fn();

vi.mock("@lib/auth", () => ({ auth: () => authMock() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));
vi.mock("@lib/curation", () => ({
  fetchCurationStatus: async () => ({ appliedExportOn: null, pendingCount: 0 }),
  fetchCurationEdges: (...args: unknown[]) => fetchEdgesMock(...args),
}));
vi.mock("@components/features/curation/CurationStatus", () => ({ default: () => null }));
vi.mock("@components/features/curation/CurationEdges", () => ({
  default: (props: { relation: string | null }) => {
    edgesPropsMock(props);
    return null;
  },
}));

const props = (searchParams: Record<string, string>) => ({ searchParams: Promise.resolve(searchParams) });

describe("CurationEdgesPage", () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    authMock.mockResolvedValue({ user: {} });
    fetchEdgesMock.mockResolvedValue({ results: [] });
  });

  it("redirects to /admin when not signed in", async () => {
    authMock.mockResolvedValue(null);

    await expect(CurationEdgesPage(props({}))).rejects.toThrow("NEXT_REDIRECT /admin");
    expect(fetchEdgesMock).not.toHaveBeenCalled();
  });

  it.each([
    ["derivation", "derivation"],
    ["canonical_parent", "classification"],
    ["regional_genre_parent", "classification"],
    ["regional_overview", null],
  ])("filters a ?relation=%s bookmark as %s", async (requested, relation) => {
    render(await CurationEdgesPage(props({ relation: requested })));

    expect(fetchEdgesMock).toHaveBeenCalledWith({ page: 1, q: "", relation: relation ?? undefined });
    expect(edgesPropsMock).toHaveBeenCalledWith(expect.objectContaining({ relation }));
  });

  it("keeps the normalized filter when going back to page 1", async () => {
    fetchEdgesMock.mockResolvedValue(null);

    await expect(CurationEdgesPage(props({ relation: "canonical_parent", page: "9" }))).rejects.toThrow(
      "NEXT_REDIRECT /admin/curation/edges?relation=classification",
    );
  });
});
