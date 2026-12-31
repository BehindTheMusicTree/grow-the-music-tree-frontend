import { describe, expect, it } from "vitest";
import { projectRegionMap, type RegionMapProjection } from "./projection";
import { snapshot, world } from "./test-regions";
import type { MapRegion, ParentRelation, RegionKind } from "./types";
import {
  backdropColors,
  boundsOf,
  buildStyle,
  cityRadius,
  depthColors,
  describe as describeRegion,
  EMPTY_FILL,
  existingLayers,
  fillColorExpression,
  greyed,
  homeCenter,
  idFilter,
  inBand,
  regionBounds,
  selectedFillId,
  sourceDrawingLayer,
  supranationalIds,
  trailOf,
  WORLD_BOUNDS,
  zoneColor,
} from "./regionMapLayers";
import { sunDirectionAt, sunLightPosition } from "./sun";

const SUN = sunDirectionAt(new Date("2024-11-03T12:00:00Z"));
const byMinZoom = ["<=", ["get", "min_zoom"], ["zoom"]];
const oneOf = (...ids: string[]) => ["match", ["get", "id"], ids, true, false];
const noneOf = (...ids: string[]) => ["match", ["get", "id"], ids, false, true];

type Spec = {
  kind?: RegionKind;
  parents?: [string, ParentRelation][];
  from?: number;
  to?: number;
  drawingId?: string | null;
  songs?: number;
  name?: string;
};

function project(specs: Record<string, Spec>, year = 2000): RegionMapProjection {
  const [template] = world.regions;
  const graph = snapshot(
    Object.entries(specs).map(([id, spec]) => {
      const drawingId = spec.drawingId === undefined ? id : spec.drawingId;
      const bbox: MapRegion["bbox"] = drawingId === null ? null : spec.kind === "city" ? [0.5, 0.5, 0.5, 0.5] : [0, 0, 1, 1];
      return {
        ...template,
        id,
        name: spec.name ?? id,
        kind: spec.kind ?? "subdivision",
        startYear: spec.from ?? null,
        endYear: spec.to ?? null,
        parents: (spec.parents ?? [["world", "cultural"]]).map(([parent, relation]) => ({ id: parent, relation })),
        drawingId,
        bbox,
        mainBbox: bbox,
        centroid: drawingId === null ? null : [0.5, 0.5],
        songCount: spec.songs ?? 0,
        genreCount: 0,
      };
    }),
  );
  return projectRegionMap(graph, year);
}

const WORLD: Record<string, Spec> = {
  europe: { kind: "macro_region" },
  celtic: { kind: "cultural_region" },
  france: { kind: "country", parents: [["europe", "cultural"]], songs: 100 },
  germany: { kind: "country", parents: [["europe", "cultural"]] },
  brittany: { parents: [["france", "political"], ["celtic", "cultural"]], songs: 10 },
  paris: { kind: "city", parents: [["france", "political"]] },
};
const { regions } = project(WORLD);
const france = regions.get("france")!;
const brittany = regions.get("brittany")!;

