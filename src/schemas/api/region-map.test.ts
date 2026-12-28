import { describe, it, expect } from "vitest";
import graph from "./region-map.v2.fixture.json";
import { RegionMapIndexSchema } from "./region-map";

const [a, c] = graph.regions;

const parse = (overrides: object) => RegionMapIndexSchema.safeParse({ ...graph, ...overrides });
const withRegion = (region: object) => parse({ regions: [{ ...a, parents: [], ...region }] });

describe("RegionMapIndexSchema", () => {
  it("reads the dated graph of grow's shared fixture", () => {
    const snapshot = RegionMapIndexSchema.parse(graph);

    expect(snapshot).toMatchObject({ buildYear: 2026, minYear: 1600, maxYear: 2026, tileset: graph.tileset });
    expect(snapshot.geography).toEqual(graph.sources.geography);
    expect(new Set(snapshot.regions.map((region) => region.kind))).toEqual(
      new Set(["macro_region", "country", "subdivision", "cultural_region", "district", "city"]),
    );
    expect(snapshot.regions.find((region) => region.id === "C@1600")).toMatchObject({
      startYear: 1600,
      endYear: 1713,
      parents: [{ id: "A", relation: "political" }],
      drawingId: "drawing-C@1600",
      mainBbox: c.bbox,
      boundaryStatus: "available",
    });
    expect(snapshot.regions.find((region) => region.id === "S")).toMatchObject({
      bbox: null,
      mainBbox: null,
      centroid: null,
      drawingId: null,
      boundaryStatus: "missing",
    });
  });

  it.each([
    ["an unknown kind", { kind: "zone" }],
    ["an unknown relation", { parents: [{ id: "world", relation: "member" }] }],
    ["an unknown parent", { parents: [{ id: "nowhere", relation: "political" }] }],
    ["a drawingId without coordinates", { bbox: null, centroid: null }],
    ["coordinates without a drawingId", { drawingId: null }],
    ["a centroid missing", { centroid: null }],
    ["a mainBbox on an undrawn region", { drawingId: null, bbox: null, centroid: null, mainBbox: [0, 0, 1, 1] }],
  ])("rejects %s", (_, region) => {
    expect(withRegion(region).success).toBe(false);
  });

  // A grow-api ahead of the pinned client may already send them; they are displayed by #638.
  it("ignores the historical outline fields", () => {
    const snapshot = parse({
      historicalTileset: "a".repeat(64),
      historicalAttribution: "Cliopatria",
      regions: graph.regions.map((region) => ({ ...region, outlinePeriods: [[1600, 1713]] })),
    });

    expect(snapshot.data).toEqual(RegionMapIndexSchema.parse(graph));
  });

  it("rejects a duplicate region id", () => {
    expect(parse({ regions: [...graph.regions, a] }).success).toBe(false);
  });

  it.each([1599, 2027])("rejects buildYear %i outside the selectable years", (buildYear) => {
    expect(parse({ buildYear }).success).toBe(false);
  });

  it("rejects a version 1 index and an archived one", () => {
    const region = {
      id: "Q142",
      name: "France",
      kind: "country",
      parentId: "world",
      childIds: [],
      zoneIds: [],
      bbox: [0, 0, 1, 1],
      centroid: [0, 0],
      overviewItemId: null,
      genres: [],
      songCount: 0,
      genreCount: 0,
    };
    const v1 = { regions: [region], tileset: graph.tileset, worldChildIds: ["Q142"], worldZoneIds: [] };

    expect(RegionMapIndexSchema.safeParse(v1).success).toBe(false);
    expect(RegionMapIndexSchema.safeParse({ ...v1, sources: graph.sources }).success).toBe(false);
  });
});
