import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { expect, test, type Page } from "@playwright/test";
import type { GeoJSONSourceSpecification, StyleSpecification } from "maplibre-gl";
import regionIndex from "@schemas/api/region-map.current.fixture.json";
import {
  buildStyle,
  REGION_FILL_LAYER,
  REGION_HIT_LAYER,
  REGION_LABEL_LAYER,
  REGION_LINE_LAYER,
  REGION_REMAINDER_LAYER,
  REGION_SELECTED_FILL_LAYER,
  REGIONS_SOURCE_LAYER,
  ZONE_LABEL_LAYER,
} from "@behindthemusictree/region-map/layers";
import { installApi } from "./support/api";
import { ids, names } from "./support/fixtures";
import { installMapTiles } from "./support/map-tiles";
import { installYoutube } from "./support/youtube";

const regionLayers = [REGION_FILL_LAYER, REGION_LINE_LAYER, REGION_LABEL_LAYER, REGION_HIT_LAYER];
const country = { id: "FR", name: "France", lng: -2 };
const former = { id: ids.formerState, name: "Soviet Union", lng: 2 };
const zone = { id: "zone", name: "Cultural zone", lng: 0, lat: 1.6 };

type Fixture = typeof country & { lat?: number; minZoom?: number; maxZoom?: number; halfSize?: number; anchor?: "top" | "bottom" };