describe("depthColors", () => {
  it("compares regions with their peers of the same depth and greys out those without songs", () => {
    const colors = depthColors(regions);

    expect(colors.get("germany")).toBe(EMPTY_FILL);
    // Brittany tops its own depth even though France has more songs.
    expect(colors.get("brittany")).toBe(colors.get("france"));
    expect(colors.get("france")).toBe("rgb(33, 134, 185)");
  });

  it("tints a region without songs when one of its zones has some", () => {
    const zone = regions.get("europe")!;
    const covered = new Map(regions).set(zone.id, { ...zone, songCount: 10 });

    expect(depthColors(covered).get("germany")).toMatch(/^rgb\(/);
  });

  it("tints a region without songs when a political ancestor has some", () => {
    const empty = new Map(regions).set("brittany", { ...brittany, songCount: 0 });

    expect(depthColors(empty).get("brittany")).toMatch(/^rgb\(/);
  });

  it("leaves areas and cities out", () => {
    expect(Array.from(depthColors(regions).keys()).sort()).toEqual(["brittany", "france", "germany"]);
  });
});

describe("backdropColors", () => {
  it("gives the lightest tint to admin regions with songs only", () => {
    const backdrop = backdropColors(regions);

    expect(Array.from(backdrop.keys()).sort()).toEqual(["brittany", "france"]);
    expect(backdrop.get("france")).not.toBe(depthColors(regions).get("france"));
  });
});

describe("greyed", () => {
  it("keeps each colour's lightness and drops its hue", () => {
    const grey = greyed(new Map([["a", "#41b6c4"]])).get("a")!;
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(grey.slice(i, i + 2), 16));

    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(2);
    expect(r).toBeGreaterThan(100);
  });
});

describe("selectedFillId", () => {
  it("selects the drawing of a country or subdivision even without songs", () => {
    expect(selectedFillId({ ...france, songCount: 0, drawingId: "d" })).toBe("d");
    expect(selectedFillId(brittany)).toBe("brittany");
  });

  it("does not fill areas, cities, unselected or undrawn regions", () => {
    expect(selectedFillId(regions.get("europe"))).toBeNull();
    expect(selectedFillId(regions.get("paris"))).toBeNull();
    expect(selectedFillId(undefined)).toBeNull();
    expect(selectedFillId({ ...france, drawingId: null })).toBeNull();
  });
});

describe("zoneColor", () => {
  it("is null without a zone and colours a zone by its songs", () => {
    const zone = regions.get("europe")!;

    expect(zoneColor(null, regions)).toBeNull();
    expect(zoneColor(zone.id, new Map(regions).set(zone.id, { ...zone, songCount: 0 }))).toBe(
      backdropColors(regions).get("france"),
    );
    expect(zoneColor(zone.id, new Map(regions).set(zone.id, { ...zone, songCount: 5 }))).toMatch(/^rgb\(/);
  });
});

describe("homeCenter", () => {
  const withIso = new Map(regions).set("france", { ...france, isoCode: "FR", mainBbox: [-5, 42, 9, 51] });

  it("centres on the main box of the country with that ISO code", () => {
    expect(homeCenter("FR", withIso)).toEqual([2, 46.5]);
  });

  it("is null without a country, for an unknown code, or for a country without a boundary", () => {
    expect(homeCenter(null, withIso)).toBeNull();
    expect(homeCenter("ZZ", withIso)).toBeNull();
    const noBox = new Map(withIso).set("france", { ...france, isoCode: "FR", bbox: null, mainBbox: null, centroid: null });
    expect(homeCenter("FR", noBox)).toBeNull();
  });

  it("takes the short way round a box that crosses the antimeridian", () => {
    const fiji = new Map(withIso).set("france", { ...france, isoCode: "FJ", mainBbox: [177, -20, -178, -16] });
    expect(homeCenter("FJ", fiji)?.[0]).toBeCloseTo(179.5);
    const east = new Map(withIso).set("france", { ...france, isoCode: "FJ", mainBbox: [185, -20, 190, -16] });
    expect(homeCenter("FJ", east)?.[0]).toBeCloseTo(-172.5);
  });

  it("ignores a region that is not a country", () => {
    const region = new Map(withIso).set("france", { ...france, kind: "subdivision" as const, isoCode: "FR" });
    expect(homeCenter("FR", region)).toBeNull();
  });
});

describe("regionBounds", () => {
  const europe = regions.get("europe")!;
  const member = (region: MapRegion, mainBbox: MapRegion["mainBbox"]) => ({ ...region, mainBbox });

  it("frames the whole world without a region", () => {
    expect(regionBounds(undefined, regions)).toEqual(WORLD_BOUNDS);
  });

  it("frames a region by its main bbox", () => {
    expect(regionBounds(member(france, [-5, 42, 9, 51]), regions)).toEqual([
      [-5, 42],
      [9, 51],
    ]);
  });

  it("frames a point city by the districts below it", () => {
    const town: MapRegion = {
      ...france, id: "town", kind: "city", bbox: [0, 0, 0, 0], mainBbox: [0, 0, 0, 0],
      childIds: [], cityIds: ["inner"], drillable: true,
    };
    const inner: MapRegion = { ...town, id: "inner", childIds: ["west", "east"], cityIds: [] };
    const west: MapRegion = { ...member(france, [-3, -1, 0, 1]), id: "west", kind: "district" };
    const east: MapRegion = { ...member(france, [0, -2, 4, 2]), id: "east", kind: "district" };
    const withDistricts = new Map([inner, west, east].map((region) => [region.id, region]));

    expect(regionBounds(town, withDistricts)).toEqual([[-3, -2], [4, 2]]);
  });

  it.each(["macro_region", "cultural_region"] as const)("frames a %s by the admin members reached through nested areas", (kind) => {
    const zone: MapRegion = { ...europe, kind, childIds: ["west", "east"], mainBbox: [-180, -90, 180, 90] };
    const west: MapRegion = { ...zone, id: "west", childIds: ["france", "east"] };
    const east: MapRegion = { ...zone, id: "east", childIds: ["france", "germany"] };
    const withMembers = new Map(regions)
      .set("west", west)
      .set("east", east)
      .set("france", member(france, [-5, 42, 9, 51]))
      .set("germany", member(regions.get("germany")!, [6, 47, 15, 55]));

    expect(regionBounds(zone, withMembers)).toEqual([
      [-5, 42],
      [15, 55],
    ]);
  });
});

describe("boundsOf", () => {
  const at = (id: string, mainBbox: MapRegion["mainBbox"]): MapRegion => ({
    ...france,
    id,
    kind: "country",
    mainBbox,
  });
  const none = new Map<string, MapRegion>();

  it("joins two disjoint boxes", () => {
    expect(boundsOf([at("a", [-5, 40, 8, 51]), at("b", [70, 20, 80, 30])], none)).toEqual([
      [-5, 20],
      [80, 51],
    ]);
  });

  it("takes the short way round the antimeridian", () => {
    const fiji = at("fj", [177, -20, -178, -12]);
    const samoa = at("ws", [-173, -14.1, -171, -13.4]);
    expect(boundsOf([fiji, samoa], none)).toEqual([
      [177, -20],
      [189, -12],
    ]);
  });

  it("covers the whole circle when the boxes surround the globe", () => {
    const [[west], [east]] = boundsOf([at("a", [-180, 0, 10, 10]), at("b", [100, 0, 180, 10]), at("c", [0, 0, 120, 10])], none) as [
      [number, number],
      [number, number],
    ];
    expect(east - west).toBeLessThanOrEqual(360);
    expect(west).toBe(-180);
  });

  it("ignores a region with no box and frames the world when none has one", () => {
    expect(boundsOf([at("a", null), at("b", [1, 2, 3, 4])], none)).toEqual([
      [1, 2],
      [3, 4],
    ]);
    expect(boundsOf([], none)).toEqual(WORLD_BOUNDS);
  });
});

describe("trailOf", () => {
  const shared = project({
    ...WORLD,
    normandy: { kind: "cultural_region" },
    mont: { parents: [["brittany", "political"], ["normandy", "cultural"]] },
  }).regions;
  const ids = (id: string, previous: string[] = []) => trailOf(shared.get(id)!, shared, previous).map((r) => r.id);

  it("climbs the preferred parents, outermost first, without the world", () => {
    expect(ids("france")).toEqual(["europe", "france"]);
    expect(ids("mont")).toEqual(["europe", "france", "brittany", "mont"]);
  });

  it("follows the path the user navigated", () => {
    expect(ids("mont", ["normandy"])).toEqual(["normandy", "mont"]);
    expect(ids("mont", ["celtic", "brittany"])).toEqual(["celtic", "brittany", "mont"]);
  });
});

describe("supranationalIds", () => {
  it("holds the macro-regions, whatever their members", () => {
    expect(supranationalIds(regions)).toEqual(["europe"]);
    expect(supranationalIds(project({ europe: { kind: "macro_region" } }).regions)).toEqual(["europe"]);
  });
});

describe("fillColorExpression", () => {
  it("falls back to the empty fill when nothing is coloured", () => {
    expect(fillColorExpression(new Map())).toBe(EMPTY_FILL);
  });

  it("matches drawing ids to colours", () => {
    expect(fillColorExpression(new Map([["d", "#123456"]]))).toEqual(["match", ["get", "id"], ["d"], "#123456", EMPTY_FILL]);
  });

  it("groups region ids by colour and leaves out the regions on the fallback", () => {
    const colors = new Map([
      ["Q142", "#123456"],
      ["Q30", EMPTY_FILL],
      ["Q145", "#123456"],
      ["Q183", "#abcdef"],
    ]);

    expect(fillColorExpression(colors)).toEqual([
      "match",
      ["get", "id"],
      ["Q142", "Q145"],
      "#123456",
      ["Q183"],
      "#abcdef",
      EMPTY_FILL,
    ]);
  });

  it("uses the empty fill when every region is on it", () => {
    expect(fillColorExpression(new Map([["Q142", EMPTY_FILL]]))).toBe(EMPTY_FILL);
  });
});

describe("describeRegion", () => {
  it("states the name and the counts", () => {
    expect(describeRegion(france)).toBe(`France · ${france.songCount} songs · ${france.genreCount} genres`.replace("France", "france"));
  });
});

describe("sourceDrawingLayer", () => {
  it("maps label source layers to their family", () => {
    expect(sourceDrawingLayer("region_labels")).toBe("regions");
    expect(sourceDrawingLayer("historical_zone_labels")).toBe("historical_zones");
    expect(sourceDrawingLayer("cities")).toBe("cities");
  });
});

type BuiltLayer = {
  filter?: unknown;
  paint?: Record<string, unknown>;
  layout?: Record<string, unknown>;
  "source-layer"?: string;
};

const style = (projection: RegionMapProjection, overrides: Partial<Parameters<typeof buildStyle>[0]> = {}) =>
  buildStyle({
    tilesetUrl: "https://tiles.example.com/regions/abc.pmtiles",
    glyphsUrl: "https://tiles.example.com/fonts/{fontstack}/{range}.pbf",
    projection,
    zoneId: null,
    selectedId: null,
    highlightIds: [],
    colors: depthColors(projection.regions),
    backdrop: backdropColors(projection.regions),
    sun: SUN,
    nightMode: true,
    ...overrides,
  });
const layer = (built: ReturnType<typeof buildStyle>, id: string) =>
  built.layers.find((candidate) => candidate.id === id) as unknown as BuiltLayer;
const layerIds = (built: ReturnType<typeof buildStyle>) => built.layers.map((candidate) => candidate.id);

describe("buildStyle at buildYear", () => {
  const projection = project(WORLD, 2026);
  const built = style(projection);

  it("declares no historical layer, stacked from the ocean up to the labels", () => {
    expect(layerIds(built)).toEqual([
      "ocean",
      "land",
      "lakes",
      "region-hit",
      "region-backdrop",
      "region-remainder",
      "region-fill",
      "region-selected-fill",
      "zone-fill",
      "rivers",
      "region-line",
      "disputed",
      "zone-line",
      "zone-supra-hover",
      "zone-supra-selected",
      "region-genre-line",
      "region-selected-line",
      "places",
      "place-labels",
      "cities",
      "city-labels",
      "zone-labels",
      "region-labels",
    ]);
  });

  it("is a lit globe fed by one pmtiles vector source", () => {
    expect(built.projection).toEqual({ type: "globe" });
    expect(built.sky).toBeDefined();
    expect(built.light).toEqual({ anchor: "map", position: sunLightPosition(SUN) });
    expect(built.sources).toEqual({
      tiles: {
        type: "vector",
        url: "pmtiles://https://tiles.example.com/regions/abc.pmtiles",
        maxzoom: 10,
        promoteId: { regions: "id", zones: "id" },
      },
    });
  });

  it("lights the atmosphere from the camera outside night mode, so no side of the globe is darker", () => {
    expect(style(projection, { nightMode: false }).light).toEqual({ anchor: "viewport", position: [1, 0, 180] });
  });

  it("keeps the plain zoom filters, tile depth and tile names", () => {
    expect(layer(built, "region-hit").filter).toEqual(byMinZoom);
    expect(layer(built, "region-line").filter).toEqual(byMinZoom);
    expect(layer(built, "cities").filter).toEqual(byMinZoom);
    expect(layer(built, "region-fill").filter).toEqual(inBand);
    expect(layer(built, "region-fill").layout).toMatchObject({ "fill-sort-key": ["get", "depth"] });
    expect(layer(built, "region-labels").layout).toMatchObject({ "text-field": ["get", "name"] });
    expect(layer(built, "zone-labels").filter).toEqual(inBand);
  });

  it("puts a label above or below its point when its tile asks for it, centered otherwise", () => {
    expect(layer(built, "region-labels").layout).toMatchObject({
      "text-anchor": ["coalesce", ["get", "label_anchor"], "center"],
      "text-offset": [
        "match",
        ["coalesce", ["get", "label_anchor"], "center"],
        "bottom",
        ["literal", [0, -0.3]],
        "top",
        ["literal", [0, 0.3]],
        ["literal", [0, 0]],
      ],
    });
  });

  it("rounds the joins of every border", () => {
    for (const id of ["region-line", "disputed", "zone-line", "zone-supra-hover", "region-selected-line"]) {
      expect(layer(built, id).layout).toMatchObject({ "line-join": "round", "line-cap": "round" });
    }
  });

  it("paints what a split region's subdivisions leave uncovered with its colour", () => {
    expect(layer(built, "region-remainder")).toMatchObject({
      "source-layer": "region_remainders",
      filter: inBand,
      layout: layer(built, "region-fill").layout,
      paint: layer(built, "region-fill").paint,
    });
    expect(sourceDrawingLayer("region_remainders")).toBe("regions");
  });

  it("backs a region zoomed past its band with the lightest tint", () => {
    expect(layer(built, "region-backdrop").filter).toEqual([
      "all",
      byMinZoom,
      ["!", inBand],
      oneOf("france", "brittany"),
    ]);
  });

  it("outlines, fills and grows the selection", () => {
    const selected = style(projection, { selectedId: "france" });
    expect(layer(selected, "region-selected-line").filter).toEqual(idFilter("france"));
    expect(layer(selected, "region-selected-fill").filter).toEqual(idFilter("france"));
    expect(layer(built, "region-selected-line").filter).toEqual(idFilter(null));
    expect(layer(style(projection, { selectedId: "paris" }), "cities").paint).toMatchObject({
      "circle-radius": cityRadius("paris"),
    });
  });

  it("fills the chosen zone and draws a macro-region's outline only while hovered or selected", () => {
    const europe = style(projection, { zoneId: "europe" });
    expect(layer(europe, "zone-fill").filter).toEqual(idFilter("europe"));
    expect(layer(europe, "zone-supra-hover").filter).toEqual(oneOf("europe"));
    expect(layer(europe, "zone-supra-selected").filter).toEqual(["all", idFilter("europe"), oneOf("europe")]);
    expect(layer(europe, "zone-line").filter).toEqual([
      "all",
      ["any", inBand, idFilter("europe")],
      ["!", oneOf("europe")],
    ]);
  });
});

describe("buildStyle away from buildYear", () => {
  const history: Record<string, Spec> = {
    empire: { kind: "country", to: 1900, songs: 3 },
    kingdom: { kind: "country", from: 1900 },
    province: { parents: [["empire", "political"], ["kingdom", "political"]], name: "province" },
    later: { kind: "country", from: 2000 },
    oldTown: { kind: "city", to: 1900, parents: [["empire", "political"]] },
  };
  const projection = project(history, 1800);
  const built = style(projection);

  it("declares the historical layers the tileset has, between the fills they stack with", () => {
    const ids = layerIds(built);
    expect(ids.indexOf("historical-region-underlay")).toBeLessThan(ids.indexOf("region-fill"));
    expect(ids.indexOf("historical-region-fill")).toBeGreaterThan(ids.indexOf("region-fill"));
    expect(ids).toEqual(expect.arrayContaining(["historical-region-labels", "historical-cities", "historical-city-labels"]));
    expect(ids).not.toContain("historical-zone-fill");
    expect(layer(built, "historical-region-fill")["source-layer"]).toBe("historical_regions");
    expect(layer(built, "historical-region-labels")["source-layer"]).toBe("historical_region_labels");
    expect((built.sources.tiles as { promoteId: unknown }).promoteId).toEqual({
      regions: "id",
      zones: "id",
      historical_regions: "id",
    });
  });

  it("hides the current drawings nobody owns this year", () => {
    expect(layer(built, "region-hit").filter).toEqual(["all", byMinZoom, noneOf("kingdom", "later")]);
  });

  it("puts a dissolved state over still existing subdivisions under the current fill", () => {
    expect(layer(built, "historical-region-underlay").filter).toEqual(["all", byMinZoom, oneOf("empire")]);
    expect(layer(built, "historical-region-fill").filter).toEqual(idFilter(null));
    expect(layer(built, "historical-region-hit").filter).toEqual(["all", byMinZoom, oneOf("empire")]);
    expect(layer(built, "historical-region-underlay").paint).toMatchObject({
      "fill-color": fillColorExpression(new Map([["empire", depthColors(projection.regions).get("empire")!]])),
    });
  });

  it("takes historical depths from the projection", () => {
    expect(layer(built, "historical-region-fill").layout).toMatchObject({
      "fill-sort-key": ["match", ["get", "id"], ["empire"], 0, 0],
    });
  });

  it("switches off the historical layers that show nothing", () => {
    expect(layer(built, "historical-cities").layout).toMatchObject({ visibility: "visible" });
    const now = style(project(history, 2026));
    expect(layer(now, "historical-cities").layout).toMatchObject({ visibility: "none" });
    expect(layer(now, "historical-region-fill").layout).toMatchObject({ visibility: "none" });
  });

  it("lists the historical variants of the layers to query", () => {
    expect(existingLayers(["region-fill", "zone-labels", "cities"], projection.drawings)).toEqual([
      "region-fill",
      "historical-region-fill",
      "zone-labels",
      "cities",
      "historical-cities",
    ]);
  });

  it("highlights and selects in the layer that holds the drawing", () => {
    const selected = style(projection, { selectedId: "empire", highlightIds: ["empire"] });
    expect(layer(selected, "historical-region-selected-line").filter).toEqual(idFilter("empire"));
    expect(layer(selected, "region-selected-line").filter).toEqual(idFilter(null));
    expect(layer(selected, "historical-region-genre-line").filter).toEqual(["in", ["get", "id"], ["literal", ["empire"]]]);
    expect(layer(selected, "region-genre-line").filter).toEqual(["in", ["get", "id"], ["literal", []]]);
  });

  it("keeps a region past its zoom band while its subdivisions do not exist, and renames a lent drawing", () => {
    const split = project(
      {
        a: { kind: "country" },
        child: { parents: [["a", "political"]], from: 2000 },
        old: { kind: "country", to: 1900, name: "Old name", drawingId: "a2" },
        a2: { kind: "country", from: 1900 },
      },
      1800,
    );
    const now = style(split, { backdrop: new Map([["a", "#abcdef"]]) });

    expect(layer(now, "region-fill").filter).toEqual([
      "all",
      ["any", inBand, ["all", byMinZoom, oneOf("a")]],
      noneOf("child"),
    ]);
    expect(layer(now, "region-remainder").filter).toEqual(layer(now, "region-fill").filter);
    expect(layer(now, "region-labels").layout).toMatchObject({
      "text-field": ["match", ["get", "id"], "a2", "Old name", ["get", "name"]],
    });
    expect(layer(now, "region-backdrop").filter).toEqual(["all", byMinZoom, ["!", inBand], idFilter(null)]);
  });
});

describe("inBand", () => {
  it("draws a feature from its min_zoom up to, not including, its max_zoom, or forever without one", () => {
    expect(inBand).toEqual([
      "all",
      byMinZoom,
      ["any", ["!", ["has", "max_zoom"]], ["<", ["zoom"], ["get", "max_zoom"]]],
    ]);
  });
});
