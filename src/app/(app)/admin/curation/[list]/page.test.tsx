import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useEffect } from "react";
import { render, cleanup } from "@testing-library/react";
import CurationListPage from "./page";

const authMock = vi.fn();
const redirectMock = vi.fn<(url: string) => never>(() => {
  throw new Error("NEXT_REDIRECT");
});
const notFoundMock = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
const fetchListsMock = vi.fn();
const fetchEntriesMock = vi.fn();
const fetchEntryMock = vi.fn();
const entriesPropsMock = vi.fn();
const entriesMountMock = vi.fn();

vi.mock("@lib/auth", () => ({ auth: () => authMock() }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirectMock(url), notFound: () => notFoundMock() }));
vi.mock("@lib/curation", () => ({
  fetchCurationStatus: async () => ({ appliedExportOn: null, pendingCount: 0 }),
  fetchCurationLists: () => fetchListsMock(),
  fetchCurationEntries: (...args: unknown[]) => fetchEntriesMock(...args),
  fetchCurationEntry: (...args: unknown[]) => fetchEntryMock(...args),
}));
vi.mock("@components/features/curation/CurationStatus", () => ({ default: () => null }));
vi.mock("@components/features/curation/CurationEntries", () => ({
  default: function CurationEntriesMock(entriesProps: Record<string, unknown>) {
    entriesPropsMock(entriesProps);
    useEffect(() => entriesMountMock(), []);
    return null;
  },
}));

const props = (list: string) => ({ params: Promise.resolve({ list }), searchParams: Promise.resolve({}) });

describe("CurationListPage", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([null, { error: "RefreshTokenError" }])("redirects to /admin when not signed in (%o)", async (session) => {
    authMock.mockResolvedValue(session);

    await expect(CurationListPage(props("global_parent_additions"))).rejects.toThrow("NEXT_REDIRECT");
    expect(redirectMock).toHaveBeenCalledWith("/admin");
    expect(fetchListsMock).not.toHaveBeenCalled();
  });

  it("redirects a former list name, keeping the query", async () => {
    authMock.mockResolvedValue({ user: {} });

    await expect(
      CurationListPage({
        params: Promise.resolve({ list: "canonical_roots" }),
        searchParams: Promise.resolve({ q: "rock", page: "2" }),
      }),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(redirectMock).toHaveBeenCalledWith("/admin/curation/global_roots?q=rock&page=2");
    expect(fetchListsMock).not.toHaveBeenCalled();
  });

  it("404s on a list the registry doesn't have", async () => {
    authMock.mockResolvedValue({ user: {} });
    fetchListsMock.mockResolvedValue([
      { name: "global_parent_additions", keyColumns: [], columns: [], description: "", count: 0 },
    ]);

    await expect(CurationListPage(props("nope"))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(fetchEntriesMock).not.toHaveBeenCalled();
  });

  it("goes back to page 1 when the requested page is past the last one", async () => {
    authMock.mockResolvedValue({ user: {} });
    fetchListsMock.mockResolvedValue([
      { name: "global_parent_additions", keyColumns: [], columns: [], description: "", count: 0 },
    ]);
    fetchEntriesMock.mockResolvedValue(null);

    await expect(
      CurationListPage({
        params: Promise.resolve({ list: "global_parent_additions" }),
        searchParams: Promise.resolve({ page: "8" }),
      }),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(fetchEntriesMock).toHaveBeenCalledWith("global_parent_additions", { page: 8, q: "", ordering: "key" });
    expect(redirectMock).toHaveBeenCalledWith("/admin/curation/global_parent_additions");
  });

  it("keeps search, ordering and QID display when going back to page 1", async () => {
    authMock.mockResolvedValue({ user: {} });
    fetchListsMock.mockResolvedValue([
      { name: "global_parent_additions", keyColumns: [], columns: [], description: "", count: 0 },
    ]);
    fetchEntriesMock.mockResolvedValue(null);

    await expect(
      CurationListPage({
        params: Promise.resolve({ list: "global_parent_additions" }),
        searchParams: Promise.resolve({ page: "8", q: " rock ", ordering: "-updated_on", qid: "1" }),
      }),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(fetchEntriesMock).toHaveBeenCalledWith("global_parent_additions", { page: 8, q: "rock", ordering: "-updated_on" });
    expect(redirectMock).toHaveBeenCalledWith("/admin/curation/global_parent_additions?q=rock&ordering=-updated_on&qid=1");
  });

  describe("edit parameter", () => {
    const uuid = "11111111-1111-4111-8111-111111111111";
    const entry = { uuid, row: {}, createdOn: "2026-10-01T00:00:00Z", updatedOn: null };
    const editProps = (edit: string, page?: string) => ({
      params: Promise.resolve({ list: "genre_alias" }),
      searchParams: Promise.resolve(page ? { edit, page } : { edit }),
    });

    beforeEach(() => {
      authMock.mockResolvedValue({ user: {} });
      fetchListsMock.mockResolvedValue([
        { name: "genre_alias", keyColumns: [], columns: [], description: "", count: 0 },
      ]);
      fetchEntriesMock.mockResolvedValue({ results: [] });
    });
    afterEach(cleanup);

    it("passes on the entry to edit, even off the current page", async () => {
      fetchEntryMock.mockResolvedValue(entry);

      render(await CurationListPage(editProps(uuid)));

      expect(fetchEntryMock).toHaveBeenCalledWith("genre_alias", uuid);
      expect(entriesPropsMock).toHaveBeenCalledWith(
        expect.objectContaining({ editedEntry: entry, editedEntryMissing: false }),
      );
    });

    it("keeps the list mounted once the parameter is dropped", async () => {
      fetchEntryMock.mockResolvedValue(entry);
      const { rerender } = render(await CurationListPage(editProps(uuid)));

      rerender(
        await CurationListPage({ params: Promise.resolve({ list: "genre_alias" }), searchParams: Promise.resolve({}) }),
      );

      expect(entriesMountMock).toHaveBeenCalledTimes(1);
    });

    it("says the entry to edit no longer exists", async () => {
      fetchEntryMock.mockResolvedValue(null);

      render(await CurationListPage(editProps(uuid)));

      expect(entriesPropsMock).toHaveBeenCalledWith(
        expect.objectContaining({ editedEntry: null, editedEntryMissing: true }),
      );
    });

    it("ignores a value that is not an entry id", async () => {
      render(await CurationListPage(editProps("../lists")));

      expect(fetchEntryMock).not.toHaveBeenCalled();
      expect(entriesPropsMock).toHaveBeenCalledWith(
        expect.objectContaining({ editedEntry: null, editedEntryMissing: false }),
      );
    });

    it("keeps the entry to edit when going back to page 1", async () => {
      fetchEntriesMock.mockResolvedValue(null);
      fetchEntryMock.mockResolvedValue(entry);

      await expect(CurationListPage(editProps(uuid, "8"))).rejects.toThrow("NEXT_REDIRECT");
      expect(redirectMock).toHaveBeenCalledWith(`/admin/curation/genre_alias?edit=${uuid}`);
    });
  });
});
