import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { expect, test } from "@playwright/test";
import type { GeoJSONSourceSpecification, StyleSpecification } from "maplibre-gl";
import regionIndex from "@schemas/api/region-map.current.fixture.json";
import {
  buildStyle,
  REGION_FILL_LAYER,
  REGION_HIT_LAYER,
  REGION_LABEL_LAYER,
  REGION_LINE_LAYER,
  REGION_SELECTED_FILL_LAYER,
  REGIONS_SOURCE_LAYER,
  ZONE_LABEL_LAYER,
} from "@components/features/region-map/regionMapLayers";
import { installApi } from "./support/api";
import { ids, names } from "./support/fixtures";
import { installMapTiles } from "./support/map-tiles";
import { installYoutube } from "./support/youtube";

const regionLayers = [REGION_FILL_LAYER, REGION_LINE_LAYER, REGION_LABEL_LAYER, REGION_HIT_LAYER];
const country = { id: "FR", name: "France", lng: -2 };
const former = { id: ids.formerState, name: "Soviet Union", lng: 2 };
const zone = { id: "zone", name: "Cultural zone", lng: 0, lat: 1.6 };

type Fixture = typeof country & { lat?: number; minZoom?: number; maxZoom?: number; halfSize?: number };

function source(entries: Fixture[], polygons = false): GeoJSONSourceSpecification {
  return {
    type: "geojson",
    promoteId: "id",
    data: {
      type: "FeatureCollection",
      features: entries.map(({ id, name, lng, lat = 0, minZoom = 0, maxZoom, halfSize = 1 }) => ({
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

function fixtureStyle(hiddenIds: string[], selectedFillId: string | null = null, polygons = [country, former]): StyleSpecification {
  const { layers, projection } = buildStyle({
    hiddenIds,
    tilesetUrl: "unused",
    glyphsUrl: "unused",
    zoneId: null,
    supranationalIds: [],
    selectedId: null,
    selectedFillId,
    colors: new Map(),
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
      region_labels: source([country, former]),
      zone_labels: source([zone]),
    },
    // Keep the production layer definitions; substitute local GeoJSON for the vector source layers.
    layers: layers.flatMap((layer) => {
      if (!("source-layer" in layer) || !layer["source-layer"] || ![...regionLayers, REGION_SELECTED_FILL_LAYER, ZONE_LABEL_LAYER].includes(layer.id)) return [];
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

testRendering("renders emerald over the selected country and its subdivisions at both zoom levels", async ({ fixtureUrl, page }) => {
  await page.goto(fixtureUrl);
  const polygons = [
    { ...country, maxZoom: 5 },
    { id: "subdivision", name: "Subdivision", lng: country.lng, minZoom: 5, halfSize: 0.5 },
  ];
  const style = fixtureStyle([], country.id, polygons);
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

for (const mobile of [false, true]) {
  const device = mobile ? "mobile" : "desktop";
  test.describe(device, () => {
    test.use({ viewport: mobile ? { width: 390, height: 700 } : { width: 1440, height: 800 }, hasTouch: mobile, isMobile: mobile });

    test(`map credits and the data offer stay reachable with the player open on ${device}`, async ({ page }) => {
      // SwiftShader draws the globe slowly, and desktop checks the credits at three sizes.
      test.setTimeout(240_000);
      await installApi(page);
      await installMapTiles(page);
      await installYoutube(page);
      const version = regionIndex.tileset;
      const offerUrl = `https://tiles.example.org/regions/offers/${"a".repeat(64)}.zip`;
      const osmUrl = "https://www.openstreetmap.org/copyright";
      const odblUrl = "https://opendatacommons.org/licenses/odbl/1-0/";
      await page.route(/\/api\/grow-proxy\/regions\/map\/?(?:\?.*)?$/, (route) => route.fulfill({ json: {
        ...regionIndex,
        sources: { geography: {
          notice: "Outlines are combined and simplified for vector tiles.",
          databaseLicense: { name: "ODbL-1.0", url: odblUrl },
          dataOffer: { url: offerUrl, version },
          credits: [
            ...regionIndex.sources.geography.credits,
            { credit: "© OpenStreetMap contributors", license: "ODbL-1.0", licenseUrl: osmUrl, sourceUrl: null, citation: null },
            { credit: "Easter Island Province via geoBoundaries", license: "ODbL-1.0", licenseUrl: osmUrl, sourceUrl: null, citation: null },
          ],
        } },
      } }));
      await page.goto(`/map?region=Q30&song=${ids.song}`);
      await page.getByRole("complementary", { name: names.song, exact: true }).getByRole("button", { name: "Play", exact: true }).click();
      await expect(page.getByRole("region", { name: "Player controls" })).toBeVisible();

      const expectCreditsReachable = async () => {
        const osm = page.getByRole("link", { name: "© OpenStreetMap contributors" });
        await expect(osm).toHaveAttribute("href", osmUrl);
        await osm.click({ trial: true });
        const geoBoundaries = page.getByRole("link", { name: "geoBoundaries", exact: true });
        await expect(geoBoundaries).toHaveAttribute("href", "https://www.geoboundaries.org/");
        await geoBoundaries.click({ trial: true });
        const disclosure = page.getByRole("button", { name: "Map data" });
        await disclosure.click();
        const credits = page.getByRole("region", { name: "Map data credits" });
        await expect(credits.getByText(/Outlines are combined/)).toBeInViewport();
        expect((await credits.boundingBox())!.y).toBeGreaterThanOrEqual(0);
        if (!mobile) {
          // The floating nav pill and the zoom controls share the bottom strip.
          const button = (await disclosure.boundingBox())!;
          const nav = (await page.getByRole("navigation", { name: "Main navigation" }).boundingBox())!;
          expect(button.y + button.height).toBeLessThanOrEqual(nav.y);
        }
        const offer = credits.getByRole("link", { name: "Download the ODbL region data" });
        await expect(offer).toHaveAttribute("href", offerUrl);
        await offer.click({ trial: true });
        await expect(credits.getByRole("link", { name: "Natural Earth" })).toBeVisible();
        const license = credits.getByText(/^Database license:/).getByRole("link");
        await expect(license).toHaveAttribute("href", odblUrl);
        await license.click({ trial: true });
        await disclosure.click();
        await expect(credits).toBeHidden();
        if (!mobile) await page.getByRole("button", { name: "Zoom in" }).click({ trial: true });
      };

      await expectCreditsReachable();
      if (!mobile) {
        // The narrowest room between the detail panel and the zoom controls.
        await page.setViewportSize({ width: 768, height: 800 });
        await expectCreditsReachable();
        await page.setViewportSize({ width: 1440, height: 800 });
        await page.getByRole("button", { name: "Extend player panel" }).click();
        await expect(page.getByRole("button", { name: "Shrink player panel" })).toBeVisible();
        await expectCreditsReachable();
      }
    });
  });
}

test("the map's player scrolls to its controls on a short desktop window", async ({ page }) => {
  // SwiftShader draws the globe slowly.
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 500 });
  await installApi(page);
  await installMapTiles(page);
  await installYoutube(page);
  await page.goto(`/map?song=${ids.song}`);
  await page.getByRole("complementary", { name: names.song, exact: true }).getByRole("button", { name: "Play", exact: true }).click();
  const player = page.locator("#player-panel");
  const playPause = player.getByRole("button", { name: /^(Pause|Play)$/ });
  await expect(playPause).toBeVisible();
  await expect(playPause).not.toBeInViewport({ ratio: 1 });
  // A wheel scroll, because scripted scrolling also moves clipped (overflow hidden) boxes.
  await player.hover({ position: { x: 200, y: 20 } });
  await page.mouse.wheel(0, 500);
  await expect(playPause).toBeInViewport({ ratio: 1 });
  await playPause.click({ trial: true });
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
