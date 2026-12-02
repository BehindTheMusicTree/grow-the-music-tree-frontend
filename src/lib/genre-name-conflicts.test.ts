import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchGenreNameConflictGroups } from "./genre-name-conflicts";

vi.mock("@lib/grow-api-upstream-url", () => ({ getGrowApiUpstreamBaseUrl: () => "http://grow.test/v1" }));

const genre = {
  uuid: "11111111-1111-4111-8111-111111111111",
  name: "Pub rock (Q16250593)",
  wikidataId: "Q16250593",
  parent: { uuid: "33333333-3333-4333-8333-333333333333", name: "Rock" },
  hasNameConflict: true,
  createdOn: "2026-09-30T10:00:00Z",
  primaryParents: [],
  secondaryParents: [],
  side: null,
  summary: null,
  treeName: "global",
  isUnacceptedRoot: false,
  isUmbrella: false,
  scene: null,
};

function respondWith(body: unknown, status = 200) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("fetchGenreNameConflictGroups", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads the groups, tolerating extra keys", async () => {
    const fetchMock = respondWith([{ name: "Pub rock", genres: [{ ...genre, extra: 1 }], extra: 1 }]);

    await expect(fetchGenreNameConflictGroups()).resolves.toEqual([{ name: "Pub rock", genres: [genre] }]);
    expect(fetchMock).toHaveBeenCalledWith("http://grow.test/v1/genres/name-conflicts/", { cache: "no-store" });
  });

  it("rejects a genre that breaks the contract", async () => {
    respondWith([{ name: "Pub rock", genres: [{ ...genre, parent: "Rock" }] }]);

    await expect(fetchGenreNameConflictGroups()).rejects.toThrow();
  });

  it("throws on an API error", async () => {
    respondWith({}, 500);

    await expect(fetchGenreNameConflictGroups()).rejects.toThrow("Failed to list genre name conflicts: 500");
  });
});
