import { describe, expect, it } from "vitest";
import graph from "@schemas/api/region-map.v2.fixture.json";
import { RegionMapIndexSchema, type ParentRelation, type RegionKind } from "@schemas/api/region-map";
import { drawingBase, drawingLayer } from "@behindthemusictree/region-map/drawings";
import { projectRegionMap } from "@behindthemusictree/region-map/projection";

type Spec = { kind?: RegionKind; parents?: [string, ParentRelation][]; from?: number; to?: number; drawingId?: string | null };

function graphOf(specs: Record<string, Spec>) {
  return RegionMapIndexSchema.parse({
    ...graph,
    regions: Object.entries(specs).map(([id, spec]) => {
      const drawingId = spec.drawingId === undefined ? id : spec.drawingId;
      return {
        ...graph.regions[0],
        id,
        name: id.toUpperCase(),
        kind: spec.kind ?? "subdivision",
        startYear: spec.from ?? null,
        endYear: spec.to ?? null,
        parents: (spec.parents ?? [["world", "cultural"]]).map(([parent, relation]) => ({ id: parent, relation })),
        drawingId,
        bbox: drawingId === null ? null : spec.kind === "city" ? [0.5, 0.5, 0.5, 0.5] : [0, 0, 1, 1],
        centroid: drawingId === null ? null : [0.5, 0.5],
      };
    }),
  });
}

const drawingsAt = (year: number, source: ReturnType<typeof graphOf>) => projectRegionMap(source, year).drawings;

describe("shared drawings", () => {
  it("shows the region the drawing is named after", () => {
    const source = graphOf({ a: { kind: "country" }, b: { kind: "country", drawingId: "a" } });

    expect(drawingsAt(2026, source).owners.get("regions")).toEqual(new Map([["a", "a"]]));
  });

  it("otherwise shows the highest region, then the first id", () => {
    const source = graphOf({
      top: { kind: "country" },
      low: { parents: [["top", "political"]], drawingId: "x" },
      z: { kind: "country", drawingId: "x" },
      y: { kind: "country", drawingId: "x" },
    });

    expect(drawingsAt(2026, source).owners.get("regions")!.get("x")).toBe("y");
  });

  it("keeps the zoom band when a region other than the owner has the subdivisions", () => {
    const source = graphOf({
      a: { kind: "country" },
      b: { kind: "country", drawingId: "a" },
      part: { parents: [["b", "political"]] },
    });

    expect(drawingsAt(2026, source).openBand).toEqual([]);
  });

  it("splits a region whose districts hang under a point city", () => {
    const source = graphOf({
      state: { kind: "country" },
      town: { kind: "city", parents: [["state", "political"]] },
      borough: { kind: "district", parents: [["town", "political"]] },
    });

    expect(Array.from(drawingBase(source.regions, projectRegionMap(source, 2026).regions).splitAtBuild)).toEqual(["state"]);
  });

  it("renames the drawing while its namesake is inactive", () => {
    const source = graphOf({ a: { kind: "country", from: 1800 }, b: { kind: "country", drawingId: "a" } });

    expect(drawingsAt(1700, source).names.get("regions")).toEqual(new Map([["a", "B"]]));
    expect(drawingsAt(2026, source).names.size).toBe(0);
  });
});

describe("a year other than buildYear", () => {
  const source = graphOf({
    country: { kind: "country" },
    today: { parents: [["country", "political"]], from: 1900 },
    former: { kind: "country", to: 1900 },
    oldCity: { kind: "city", parents: [["country", "political"]], to: 1900 },
  });

  it("is neutral at buildYear", () => {
    const drawings = drawingsAt(2026, source);

    expect(drawings.openBand).toEqual([]);
    expect(drawings.underlay).toEqual([]);
    expect(drawings.depths.size).toBe(0);
    expect(Object.values(drawings.hidden).flat()).toEqual([]);
  });

  it("puts a drawing unused at buildYear in the historical layer", () => {
    const drawings = drawingsAt(1800, source);

    expect(Array.from(drawings.layers).sort()).toEqual(["historical_cities", "historical_regions"]);
    expect(drawings.owners.get("historical_regions")).toEqual(new Map([["former", "former"]]));
    expect(drawingLayer(drawings, projectRegionMap(source, 1800).regions.get("former")!)).toBe("historical_regions");
    expect(drawings.depths.get("historical_regions")).toEqual(new Map([["former", 0]]));
    expect(drawings.hidden.regions).toEqual(["today"]);
  });

  it("declares no historical layer when every drawing is current", () => {
    expect(drawingsAt(2026, graphOf({ a: { kind: "country" } })).layers.size).toBe(0);
  });

  it("keeps a split region past its zoom band while its subdivisions do not exist", () => {
    expect(drawingsAt(1800, source).openBand).toEqual(["country"]);
  });

  it.each([
    ["an undrawn level", null],
    ["a level sharing the region's drawing", "country"],
  ])("follows subdivisions through %s", (_, levelDrawingId) => {
    const through = (from?: number) =>
      graphOf({
        country: { kind: "country" },
        level: { parents: [["country", "political"]], drawingId: levelDrawingId },
        part: { parents: [["level", "political"]], from },
      });

    expect(drawingsAt(1800, through(1900)).openBand).toEqual(["country"]);
    expect(drawingsAt(1800, through()).openBand).toEqual([]);
  });

  it("draws a dissolved state below the current subdivisions that still exist", () => {
    const union = graphOf({
      union: { kind: "country", to: 1900 },
      part: { parents: [["union", "political"], ["world", "cultural"]] },
    });

    expect(drawingsAt(1800, union).underlay).toEqual(["union"]);
    expect(drawingsAt(1800, union).depths.get("regions")).toEqual(new Map([["part", 1]]));
  });
});
