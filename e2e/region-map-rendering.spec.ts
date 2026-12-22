import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { expect, test, type Page } from "@playwright/test";
import type { GeoJSONSourceSpecification, StyleSpecification } from "maplibre-gl";
import {
  buildStyle,
  existingLayers,
  REGION_FILL_LAYER,
  REGION_HIT_LAYER,
  REGION_LABEL_LAYER,
  REGION_LINE_LAYER,
  REGION_SELECTED_FILL_LAYER,
  REGION_UNDERLAY_LAYER,
  selectedFillId,
  ZONE_LABEL_LAYER,
} from "@components/features/region-map/regionMapLayers";
import { projectRegionMap, type RegionMapProjection } from "@lib/region-map-projection";
import { RegionMapIndexSchema } from "../src/schemas/api/region-map";
import { graph, graphRegion, ids } from "./support/fixtures";

const regionLayers = [REGION_FILL_LAYER, REGION_LINE_LAYER, REGION_LABEL_LAYER, REGION_HIT_LAYER];

type Shape = { id: string; name?: string; lng: number; lat?: number; minZoom?: number; maxZoom?: number; halfSize?: number };
const country: Shape = { id: "FR", name: "France", lng: -2 };
const former: Shape = { id: ids.formerState, name: "Soviet Union", lng: 2 };
const zone: Shape = { id: "zone", name: "Cultural zone", lng: 0, lat: 1.6 };

const projected = (regions: ReturnType<typeof graphRegion>[], year: number) =>
  projectRegionMap(RegionMapIndexSchema.parse(graph(regions)), year);

const world = [
  graphRegion(country.id),
  graphRegion(former.id, { startYear: 1922, endYear: 1991 }),
  graphRegion(zone.id, { kind: "cultural_region" }),
];

function source(shapes: Shape[], polygons = false): GeoJSONSourceSpecification {
  return {
    type: "geojson",
    promoteId: "id",
    data: {
      type: "FeatureCollection",
      features: shapes.map(({ id, name = id, lng, lat = 0, minZoom = 0, maxZoom, halfSize = 1 }) => ({
        type: "Feature",
        properties: { id, name, min_zoom: minZoom, depth: 0, ...(maxZoom === undefined ? {} : { max_zoom: maxZoom }) },
        geometry: polygons ? {
          type: "Polygon",
          coordinates: [[
            [lng - halfSize, -halfSize], [lng + halfSize, -halfSize], [lng + halfSize, halfSize],
            [lng - halfSize, halfSize], [lng - halfSize, -halfSize],
          ]],
        } : { type: "Point", coordinates: [lng, lat] },
      })),
    },
  };
}

type StyleFixture = {
  projection: RegionMapProjection;
  current?: Shape[];
  historical?: Shape[];
  selectedId?: string | null;
  colors?: ReadonlyMap<string, string>;
};

/** The layer and its historical counterparts, those this projection's style has. */
const layersOf = (id: string, projection: RegionMapProjection) => existingLayers([id], projection.drawings);

function fixtureStyle({ projection, current = [country], historical = [former], selectedId = null, colors = new Map() }: StyleFixture): StyleSpecification {
  const style = buildStyle({
    projection,
    tilesetUrl: "unused",
    glyphsUrl: "unused",
    zoneId: null,
    selectedId,
    highlightIds: [],
    colors,
    backdrop: new Map(),
    sun: [1, 0, 0],
    nightMode: false,
  });
  const kept = [
    ...[...regionLayers, REGION_SELECTED_FILL_LAYER, ZONE_LABEL_LAYER].flatMap((id) => layersOf(id, projection)),
    REGION_UNDERLAY_LAYER,
  ];
  return {
    version: 8,
    projection: style.projection,
    sources: {
      regions: source(current, true),
      region_labels: source(current),
      zone_labels: source([zone]),
      historical_regions: source(historical, true),
      historical_region_labels: source(historical),
    },
    // Keep the production layer definitions; substitute local GeoJSON for the vector source layers.
    layers: style.layers.flatMap((layer) => {
      if (!("source-layer" in layer) || !layer["source-layer"] || !kept.includes(layer.id)) return [];
      const { "source-layer": source, ...rest } = layer;
      return [{ ...rest, source }];
    }),
  };
}

