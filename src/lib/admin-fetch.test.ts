import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchAsAdmin } from "./admin-fetch";

const getAdminIdTokenMock = vi.fn();
const fetchMock = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));
vi.mock("@lib/auth", () => ({ getAdminIdToken: () => getAdminIdTokenMock() }));
vi.mock("@lib/grow-api-upstream-url", () => ({ getGrowApiUpstreamBaseUrl: () => "https://api.example.test/" }));

const rejected = "NEXT_REDIRECT /admin?error=SessionRejected";

describe("fetchAsAdmin", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    getAdminIdTokenMock.mockResolvedValue("id-token");
  });

  it.each([401, 403])("redirects to /admin when the API answers %i", async (status) => {
    fetchMock.mockResolvedValue(new Response(null, { status }));

    await expect(fetchAsAdmin("curation/lists/")).rejects.toThrow(rejected);
  });

  it("redirects to /admin without calling the API when there is no ID token", async () => {
    getAdminIdTokenMock.mockResolvedValue(null);

    await expect(fetchAsAdmin("curation/lists/")).rejects.toThrow(rejected);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("throws on another error status, without the query", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 500 }));

    await expect(fetchAsAdmin("curation/history/?q=secret")).rejects.toThrow(
      new Error("Failed to fetch curation/history/: 500"),
    );
  });

  it("returns a 404 to the caller", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 404 }));

    await expect(fetchAsAdmin("curation/lists/")).resolves.toMatchObject({ status: 404 });
  });
});
