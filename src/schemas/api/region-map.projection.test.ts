import { describe, expect, it } from "vitest";
import graph from "@schemas/api/region-map.v2.fixture.json";
import { RegionMapIndexSchema, type ParentRelation, type RegionKind } from "@schemas/api/region-map";
import { defaultYear, projectRegionMap } from "@behindthemusictree/region-map/projection";

const snapshot = RegionMapIndexSchema.parse(graph);

type Spec = { kind?: RegionKind; parents?: [string, ParentRelation][]; from?: number; to?: number; drawingId?: string | null };

/** A graph of regions described by their links only. */
function graphOf(specs: Record<string, Spec>) {
  return RegionMapIndexSchema.parse({
    ...graph,
    regions: Object.entries(specs).map(([id, spec]) => {
      const drawingId = spec.drawingId === undefined ? id : spec.drawingId;
      return {
        ...graph.regions[0],
        id,
        name: id,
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

const at = (year: number, source = snapshot) => projectRegionMap(source, year);
const parentsOf = (year: number, id: string, source = snapshot) =>
  at(year, source).regions.get(id)?.parents.map((parent) => parent.id);

describe("projectRegionMap on grow's shared fixture", () => {
  it.each([
    [1712, ["A", "C@1600", "M", "P", "Q", "R", "S", "V"]],
    [1713, ["A", "C@1713", "M", "P", "Q", "R", "S", "V"]],
    [2026, ["A", "M", "R", "S", "V"]],
  ])("keeps the regions active in %i", (year, ids) => {
    const projection = at(year);

    expect(Array.from(projection.regions.keys()).sort()).toEqual([...ids].sort());
    expect([...projection.rootIds].sort()).toEqual(["M", "R"]);
    expect(projection.regions.get("S")).toMatchObject({ depth: 0, drawingId: null });
    expect(projection.regions.get("S")!.parents.map((parent) => parent.id)).toEqual(["M", "R"]);
  });

  it("moves the subdivision and its city from one country to the other", () => {
    expect(parentsOf(1712, "C@1600")).toEqual(["A"]);
    expect(parentsOf(1712, "P")).toEqual(["C@1600"]);
    expect(at(1712).regions.get("A")!.childIds).toEqual(["C@1600"]);
    expect(at(1712).regions.get("V")!.childIds).toEqual([]);
    expect(at(1712).regions.get("C@1600")).toMatchObject({ depth: 1, zoneIds: ["M"], cityIds: ["P"] });
    expect(at(1712).regions.get("P")!.childIds).toEqual(["Q"]);

    expect(parentsOf(1713, "C@1713")).toEqual(["V"]);
    expect(parentsOf(1713, "P")).toEqual(["C@1713"]);
    expect(at(1713).regions.get("A")!.childIds).toEqual([]);
    expect(at(1713).regions.get("V")!.childIds).toEqual(["C@1713"]);
  });

  it("gives equal results when coming back to a year", () => {
    const first = at(1712);
    at(1713);

    expect(at(1712)).toEqual(first);
    expect(at(1712)).toBe(at(1712));
  });

  it("rejects a year outside the snapshot", () => {
    expect(() => at(1599)).toThrow();
    expect(() => at(2027)).toThrow();
  });

  it("clamps the default year at both ends", () => {
    expect(defaultYear(snapshot, new Date(1500, 5, 1))).toBe(1600);
    expect(defaultYear(snapshot, new Date(1800, 5, 1))).toBe(1800);
    expect(defaultYear(snapshot, new Date(2100, 5, 1))).toBe(2026);
  });
});

describe("activity and links", () => {
  it("excludes the end year and leaves a gap between lineage periods", () => {
    const source = graphOf({ A: { kind: "country", to: 1700 }, B: { kind: "country", from: 1800 } });

    expect(at(1699, source).regions.has("A")).toBe(true);
    expect(at(1700, source).regions.size).toBe(0);
    expect(at(1800, source).regions.has("B")).toBe(true);
  });

  it("takes the kind of the active period", () => {
    const source = graphOf({ A: { kind: "subdivision", to: 1700 }, B: { kind: "country", from: 1700 } });

    expect(at(1699, source).regions.get("A")!.kind).toBe("subdivision");
    expect(at(1700, source).regions.get("B")!.kind).toBe("country");
  });

  const europe = graphOf({
    europe: { kind: "macro_region" },
    france: { kind: "country", parents: [["europe", "cultural"]] },
    occitania: { kind: "cultural_region", parents: [["france", "cultural"]] },
    herault: { parents: [["occitania", "cultural"], ["france", "political"]] },
  });

  it("keeps the political parent beside a cultural one that reaches it (D2)", () => {
    expect(parentsOf(2026, "herault", europe)).toEqual(["france", "occitania"]);
    expect(at(2026, europe).regions.get("herault")!.depth).toBe(1);
  });

  it("drops a macro-region once the country is reached", () => {
    const source = graphOf({
      europe: { kind: "macro_region" },
      france: { kind: "country", parents: [["europe", "cultural"]] },
      brittany: { parents: [["france", "political"], ["europe", "cultural"]] },
    });

    expect(parentsOf(2026, "brittany", source)).toEqual(["france"]);
  });

  it("attaches to the higher parent only before the nearer one exists (D2)", () => {
    const source = graphOf({
      france: { kind: "country" },
      metro: { parents: [["france", "political"]], from: 1800 },
      brittany: { parents: [["metro", "political"], ["france", "political"]] },
    });

    expect(parentsOf(1799, "brittany", source)).toEqual(["france"]);
    expect(parentsOf(1800, "brittany", source)).toEqual(["metro"]);
    expect(at(1800, source).regions.get("brittany")!.depth).toBe(2);
  });

  it("gives a country and its administrative descendants' areas, but not the other way round", () => {
    const source = graphOf({
      celtic: { kind: "cultural_region" },
      uk: { kind: "country" },
      england: { parents: [["uk", "political"]] },
      kent: { parents: [["england", "political"]] },
      cornwall: { parents: [["england", "political"], ["celtic", "cultural"]] },
    });
    const zones = (id: string) => at(2026, source).regions.get(id)!.zoneIds;

    expect(zones("cornwall")).toEqual(["celtic"]);
    expect(zones("england")).toEqual(["celtic"]);
    expect(zones("uk")).toEqual(["celtic"]);
    expect(zones("kent")).toEqual([]);
  });

  it("follows nested and overlapping areas, and a membership that expires", () => {
    const source = graphOf({
      outer: { kind: "cultural_region" },
      inner: { kind: "cultural_region", parents: [["outer", "cultural"]] },
      other: { kind: "cultural_region" },
      empty: { kind: "cultural_region" },
      period: { kind: "cultural_region", to: 1900 },
      land: { kind: "country", parents: [["inner", "cultural"], ["other", "cultural"], ["period", "cultural"]] },
    });

    expect([...at(1800, source).regions.get("land")!.zoneIds].sort()).toEqual(["inner", "other", "outer", "period"]);
    expect([...at(1900, source).regions.get("land")!.zoneIds].sort()).toEqual(["inner", "other", "outer"]);
    expect(at(1900, source).regions.get("empty")).toMatchObject({ childIds: [], drillable: false });
  });

  it("puts a country and a subdivision under the same macro-region", () => {
    const source = graphOf({
      europe: { kind: "macro_region" },
      france: { kind: "country", parents: [["europe", "cultural"]] },
      lapland: { parents: [["europe", "cultural"]] },
    });

    expect(at(2026, source).regions.get("europe")!.childIds).toEqual(["france", "lapland"]);
  });

  it("keeps the kind of an area whose members all expire", () => {
    const source = graphOf({
      area: { kind: "cultural_region" },
      land: { kind: "country", parents: [["area", "cultural"]], to: 1900 },
    });

    expect(at(1899, source).regions.get("area")!.kind).toBe("cultural_region");
    expect(at(1900, source).regions.get("area")).toMatchObject({ kind: "cultural_region", childIds: [] });
  });

  it("rejects a cycle", () => {
    const source = graphOf({ a: { parents: [["b", "political"]] }, b: { parents: [["a", "political"]] } });

    expect(() => at(2026, source)).toThrow(/cycle/);
  });
});

describe("a city with an area", () => {
  const source = RegionMapIndexSchema.parse({
    ...graph,
    regions: [
      ["state", "subdivision", "world", [-80, 40, -71, 45]],
      ["new-york", "city", "state", [-74.3, 40.5, -73.7, 40.9]],
      ["brooklyn", "district", "new-york", [-74.05, 40.57, -73.83, 40.74]],
      ["albany", "city", "state", [-73.75, 42.65, -73.75, 42.65]],
    ].map(([id, kind, parent, bbox]) => ({
      ...graph.regions[0],
      id,
      kind,
      startYear: null,
      endYear: null,
      parents: [{ id: parent, relation: "political" }],
      drawingId: id,
      bbox,
      mainBbox: bbox,
      centroid: [-74, 40.7],
    })),
  });

  it("is a child like any administrative region, unlike a point city", () => {
    const { regions, drawings } = at(2026, source);

    expect(regions.get("state")).toMatchObject({ childIds: ["new-york"], cityIds: ["albany"], drillable: true });
    expect(regions.get("new-york")).toMatchObject({ childIds: ["brooklyn"], depth: 1, drillable: true });
    expect(drawings.owners.get("regions")!.get("new-york")).toBe("new-york");
    expect(drawings.owners.get("cities")).toEqual(new Map([["albany", "albany"]]));
  });
});
