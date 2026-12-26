import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import CurationPage from "./page";

const authMock = vi.fn();
const redirectMock = vi.fn<(url: string) => never>(() => {
  throw new Error("NEXT_REDIRECT");
});
const fetchListsMock = vi.fn();

vi.mock("@lib/auth", () => ({ auth: () => authMock() }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirectMock(url) }));
vi.mock("@lib/curation", () => ({
  fetchCurationLists: () => fetchListsMock(),
  fetchCurationStatus: async () => ({ appliedExportOn: null, pendingCount: 0 }),
}));
vi.mock("@lib/pipeline-runs", () => ({ fetchLatestPipelineRun: async () => null }));
vi.mock("@components/features/pipeline-runs/PipelineRunPanel", () => ({ default: () => null }));
vi.mock("@components/features/curation/CurationGenreSearch", () => ({ default: () => null }));

const list = (name: string, count: number) => ({ name, keyColumns: [], columns: [], description: "", count });

describe("CurationPage", () => {
  it.each([null, { error: "RefreshTokenError" }])("redirects to /admin when not signed in (%o)", async (session) => {
    authMock.mockResolvedValue(session);

    await expect(CurationPage()).rejects.toThrow("NEXT_REDIRECT");
    expect(redirectMock).toHaveBeenCalledWith("/admin");
    expect(fetchListsMock).not.toHaveBeenCalled();
  });

  it("groups lists under titled sections with counts, unknown lists last", async () => {
    authMock.mockResolvedValue({ user: {} });
    fetchListsMock.mockResolvedValue([list("brand_new", 3), list("genre_additions", 118)]);

    render(await CurationPage());

    const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual(["Arêtes de genres", "Genres ajoutés et fusionnés", "Non classées"]);
    expect(screen.getByRole("region", { name: "Genres ajoutés et fusionnés" })).toBeInTheDocument();
    const genreAdditions = screen.getByRole("link", { name: /genres ajoutés/i });
    expect(genreAdditions).toHaveAttribute("href", "/admin/curation/genre_additions");
    expect(within(genreAdditions).getByText("118")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /brand_new/ })).toHaveAttribute("href", "/admin/curation/brand_new");
  });
});