const testRendering = test.extend<{ fixtureUrl: string }>({
  fixtureUrl: async ({}, runWithFixtureUrl) => {
    const modules = new Map(["maplibre-gl.mjs", "maplibre-gl-shared.mjs", "maplibre-gl-worker.mjs"].map((file) =>
      [`/${file}`, readFileSync(require.resolve(`maplibre-gl/dist/${file}`))],
    ));
    // Chromium's module worker imports do not all go through Playwright routing.
    const server = createServer((request, response) => {
      const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
      if (path === "/") {
        response.writeHead(200, { "Content-Type": "text/html" });
        response.end("<!doctype html><div id='map' style='width:800px;height:500px'></div>");
        return;
      }
      const asset = modules.get(path);
      response.writeHead(asset ? 200 : 404, { "Content-Type": "text/javascript" });
      response.end(asset);
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Missing fixture server port");
      await runWithFixtureUrl(`http://127.0.0.1:${address.port}`);
    } finally {
      server.close();
      server.closeAllConnections();
    }
  },
});

testRendering("MapLibre renders and hit-tests only the countries of the projected year", async ({ fixtureUrl, page }) => {
  await page.goto(fixtureUrl);
  const present = projected(world, 2026);
  const past = projected(world, 1950);
  const cases = [present, past].map((projection) => ({
    style: JSON.stringify(fixtureStyle({ projection })),
    layers: [...regionLayers, ZONE_LABEL_LAYER].map((id) => [id, layersOf(id, projection)] as const),
  }));

  const results = await page.evaluate(async ({ moduleUrl, cases }) => {
    const { Map }: typeof import("maplibre-gl") = await import(moduleUrl);
    const collected = [];
    for (const { style, layers } of cases) {
      const map = new Map({ container: "map", style: JSON.parse(style), center: [0, 0], zoom: 4, interactive: false });
      try {
        const waitForRender = () => Promise.race([
          map.once("idle"),
          map.once("error").then(({ error }) => { throw error; }),
        ]);
        const renderedIds = () => Object.fromEntries(layers.map(([id, variants]) => [id, Array.from(new Set(
          map.queryRenderedFeatures({ layers: [...variants] }).map((feature) => String(feature.properties.id)),
        )).sort()]));
        await waitForRender();
        collected.push(renderedIds());
        const zoomed = waitForRender();
        map.jumpTo({ zoom: 6 });
        await zoomed;
        collected.push(renderedIds());
      } finally {
        map.remove();
      }
    }
    return collected;
  }, { moduleUrl: "/maplibre-gl.mjs", cases });

  const expected = (countries: string[]) => ({
    ...Object.fromEntries(regionLayers.map((layer) => [layer, countries])),
    [ZONE_LABEL_LAYER]: [zone.id],
  });
  const now = expected([country.id]);
  const then = expected([country.id, former.id].sort());
  expect(results).toEqual([now, now, then, then]);
});

/** The colour at `center` and the ids each listed layer renders there. */
async function sampleCenter(page: Page, style: StyleSpecification, center: [number, number], layers: Record<string, string[]>) {
  return page.evaluate(async ({ moduleUrl, styleJson, center, layers }) => {
    const { Map }: typeof import("maplibre-gl") = await import(moduleUrl);
    const map = new Map({
      container: "map", style: JSON.parse(styleJson), center, zoom: 4, interactive: false,
      canvasContextAttributes: { preserveDrawingBuffer: true },
    });
    try {
      await map.once("idle");
      const canvas = map.getCanvas();
      const copy = document.createElement("canvas");
      copy.width = canvas.width;
      copy.height = canvas.height;
      const context = copy.getContext("2d")!;
      context.drawImage(canvas, 0, 0);
      const color = Array.from(context.getImageData(copy.width / 2, copy.height / 2, 1, 1).data);
      const rendered = Object.fromEntries(Object.entries(layers).map(([name, variants]) =>
        [name, map.queryRenderedFeatures(map.project(center), { layers: variants }).map(({ properties }) => properties.id)],
      ));
      return { color, rendered };
    } finally {
      map.remove();
    }
  }, { moduleUrl: "/maplibre-gl.mjs", styleJson: JSON.stringify(style), center, layers });
}

const RED = "#ff0000";
const BLUE = "#0000ff";
const withoutLabels = (style: StyleSpecification) => ({ ...style, layers: style.layers.filter(({ type }) => type !== "symbol") });

testRendering("fills a historical region above the current fill, below it where subdivisions remain", async ({ fixtureUrl, page }) => {
  await page.goto(fixtureUrl);
  const at = (lng: number): Shape[] => [{ ...former, lng }];
  const center: [number, number] = [country.lng, 0];

  const above = projected([graphRegion(country.id), graphRegion(former.id, { startYear: 1922, endYear: 1991 })], 1950);
  const overCurrent = await sampleCenter(page, withoutLabels(fixtureStyle({
    projection: above, historical: at(country.lng), colors: new Map([[country.id, RED], [former.id, BLUE]]),
  })), center, {});
  expect(overCurrent.color).toEqual([0, 0, 255, 255]);

  const split = projected([
    graphRegion(country.id),
    graphRegion("sub", {
      kind: "subdivision",
      parents: [{ id: country.id, relation: "political" }, { id: former.id, relation: "political" }],
    }),
    graphRegion(former.id, { startYear: 1922, endYear: 1991 }),
  ], 1950);
  const underCurrent = await sampleCenter(page, withoutLabels(fixtureStyle({
    projection: split, current: [{ id: "sub", lng: country.lng }], historical: at(country.lng),
    colors: new Map([["sub", RED], [former.id, BLUE]]),
  })), center, {});
  expect(underCurrent.color).toEqual([255, 0, 0, 255]);
});

testRendering("renders a shared drawing once", async ({ fixtureUrl, page }) => {
  await page.goto(fixtureUrl);
  const kingdom = graphRegion("kingdom", { drawingId: country.id, startYear: 1600, endYear: 1800 });
  const projection = projected([graphRegion(country.id, { startYear: 1800 }), kingdom], 1700);

  const { rendered } = await sampleCenter(
    page,
    fixtureStyle({ projection, historical: [] }),
    [country.lng, 0.25],
    { fill: layersOf(REGION_FILL_LAYER, projection), label: layersOf(REGION_LABEL_LAYER, projection) },
  );

  expect(rendered).toEqual({ fill: [country.id], label: [country.id] });
});

testRendering("renders emerald over the selected country and its subdivisions at both zoom levels", async ({ fixtureUrl, page }) => {
  await page.goto(fixtureUrl);
  const polygons: Shape[] = [
    { ...country, maxZoom: 5 },
    { id: "subdivision", name: "Subdivision", lng: country.lng, minZoom: 5, halfSize: 0.5 },
  ];
  const projection = projected([
    graphRegion(country.id),
    graphRegion("subdivision", { kind: "subdivision", parents: [{ id: country.id, relation: "political" }] }),
  ], 2026);
  expect(selectedFillId(projection.regions.get(country.id))).not.toBeNull();
  const style = fixtureStyle({ projection, current: polygons, historical: [], selectedId: country.id });
  style.layers = style.layers.filter(({ id }) => id !== REGION_LABEL_LAYER && id !== ZONE_LABEL_LAYER);
  const samples = await page.evaluate(async ({ moduleUrl, styleJson, center, selectionLayer, baseLayer }) => {
    const { Map }: typeof import("maplibre-gl") = await import(moduleUrl);
    const style: StyleSpecification = JSON.parse(styleJson);
    const map = new Map({
      container: "map", style, center, zoom: 4, interactive: false,
      canvasContextAttributes: { preserveDrawingBuffer: true },
    });
    try {
      const sample = () => {
        const canvas = map.getCanvas();
        const copy = document.createElement("canvas");
        copy.width = canvas.width;
        copy.height = canvas.height;
        const context = copy.getContext("2d")!;
        context.drawImage(canvas, 0, 0);
        const pixel = context.getImageData(copy.width / 2, copy.height / 2, 1, 1);
        const baseIds = Array.from(new Set(map.queryRenderedFeatures(map.project(center), { layers: [baseLayer] })
          .map(({ properties }) => properties.id)));
        return { color: Array.from(pixel.data), baseIds };
      };
      await map.once("idle");
      const overview = sample();
      map.jumpTo({ zoom: 6 });
      await map.once("idle");
      const detail = sample();
      map.setFilter(selectionLayer, ["==", ["get", "id"], ""]);
      await map.once("idle");
      return { overview, detail, cleared: sample() };
    } finally {
      map.remove();
    }
  }, {
    moduleUrl: "/maplibre-gl.mjs",
    styleJson: JSON.stringify(style),
    center: [country.lng - 0.25, 0.25] as [number, number],
    selectionLayer: REGION_SELECTED_FILL_LAYER,
    baseLayer: REGION_FILL_LAYER,
  });

  const emerald = [16, 185, 129, 255];
  expect(samples.overview).toEqual({ color: emerald, baseIds: [country.id] });
  expect(samples.detail).toEqual({ color: emerald, baseIds: ["subdivision"] });
  expect(samples.cleared).toEqual({ color: [229, 231, 235, 255], baseIds: ["subdivision"] });
});
