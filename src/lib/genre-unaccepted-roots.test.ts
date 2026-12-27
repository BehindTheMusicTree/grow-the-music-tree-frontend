import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchUnacceptedRoots } from "./genre-unaccepted-roots";

vi.mock("@lib/grow-api-upstream-url", () => ({ getGrowApiUpstreamBaseUrl: () => "http://grow.test/v1/" }));

const row = {
  uuid: "11111111-1111-4111-8111-111111111111",
  name: "Pala",
  tmtId: "pala",
  wikidataId: "Q15724583",
  parent: null,
  createdOn: "2026-09-30T10:00:00Z",
  primaryParents: [],
  secondaryParents: [],
  classificationParents: [],
  classificationRoot: null,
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

describe("fetchUnacceptedRoots", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads an empty list", async () => {
    const fetchMock = respondWith([]);

    await expect(fetchUnacceptedRoots()).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledWith("http://grow.test/v1/genres/unaccepted-roots/", { cache: "no-store" });
  });

  it("keeps only the fields the review list reads, tolerating extra keys", async () => {
    respondWith([{ ...row, extra: 1 }]);

    await expect(fetchUnacceptedRoots()).resolves.toEqual([
      { uuid: row.uuid, name: "Pala", wikidataId: "Q15724583" },
    ]);
  });

  it("reads a null Wikidata ID", async () => {
    respondWith([{ ...row, wikidataId: null }]);

    await expect(fetchUnacceptedRoots()).resolves.toEqual([{ uuid: row.uuid, name: "Pala", wikidataId: null }]);
  });

  it("rejects a row that breaks the contract", async () => {
    respondWith([{ ...row, uuid: "not-a-uuid" }]);

    await expect(fetchUnacceptedRoots()).rejects.toThrow();
  });

  it("throws on an API error", async () => {
    respondWith({}, 500);

    await expect(fetchUnacceptedRoots()).rejects.toThrow("Failed to list unaccepted roots: 500");
  });
});
