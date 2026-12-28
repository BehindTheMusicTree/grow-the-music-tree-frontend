import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import SourceDifferencesPage from "./page";

const authMock = vi.fn();
const fetchMock = vi.fn();
const listPropsMock = vi.fn();

vi.mock("@lib/auth", () => ({ auth: () => authMock() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@lib/curation", () => ({ fetchSourceDifferences: (...args: unknown[]) => fetchMock(...args) }));
vi.mock("@components/features/curation/SourceDifferences", () => ({
  default: (props: object) => {
    listPropsMock(props);
    return null;
  },
}));

const props = (searchParams: Record<string, string>) => ({ searchParams: Promise.resolve(searchParams) });

describe("SourceDifferencesPage", () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    authMock.mockResolvedValue({ user: {} });
    fetchMock.mockResolvedValue({ results: [] });
  });

  it("redirects to /admin when not signed in", async () => {
    authMock.mockResolvedValue(null);

    await expect(SourceDifferencesPage(props({}))).rejects.toThrow("NEXT_REDIRECT /admin");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each<Record<string, string>>([{ field: "color" }, { field: "" }, { source: "Wikidata" }])(
    "is not found for %o",
    async (params) => {
      await expect(SourceDifferencesPage(props(params))).rejects.toThrow("NEXT_NOT_FOUND");
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("fetches the filtered page", async () => {
    render(await SourceDifferencesPage(props({ field: "end_year", source: "wikidata", page: "2" })));

    expect(fetchMock).toHaveBeenCalledWith({ field: "end_year", source: "wikidata" }, { page: 2, pageSize: 50 });
    expect(listPropsMock).toHaveBeenCalledWith(expect.objectContaining({ field: "end_year", source: "wikidata" }));
  });

  it("goes back to the first page past the last one, keeping the filters", async () => {
    fetchMock.mockResolvedValue(null);

    await expect(SourceDifferencesPage(props({ field: "kind", page: "9" }))).rejects.toThrow(
      "NEXT_REDIRECT /admin/curation/source-differences?field=kind",
    );
  });

  it("fails instead of redirecting when the first page is missing", async () => {
    fetchMock.mockResolvedValue(null);

    await expect(SourceDifferencesPage(props({}))).rejects.toThrow("Failed to fetch source differences: 404");
  });
});
