import { describe, expect, it } from "vitest";
import { index } from "./test-regions";
import type { MapRegion } from "./types";
import {
  ancestry,
  selectedFillId,
  greyed,
  backdropColors,
  backdropFilter,
  buildStyle,
  cityRadius,
  depthColors,
  depthOf,
  describe as describeRegion,
  EMPTY_FILL,
  fillColorExpression,
  homeCenter,
  idFilter,
  inBand,
  boundsOf,
  regionBounds,
  supranationalZoneIds,
  WORLD_BOUNDS,
  zoneColor,
  zoneFilters,
} from "./regionMapLayers";
import { sunDirectionAt, sunLightPosition } from "./sun";

const SUN = sunDirectionAt(new Date("2024-11-03T12:00:00Z"));

const regions = new Map(index.regions.map((region) => [region.id, region]));
const france = regions.get("Q142")!;
const brittany = regions.get("Q12130")!;

describe("depthOf", () => {
  it("counts the steps from the world", () => {
    expect(depthOf(france, regions)).toBe(0);
    expect(depthOf(brittany, regions)).toBe(1);
  });

  it("fails on a parent missing from the index", () => {
    expect(() => depthOf({ ...brittany, parentId: "missing" }, regions)).toThrow();
  });
});

describe("depthColors", () => {
  it("compares regions with their peers of the same depth and greys out those without songs", () => {
    const colors = depthColors(regions);

    expect(colors.get("Q183")).toBe(EMPTY_FILL);
    // Brittany tops its own depth even though France has more songs.
    expect(colors.get("Q12130")).toBe(colors.get("Q142"));
    expect(colors.get("Q142")).toMatch(/^rgb\(/);
  });

  it("stops the most populated region at a medium blue", () => {
    expect(depthColors(regions).get("Q142")).toBe("rgb(33, 134, 185)");
  });

  it("tints a region without songs when one of its zones has some", () => {
    const zone = regions.get("Q236626")!;
    const covered = new Map(regions)
      .set(zone.id, { ...zone, songCount: 10 })
      .set("Q183", { ...regions.get("Q183")!, songCount: 0, zoneIds: [zone.id] });

    expect(depthColors(covered).get("Q183")).toMatch(/^rgb\(/);
    expect(depthColors(regions).get("Q183")).toBe(EMPTY_FILL);
  });

  it("tints a region without songs when an admin ancestor has some", () => {
    const empty = new Map(regions).set("Q12130", { ...brittany, songCount: 0 });

    expect(depthColors(empty).get("Q12130")).toMatch(/^rgb\(/);
    expect(depthColors(empty).get("Q12130")).not.toBe(EMPTY_FILL);
  });

  it("leaves zones out", () => {
    expect(depthColors(regions).has("Q236626")).toBe(false);
  });
});

describe("backdropColors", () => {
  it("gives the lightest tint to admin regions with songs only", () => {
    const backdrop = backdropColors(regions);

    expect(backdrop.get("Q142")).toMatch(/^rgb\(/);
    expect(backdrop.get("Q142")).not.toBe(depthColors(regions).get("Q142"));
    expect(backdrop.has("Q183")).toBe(false);
    expect(backdrop.has("Q236626")).toBe(false);
  });
});

describe("greyed", () => {
  it("keeps each colour's lightness and drops its hue", () => {
    const grey = greyed(new Map([["Q142", "#41b6c4"]])).get("Q142")!;
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(grey.slice(i, i + 2), 16));

    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(2);
    expect(r).toBeGreaterThan(100);
  });
});

describe("selectedFillId", () => {
  it("selects a country or subdivision even when it has no songs", () => {
    expect(selectedFillId({ ...france, songCount: 0 }, [])).toBe(france.id);
    expect(selectedFillId({ ...brittany, songCount: 0 }, [])).toBe(brittany.id);
  });

  it("does not fill zones, cities, unselected, hidden or unmapped regions", () => {
    expect(selectedFillId(regions.get("Q236626"), [])).toBeNull();
    expect(selectedFillId({ ...brittany, kind: "city" }, [])).toBeNull();
    expect(selectedFillId(undefined, [])).toBeNull();
    expect(selectedFillId(france, [france.id])).toBeNull();
    expect(selectedFillId({ ...france, boundaryStatus: "missing" }, [])).toBeNull();
  });
});

describe("zoneColor", () => {
  it("is null without a zone and colours a zone by its songs", () => {
    const zone = regions.get("Q236626")!;

    expect(zoneColor(null, regions)).toBeNull();
    expect(zoneColor(zone.id, new Map(regions).set(zone.id, { ...zone, songCount: 0 }))).toBe(
      backdropColors(regions).get("Q142"),
    );
    expect(zoneColor(zone.id, new Map(regions).set(zone.id, { ...zone, songCount: 5 }))).toMatch(/^rgb\(/);
  });
});

describe("homeCenter", () => {
  const withIso = new Map(regions).set("Q142", { ...france, isoCode: "FR", mainBbox: [-5, 42, 9, 51] });

  it("centres on the main box of the country with that ISO code", () => {
    expect(homeCenter("FR", withIso)).toEqual([2, 46.5]);
  });

  it("is null without a country, for an unknown code, or for a country without a boundary", () => {
    expect(homeCenter(null, withIso)).toBeNull();
    expect(homeCenter("ZZ", withIso)).toBeNull();
    const noBox = new Map(withIso).set("Q142", { ...france, isoCode: "FR", bbox: null, mainBbox: null, centroid: null });
    expect(homeCenter("FR", noBox)).toBeNull();
  });

  it("takes the short way round a box that crosses the antimeridian", () => {
    const fiji = new Map(withIso).set("Q142", { ...france, isoCode: "FJ", mainBbox: [177, -20, -178, -16] });
    expect(homeCenter("FJ", fiji)?.[0]).toBeCloseTo(179.5);
    const east = new Map(withIso).set("Q142", { ...france, isoCode: "FJ", mainBbox: [185, -20, 190, -16] });
    expect(homeCenter("FJ", east)?.[0]).toBeCloseTo(-172.5);
  });

  it("ignores a region that is not a country", () => {
    const region = new Map(withIso).set("Q142", { ...france, kind: "admin_unit" as const, isoCode: "FR" });
    expect(homeCenter("FR", region)).toBeNull();
  });
});

describe("regionBounds", () => {
  it("frames the whole world without a region", () => {
    expect(regionBounds(undefined, regions)).toEqual(WORLD_BOUNDS);
  });

  it("frames a region by its main bbox", () => {
    const [west, south, east, north] = france.mainBbox!;

    expect(regionBounds(france, regions)).toEqual([
      [west, south],
      [east, north],
    ]);
  });

  it("frames a zone by the union of its members", () => {
    const zone: MapRegion = { ...regions.get("Q236626")!, childIds: ["Q142", "Q183"], mainBbox: [-180, -90, 180, 90] };
    const germany: MapRegion = { ...regions.get("Q183")!, mainBbox: [6, 47, 15, 55] };
    const withMembers = new Map(regions).set("Q183", germany);

    expect(regionBounds(zone, withMembers)).toEqual([
      [-5, 42],
      [15, 55],
    ]);
  });

  it("frames a zone by the admin members reached through nested and overlapping zones", () => {
    const zone: MapRegion = { ...regions.get("Q236626")!, childIds: ["west", "east"], mainBbox: [-180, -90, 180, 90] };
    const west: MapRegion = { ...zone, id: "west", childIds: ["Q142", "east"] };
    const east: MapRegion = { ...zone, id: "east", childIds: ["Q142", "Q183"] };
    const germany: MapRegion = { ...regions.get("Q183")!, mainBbox: [6, 47, 15, 55] };
    const withMembers = new Map(regions).set("west", west).set("east", east).set("Q183", germany);

    expect(regionBounds(zone, withMembers)).toEqual([
      [-5, 42],
      [15, 55],
    ]);
  });
});

describe("boundsOf", () => {
  const at = (id: string, mainBbox: MapRegion["mainBbox"], boundaryStatus: MapRegion["boundaryStatus"] = "available"): MapRegion => ({
    ...france,
    id,
    kind: "country",
    mainBbox,
    boundaryStatus,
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

describe("ancestry", () => {
  it("lists the ancestors outermost first, without the world", () => {
    expect(ancestry(brittany, regions).map((region) => region.id)).toEqual(["Q142", "Q12130"]);
    expect(ancestry(france, regions).map((region) => region.id)).toEqual(["Q142"]);
  });
});

describe("fillColorExpression", () => {
  it("falls back to the empty fill when nothing is coloured", () => {
    expect(fillColorExpression(new Map())).toBe(EMPTY_FILL);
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
    expect(describeRegion(france)).toBe(`France · ${france.songCount} songs · ${france.genreCount} genres`);
  });
});

describe("buildStyle", () => {
  const style = (overrides: Partial<Parameters<typeof buildStyle>[0]> = {}) =>
    buildStyle({
      tilesetUrl: "https://tiles.example.com/regions/abc.pmtiles",
      glyphsUrl: "https://tiles.example.com/fonts/{fontstack}/{range}.pbf",
      zoneId: null,
      supranationalIds: [],
      selectedId: null,
      selectedFillId: null,
      colors: new Map([["Q12130", "#123456"]]),
      backdrop: new Map([["Q142", "#abcdef"]]),
      zoneFill: null,
      sun: SUN,
      nightMode: true,
      ...overrides,
    });
  const layer = (id: string, built = style()) =>
    built.layers.find((candidate) => candidate.id === id) as { filter?: unknown; paint?: unknown; layout?: unknown };

  it("lights the atmosphere from the sun in night mode", () => {
    const built = style();

    expect(built.light).toEqual({ anchor: "map", position: sunLightPosition(SUN) });
  });

  it("lights the atmosphere from the camera outside night mode, so no side of the globe is darker", () => {
    const built = style({ nightMode: false });

    expect(built.light).toEqual({ anchor: "viewport", position: [1, 0, 180] });
  });

  it("is a globe with an atmosphere, fed by one pmtiles vector source", () => {
    const built = style();

    expect(built.projection).toEqual({ type: "globe" });
    expect(built.sky).toBeDefined();
    expect(built.glyphs).toBe("https://tiles.example.com/fonts/{fontstack}/{range}.pbf");
    expect(built.sources).toEqual({
      tiles: {
        type: "vector",
        url: "pmtiles://https://tiles.example.com/regions/abc.pmtiles",
        maxzoom: 10,
        promoteId: { regions: "id", zones: "id" },
      },
    });
  });

  it("rounds the joins of every border and thins it at world scale", () => {
    for (const id of [
      "region-line",
      "disputed",
      "zone-line",
      "zone-supra-hover",
      "zone-supra-selected",
      "region-genre-line",
      "region-selected-line",
    ]) {
      expect(layer(id).layout).toMatchObject({ "line-join": "round", "line-cap": "round" });
    }
    expect((layer("region-selected-line").paint as Record<string, unknown>)["line-width"]).toEqual([
      "interpolate",
      ["linear"],
      ["zoom"],
      0,
      ["*", 0.5, 2],
      6,
      2,
    ]);
  });

  it("stacks the layers from the ocean up to the labels", () => {
    expect(style().layers.map((candidate) => candidate.id)).toEqual([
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

  it("puts a label above or below its point when its tile asks for it, centered otherwise", () => {
    expect(layer("region-labels").layout).toMatchObject({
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

  it("fills and labels a region inside its zoom band, with its colour", () => {
    expect(layer("region-fill").filter).toEqual(inBand);
    expect(layer("region-labels").filter).toEqual(inBand);
    expect(layer("zone-labels").filter).toEqual(inBand);
    expect(layer("region-fill").paint).toMatchObject({
      "fill-color": ["match", ["get", "id"], ["Q12130"], "#123456", EMPTY_FILL],
    });
  });

  it("paints what a split region's subdivisions leave uncovered with its colour, unless it is hidden", () => {
    expect(layer("region-remainder")).toMatchObject({
      "source-layer": "region_remainders",
      filter: inBand,
      paint: layer("region-fill").paint,
    });
    expect(layer("region-remainder", style({ hiddenIds: ["Q142"] })).filter).toEqual(
      layer("region-fill", style({ hiddenIds: ["Q142"] })).filter,
    );
  });

  it("backs a region zoomed past its band with the lightest tint, under its subdivisions", () => {
    expect(layer("region-backdrop").filter).toEqual(backdropFilter(new Map([["Q142", "#abcdef"]])));
    expect(backdropFilter(new Map([["Q142", "#abcdef"]]))).toEqual([
      "all",
      ["<=", ["get", "min_zoom"], ["zoom"]],
      ["!", inBand],
      ["in", ["get", "id"], ["literal", ["Q142"]]],
    ]);
    expect(layer("region-backdrop").paint).toMatchObject({
      "fill-color": ["match", ["get", "id"], ["Q142"], "#abcdef", EMPTY_FILL],
    });
  });

  it("keeps borders and click targets from a region's min_zoom on", () => {
    const byMinZoom = ["<=", ["get", "min_zoom"], ["zoom"]];

    expect(layer("region-line").filter).toEqual(byMinZoom);
    expect(layer("region-hit").filter).toEqual(byMinZoom);
    expect(layer("cities").filter).toEqual(byMinZoom);
  });

  it("outlines the selection at any zoom", () => {
    expect(layer("region-selected-line").filter).toEqual(idFilter(null));
    expect(layer("region-selected-line", style({ selectedId: "Q142" })).filter).toEqual(["==", ["get", "id"], "Q142"]);
    expect(layer("cities", style({ selectedId: "Q90" })).paint).toMatchObject({ "circle-radius": cityRadius("Q90") });
  });

  it("fills only the chosen zone and keeps it outlined out of its band", () => {
    expect(layer("zone-fill").filter).toEqual(zoneFilters(null, []).fill);
    const zone = zoneFilters("Q236626", []);
    expect(layer("zone-fill", style({ zoneId: "Q236626" })).filter).toEqual(zone.fill);
    expect(layer("zone-line", style({ zoneId: "Q236626" })).filter).toEqual(zone.line);
  });

  it("outlines a supranational zone in blue only while hovered or selected, and fills it in focus", () => {
    const supra = style({ zoneId: "Q4412", supranationalIds: ["Q4412"] });

    expect(layer("zone-supra-hover", supra).paint).toMatchObject({ "line-opacity": ["case", expect.anything(), 1, 0] });
    expect(layer("zone-supra-selected", supra).filter).toEqual(zoneFilters("Q4412", ["Q4412"]).supraSelected);
    expect(layer("zone-fill", supra).filter).toEqual(idFilter("Q4412"));
    expect(layer("zone-fill", style({ zoneFill: "#abcdef" })).paint).toEqual({ "fill-color": "#abcdef" });
  });

  it("treats a zone with a country member as supranational", () => {
    const zone = regions.get("Q236626")!;
    const withCountry = new Map(regions).set(zone.id, { ...zone, childIds: ["Q142"] });

    expect(supranationalZoneIds(withCountry)).toContain(zone.id);
    expect(supranationalZoneIds(new Map(regions).set(zone.id, { ...zone, childIds: [] }))).not.toContain(zone.id);
  });

  it("classifies a zone with a country reached through a subzone as supranational", () => {
    const zone = regions.get("Q236626")!;
    const subzone = { ...zone, id: "subzone", childIds: ["Q142"] };
    const withSubzone = new Map(regions).set(zone.id, { ...zone, childIds: [subzone.id] }).set(subzone.id, subzone);

    expect(supranationalZoneIds(withSubzone)).toEqual(expect.arrayContaining([zone.id, subzone.id]));
  });

  it("reveals cities and rivers from their Natural Earth min_zoom", () => {
    const byMinZoom = ["<=", ["get", "min_zoom"], ["zoom"]];

    expect(layer("places").filter).toEqual(byMinZoom);
    expect(layer("place-labels").filter).toEqual(byMinZoom);
    expect(layer("rivers").filter).toEqual(byMinZoom);
  });
});

describe("inBand", () => {
  it("draws a feature from its min_zoom up to, not including, its max_zoom, or forever without one", () => {
    expect(inBand).toEqual([
      "all",
      ["<=", ["get", "min_zoom"], ["zoom"]],
      ["any", ["!", ["has", "max_zoom"]], ["<", ["zoom"], ["get", "max_zoom"]]],
    ]);
  });
});