function source(entries: Fixture[], polygons = false): GeoJSONSourceSpecification {
  return {
    type: "geojson",
    promoteId: "id",
    data: {
      type: "FeatureCollection",
      features: entries.map(({ id, name, lng, lat = 0, minZoom = 0, maxZoom, halfSize = 1, anchor }) => ({
        type: "Feature",
        properties: {
          id, name, min_zoom: minZoom, depth: 0,
          ...(maxZoom === undefined ? {} : { max_zoom: maxZoom }),
          ...(anchor === undefined ? {} : { label_anchor: anchor }),
        },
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

function fixtureStyle(
  hiddenIds: string[],
  selectedFillId: string | null = null,
  polygons: Fixture[] = [country, former],
  colors: ReadonlyMap<string, string> = new Map(),
  remainders: Fixture[] = [],
): StyleSpecification {
  const { layers, projection } = buildStyle({
    hiddenIds,
    tilesetUrl: "unused",
    glyphsUrl: "unused",
    zoneId: null,
    supranationalIds: [],
    selectedId: null,
    selectedFillId,
    colors,
    backdrop: new Map(),
    zoneFill: null,
    sun: [1, 0, 0],
    nightMode: false,
  });
  return {
    version: 8,
    projection,
    sources: {
      [REGIONS_SOURCE_LAYER]: source(polygons, true),
      region_remainders: source(remainders, true),
      region_labels: source([country, former]),
      zone_labels: source([zone]),
    },
    // Keep the production layer definitions; substitute local GeoJSON for the vector source layers.
    layers: layers.flatMap((layer) => {
      if (!("source-layer" in layer) || !layer["source-layer"] || ![...regionLayers, REGION_REMAINDER_LAYER, REGION_SELECTED_FILL_LAYER, ZONE_LABEL_LAYER].includes(layer.id)) return [];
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

testRendering("MapLibre renders and hit-tests only present-day countries", async ({ fixtureUrl, page }) => {
  await page.goto(fixtureUrl);

  const results = await page.evaluate(async ({ moduleUrl, styles, layers }) => {
    const { Map }: typeof import("maplibre-gl") = await import(moduleUrl);
    const collected = [];
    for (const json of styles) {
      const style: StyleSpecification = JSON.parse(json);
      const map = new Map({ container: "map", style, center: [0, 0], zoom: 4, interactive: false });
      try {
        const waitForRender = () => Promise.race([
          map.once("idle"),
          map.once("error").then(({ error }) => { throw error; }),
        ]);
        const renderedIds = () => Object.fromEntries(layers.map((layer) => [layer, Array.from(new Set(
          map.queryRenderedFeatures({ layers: [layer] }).map((feature) => String(feature.properties.id)),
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
  }, {
    moduleUrl: "/maplibre-gl.mjs",
    styles: [fixtureStyle([]), fixtureStyle([former.id])].map((style) => JSON.stringify(style)),
    layers: [...regionLayers, ZONE_LABEL_LAYER],
  });

  const expected = (countries: string[]) => ({
    ...Object.fromEntries(regionLayers.map((layer) => [layer, countries])),
    [ZONE_LABEL_LAYER]: [zone.id],
  });
  const all = expected([country.id, former.id].sort());
  const present = expected([country.id]);
  expect(results).toEqual([all, all, present, present]);
});

testRendering("keeps a split country's colour where no subdivision covers it", async ({ fixtureUrl, page }) => {
  await page.goto(fixtureUrl);
  const subdivision = { id: "subdivision", name: "Subdivision", lng: country.lng - 0.5, minZoom: 5, halfSize: 0.5 };
  const style = fixtureStyle(
    [], null, [{ ...country, maxZoom: 5 }, subdivision], new Map([[country.id, "#123456"]]),
    [{ ...country, lng: country.lng + 0.5, minZoom: 5, halfSize: 0.5 }],
  );
  style.layers = style.layers.filter(({ id }) => id !== REGION_LABEL_LAYER && id !== ZONE_LABEL_LAYER);
  const sample = await page.evaluate(async ({ moduleUrl, styleJson, center, layer }) => {
    const { Map }: typeof import("maplibre-gl") = await import(moduleUrl);
    const style: StyleSpecification = JSON.parse(styleJson);
    const map = new Map({
      container: "map", style, center, zoom: 6, interactive: false,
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
      return {
        color: Array.from(context.getImageData(copy.width / 2, copy.height / 2, 1, 1).data),
        ids: Array.from(new Set(map.queryRenderedFeatures(map.project(center), { layers: [layer] })
          .map(({ properties }) => properties.id))),
      };
    } finally {
      map.remove();
    }
  }, {
    moduleUrl: "/maplibre-gl.mjs",
    styleJson: JSON.stringify(style),
    center: [country.lng + 0.5, 0] as [number, number],
    layer: REGION_REMAINDER_LAYER,
  });

  expect(sample).toEqual({ color: [18, 52, 86, 255], ids: [country.id] });
});

testRendering("renders emerald over the selected country and its subdivisions at both zoom levels", async ({ fixtureUrl, page }) => {
  await page.goto(fixtureUrl);
  const polygons = [
    { ...country, maxZoom: 5 },
    { id: "subdivision", name: "Subdivision", lng: country.lng, minZoom: 5, halfSize: 0.5 },
  ];
  const style = fixtureStyle([], country.id, polygons, new Map([[country.id, "#123456"], ["subdivision", "#123456"]]));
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
      const clearedDetail = sample();
      map.jumpTo({ zoom: 4 });
      await map.once("idle");
      return { overview, detail, clearedDetail, clearedOverview: sample() };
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
  const groupedColor = [18, 52, 86, 255];
  expect(samples.clearedDetail).toEqual({ color: groupedColor, baseIds: ["subdivision"] });
  expect(samples.clearedOverview).toEqual({ color: groupedColor, baseIds: [country.id] });
});

test("the app's map looks the same after the browser restores a lost WebGL context", async ({ page }) => {
  // SwiftShader draws the globe slowly.
  test.slow();
  const { unstubbed } = await installApi(page);
  await installMapTiles(page);
  // The Sun and Moon move with the clock.
  await page.clock.setFixedTime(new Date("2026-06-21T12:00:00Z"));
  await page.goto("/map");
  await expect(page.getByRole("button", { name: "Zoom in", exact: true })).toBeVisible({ timeout: 60_000 });
  const canvas = page.locator("canvas.maplibregl-canvas");
  let before = await canvas.screenshot();
  await expect
    .poll(async () => {
      const previous = before;
      before = await canvas.screenshot();
      return before.equals(previous);
    }, { message: "map drawn and still", intervals: [500] })
    .toBe(true);

  await canvas.evaluate(async (element: HTMLCanvasElement) => {
    const extension = element.getContext("webgl2")!.getExtension("WEBGL_lose_context")!;
    const next = (type: string) => new Promise((resolve) => element.addEventListener(type, resolve, { once: true }));
    const lost = next("webglcontextlost");
    extension.loseContext();
    await lost;
    // A context cannot be restored from within its own loss event.
    await new Promise((resolve) => setTimeout(resolve, 100));
    const restored = next("webglcontextrestored");
    extension.restoreContext();
    await restored;
  });

  await expect.poll(async () => (await canvas.screenshot()).equals(before), { message: "sky drawn again" }).toBe(true);
  expect(unstubbed, "API calls with no stub").toEqual([]);
});

const offerUrl = `https://tiles.example.org/regions/offers/${"a".repeat(64)}.zip`;
const osmUrl = "https://www.openstreetmap.org/copyright";
const odblUrl = "https://opendatacommons.org/licenses/odbl/1-0/";

const installOdblRegionMap = (page: Page) =>
  page.route(/\/api\/grow-proxy\/regions\/map\/?(?:\?.*)?$/, (route) => route.fulfill({ json: {
    ...regionIndex,
    sources: { geography: {
      notice: "Outlines are combined and simplified for vector tiles.",
      databaseLicense: { name: "ODbL-1.0", url: odblUrl },
      dataOffer: { url: offerUrl, version: regionIndex.tileset },
      credits: [
        ...regionIndex.sources.geography.credits,
        { credit: "© OpenStreetMap contributors", license: "ODbL-1.0", licenseUrl: osmUrl, sourceUrl: null, citation: null },
        { credit: "Easter Island Province via geoBoundaries", license: "ODbL-1.0", licenseUrl: osmUrl, sourceUrl: null, citation: null },
      ],
    } },
  } }));

async function expectCreditsOnOpeningThenInAbout(page: Page) {
  const osm = page.getByRole("link", { name: "© OpenStreetMap contributors" });
  const geoBoundaries = page.getByRole("link", { name: "geoBoundaries", exact: true });
  await expect(osm).toHaveAttribute("href", osmUrl);
  // Focus holds the label while its links are checked.
  await osm.focus();
  await osm.click({ trial: true });
  await expect(geoBoundaries).toHaveAttribute("href", "https://www.geoboundaries.org/");
  await geoBoundaries.click({ trial: true });
  await osm.blur();
  await page.mouse.move(0, 0);
  await expect(osm).toBeHidden({ timeout: 90_000 });

  await page.getByRole("link", { name: "About", exact: true }).click();
  const about = page.getByRole("complementary", { name: "TheMusicTree", exact: true });
  await expect(about.getByRole("heading", { name: "Map data" })).toBeAttached();
  const offer = about.getByRole("link", { name: "Download the ODbL region data" });
  await expect(offer).toHaveAttribute("href", offerUrl);
  await offer.click({ trial: true });
  const license = about.getByText(/^Database license:/).getByRole("link");
  await expect(license).toHaveAttribute("href", odblUrl);
  await license.click({ trial: true });
}

for (const mobile of [false, true]) {
  const device = mobile ? "mobile" : "desktop";
  test.describe(device, () => {
    test.use({ viewport: mobile ? { width: 390, height: 700 } : { width: 1440, height: 800 }, hasTouch: mobile, isMobile: mobile });

    test(`map credits show on opening, then stay in About on ${device}`, async ({ page }) => {
      // SwiftShader draws the globe slowly.
      test.setTimeout(240_000);
      await installApi(page);
      await installMapTiles(page);
      await installOdblRegionMap(page);
      await page.goto("/map");
      await expectCreditsOnOpeningThenInAbout(page);
    });
  });
}

test("map credits show above a player that is already open", async ({ page }) => {
  // SwiftShader draws the globe slowly.
  test.setTimeout(240_000);
  await installApi(page);
  await installMapTiles(page);
  await installYoutube(page);
  await installOdblRegionMap(page);
  await page.goto(`/?song=${ids.song}`);
  await page.getByRole("complementary", { name: names.song, exact: true }).getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByRole("region", { name: "Player controls" })).toBeVisible();
  await page.getByRole("link", { name: "Region map" }).click();
  await expectCreditsOnOpeningThenInAbout(page);
});

test("the map controls do not wait for the tileset and survive its failure", async ({ page }) => {
  // SwiftShader draws the globe slowly.
  test.slow();
  const { unstubbed } = await installApi(page);
  const tileset = "**/regions/*.pmtiles";
  let fail = () => {};
  const held = new Promise<void>((resolve) => {
    fail = resolve;
  });
  await page.route(tileset, async (route) => {
    await held;
    await route.fulfill({ status: 404 });
  });
  const requested = page.waitForRequest(tileset);
  await page.goto("/map");
  await requested;
  const zoomIn = page.getByRole("button", { name: "Zoom in", exact: true });
  await expect(zoomIn).toBeVisible({ timeout: 60_000 });
  // MapLibre logs a source error it has no listener for, once it has handled it.
  const failed = page.waitForEvent("console", (message) => message.text().includes("Bad response code: 404"));
  fail();
  await failed;
  await expect(zoomIn).toBeVisible();
  expect(unstubbed, "API calls with no stub").toEqual([]);
});

testRendering("draws both names of a shared label point, one above the other", async ({ fixtureUrl, page }) => {
  await page.goto(fixtureUrl);
  const style = fixtureStyle([]);
  style.sources.region_labels = source([
    { ...country, anchor: "top" },
    { id: "mainland", name: "metropolitan France", lng: country.lng, anchor: "bottom" },
  ]);
  const hits = await page.evaluate(async ({ moduleUrl, styleJson, center, layer }) => {
    const { Map }: typeof import("maplibre-gl") = await import(moduleUrl);
    const style: StyleSpecification = JSON.parse(styleJson);
    const map = new Map({ container: "map", style, center, zoom: 4, interactive: false });
    try {
      await Promise.race([map.once("idle"), map.once("error").then(({ error }) => { throw error; })]);
      const { x, y } = map.project(center);
      const at = (offset: number) => map.queryRenderedFeatures([x, y + offset], { layers: [layer] })
        .map(({ properties }) => String(properties.id));
      return { above: at(-10), below: at(10) };
    } finally {
      map.remove();
    }
  }, {
    moduleUrl: "/maplibre-gl.mjs",
    styleJson: JSON.stringify(style),
    center: [country.lng, 0] as [number, number],
    layer: REGION_LABEL_LAYER,
  });

  expect(hits).toEqual({ above: ["mainland"], below: [country.id] });
});
