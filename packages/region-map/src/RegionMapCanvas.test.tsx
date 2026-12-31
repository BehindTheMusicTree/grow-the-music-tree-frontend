import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { projectRegionMap } from "./projection";
import { snapshot, world } from "./test-regions";

type Handler = (event: unknown) => void;

const hoisted = vi.hoisted(() => {
  const state = { instances: [] as unknown[], failConstruction: false, setWorkerUrl: vi.fn(), addProtocol: vi.fn() };
  return state;
});

vi.mock("maplibre-gl/dist/maplibre-gl.css", () => ({}));
vi.mock("maplibre-gl", () => {
  class FakeMap {
    handlers = new Map<string, Handler[]>();
    calls: Record<string, unknown[][]> = {};
    canvas = { style: { cursor: "" } };
    removed = false;
    surfaceRadius = Infinity;
    rendered: unknown[] = [];
    center = { lng: 0, lat: 0 };
    zoom = 1;

    constructor(public options: unknown) {
      if (hoisted.failConstruction) throw new Error("WebGL unavailable");
      hoisted.instances.push(this);
    }
    private record(name: string, args: unknown[]) {
      (this.calls[name] ??= []).push(args);
    }
    on(type: string, ...rest: unknown[]) {
      const handler = rest[rest.length - 1] as Handler;
      const layers = rest.length === 2 ? ([] as string[]).concat(rest[0] as string | string[]) : [null];
      for (const layer of layers) {
        const key = layer === null ? type : `${type}:${layer}`;
        this.handlers.set(key, [...(this.handlers.get(key) ?? []), handler]);
      }
    }
    emit(key: string, event?: unknown) {
      for (const handler of this.handlers.get(key) ?? []) handler(event);
    }
    getCanvas() {
      return this.canvas;
    }
    setFilter(...args: unknown[]) {
      this.record("setFilter", args);
    }
    setPaintProperty(...args: unknown[]) {
      this.record("setPaintProperty", args);
    }
    setLayoutProperty(...args: unknown[]) {
      this.record("setLayoutProperty", args);
    }
    setFeatureState(...args: unknown[]) {
      this.record("setFeatureState", args);
    }
    removeFeatureState(...args: unknown[]) {
      this.record("removeFeatureState", args);
    }
    addLayer(...args: unknown[]) {
      this.record("addLayer", args);
    }
    setLight(...args: unknown[]) {
      this.record("setLight", args);
      this.record("order", ["setLight"]);
    }
    triggerRepaint() {
      this.record("triggerRepaint", []);
      this.record("order", ["triggerRepaint"]);
    }
    jumpTo(...args: unknown[]) {
      this.record("jumpTo", args);
    }
    fitBounds(...args: unknown[]) {
      this.record("fitBounds", args);
    }
    queryRenderedFeatures(...args: unknown[]) {
      this.record("queryRenderedFeatures", args);
      return this.rendered;
    }
    getCenter() {
      return this.center;
    }
    getZoom() {
      return this.zoom;
    }
    getMaxZoom() {
      return 10;
    }
    getMinZoom() {
      return 0;
    }
    zoomIn() {
      this.record("zoomIn", []);
    }
    zoomOut() {
      this.record("zoomOut", []);
    }
    // Screen point <-> "lngLat" round trip on a disk of `surfaceRadius` around the origin: a point
    // outside snaps to the disk's edge, like MapLibre snapping a point in space onto the globe.
    unproject([x, y]: [number, number]) {
      const distance = Math.hypot(x, y);
      const scale = distance > this.surfaceRadius ? this.surfaceRadius / distance : 1;
      return { lng: x * scale, lat: y * scale };
    }
    project(lngLat: [number, number] | { lng: number; lat: number }) {
      if (Array.isArray(lngLat)) return { x: 40, y: 60 };
      return { x: lngLat.lng, y: lngLat.lat };
    }
    remove() {
      this.removed = true;
    }
  }
  return { Map: FakeMap, setWorkerUrl: hoisted.setWorkerUrl, addProtocol: hoisted.addProtocol };
});

import RegionMapCanvas, { pickRegion } from "./RegionMapCanvas";
import { MOON_LAYER, NIGHT_LAYER, STARFIELD_LAYER, SUN_LAYER } from "./regionMapLayers";

type Fake = {
  options: Record<string, unknown>;
  calls: Record<string, unknown[][]>;
  canvas: { style: { cursor: string } };
  removed: boolean;
  surfaceRadius: number;
  rendered: unknown[];
  center: { lng: number; lat: number };
  zoom: number;
  emit: (key: string, event?: unknown) => void;
};
const fakeMap = (): Fake => hoisted.instances[hoisted.instances.length - 1] as Fake;

const projection = projectRegionMap(world, 2000);

type Props = React.ComponentProps<typeof RegionMapCanvas>;

const mount = (props: Partial<Props> = {}) => {
  const handlers = { onRegionClick: vi.fn(), onClearSelection: vi.fn(), onCameraChange: vi.fn(), onDrawn: vi.fn(), onWebglFailed: vi.fn() };
  const element = (overrides: Partial<Props>) => (
    <RegionMapCanvas
      tilesBaseUrl="https://tiles.example.com"
      nightMode={false}
      projection={projection}
      selectedId={null}
      zoneId={null}
      initialCamera={null}
      homeCenter={null}
      focus={null}
      highlightIds={[]}
      {...handlers}
      {...props}
      {...overrides}
    />
  );
  const view = render(element({}));
  return { ...handlers, ...view, rerender: (overrides: Partial<Props>) => view.rerender(element(overrides)) };
};

const SOURCE_LAYERS: Record<string, string> = { "zone-labels": "zone_labels", "region-labels": "region_labels" };
const feature = (layer: string, properties: Record<string, unknown>) => ({
  layer: { id: layer },
  sourceLayer: SOURCE_LAYERS[layer] ?? "regions",
  properties,
});

beforeEach(() => {
  hoisted.instances.length = 0;
  hoisted.failConstruction = false;
});
afterEach(cleanup);

describe("pickRegion", () => {
  const [region] = world.regions;
  const shared = projectRegionMap(
    snapshot([
        { ...region, id: "france", name: "France", drawingId: "france", parents: [{ id: "world", relation: "political" }] },
        { ...region, id: "metro", name: "Metro", kind: "subdivision", drawingId: "metro", parents: [{ id: "france", relation: "political" }] },
        { ...region, id: "europe", name: "Europe", kind: "macro_region", drawingId: "europe", parents: [{ id: "world", relation: "political" }] },
      ]),
    2000,
  );
  const metroFill = feature("region-fill", { id: "metro" }) as never;
  const label = (properties: Record<string, unknown>) => feature("region-labels", properties) as never;
  const picked = (features: never[]) => pickRegion(features, shared)?.id;

  it("picks a country label drawn below the deeper subdivision sharing its point", () => {
    expect(picked([label({ id: "france", label_anchor: "top" }), metroFill])).toBe("france");
  });

  it("picks the deepest region under any other label", () => {
    expect(picked([label({ id: "france" }), metroFill])).toBe("metro");
  });

  it("picks a zone label over a country label drawn below its point", () => {
    const zone = feature("zone-labels", { id: "europe" }) as never;
    expect(picked([label({ id: "france", label_anchor: "top" }), zone])).toBe("europe");
  });
});

describe("RegionMapCanvas", () => {
  it("builds the style from the tileset and opens on the world", () => {
    mount();
    const map = fakeMap();

    expect(map.options).toMatchObject({
      style: {
        sources: { tiles: { url: `pmtiles://https://tiles.example.com/regions/${world.tileset}.pmtiles` } },
        glyphs: "https://tiles.example.com/fonts/{fontstack}/{range}.pbf",
      },
      bounds: [
        [-180, -58],
        [180, 84],
      ],
    });
    expect(hoisted.addProtocol).toHaveBeenCalledWith("pmtiles", expect.any(Function));
  });

  describe("a change of year", () => {
    /** Q142 and its drawing until 1900, shared by two subdivisions; another country after. */
    const history = snapshot([
        { ...world.regions[0], id: "empire", name: "Empire", startYear: null, endYear: 1900, drawingId: "land" },
        { ...world.regions[0], id: "vassal", name: "Vassal", kind: "subdivision", endYear: 1900, drawingId: "land", parents: [{ id: "empire", relation: "political" }] },
        { ...world.regions[0], id: "kingdom", name: "Kingdom", startYear: 1900, drawingId: "crown" },
      ]);
    const at = (year: number) => projectRegionMap(history, year);
    const land = { features: [feature("region-fill", { id: "land" })], point: { x: 10, y: 20 } };
    const state = (hover: boolean) => [
      { source: "tiles", sourceLayer: "historical_regions", id: "land" },
      { hover },
    ];

    it("sets filters and visibility without rebuilding the map", async () => {
      const { rerender } = mount({ projection: at(1800) });
      const map = fakeMap();
      await act(() => map.emit("style.load"));

      rerender({ projection: at(2000) });

      expect(hoisted.instances).toHaveLength(1);
      expect(map.calls.setFilter.findLast(([layer]) => layer === "historical-region-fill")).toEqual([
        "historical-region-fill",
        ["==", ["get", "id"], ""],
      ]);
      expect(map.calls.setLayoutProperty).toContainEqual(["historical-region-fill", "visibility", "none"]);
    });

    it("resolves a shared drawing to its owner, for hover and click", async () => {
      const { onRegionClick } = mount({ projection: at(1800) });
      const map = fakeMap();
      await act(() => map.emit("style.load"));
      const event = { ...land, features: [{ ...land.features[0], sourceLayer: "historical_regions" }] };

      await act(() => map.emit("mousemove:historical-region-fill", event));
      map.emit("click:historical-region-fill", event);

      expect(map.calls.setFeatureState).toContainEqual(state(true));
      expect(screen.getByText(/^Empire · /)).toBeInTheDocument();
      expect(onRegionClick).toHaveBeenCalledWith(expect.objectContaining({ id: "empire" }));
    });

    it("clears the hover when its region ends", async () => {
      const { rerender } = mount({ projection: at(1800) });
      const map = fakeMap();
      await act(() => map.emit("style.load"));
      await act(() =>
        map.emit("mousemove:historical-region-fill", {
          ...land,
          features: [{ ...land.features[0], sourceLayer: "historical_regions" }],
        }),
      );

      rerender({ projection: at(2000) });

      expect(map.calls.setFeatureState.at(-1)).toEqual(state(false));
      expect(screen.queryByText(/^Empire · /)).toBeNull();
    });
  });

  it("adds the starfield on top, then the moon, the sun and the night shade, once the style has loaded, not before", async () => {
    mount();
    const map = fakeMap();
    expect(map.calls.addLayer).toBeUndefined();
    await act(() => map.emit("style.load"));
    expect(map.calls.addLayer).toHaveLength(4);
    const [layer, beforeId] = map.calls.addLayer[0] as [{ id: string; type: string }, unknown];
    expect(layer).toMatchObject({ id: STARFIELD_LAYER, type: "custom" });
    expect(beforeId).toBeUndefined();
    const [moon, moonBefore] = map.calls.addLayer[1] as [{ id: string; type: string }, unknown];
    expect(moon).toMatchObject({ id: MOON_LAYER, type: "custom" });
    expect(moonBefore).toBe(STARFIELD_LAYER);
    const [sun, sunBefore] = map.calls.addLayer[2] as [{ id: string; type: string }, unknown];
    expect(sun).toMatchObject({ id: SUN_LAYER, type: "custom" });
    expect(sunBefore).toBe(STARFIELD_LAYER);
    const [night, nightBefore] = map.calls.addLayer[3] as [{ id: string; type: string }, unknown];
    expect(night).toMatchObject({ id: NIGHT_LAYER, type: "custom" });
    expect(nightBefore).toBe(MOON_LAYER);
  });

  it("shows no map controls before the style has loaded", () => {
    mount();
    expect(screen.queryByRole("button", { name: "Zoom in" })).not.toBeInTheDocument();
  });

  it("zooms and fits the world from the controls, keeping the selection", async () => {
    mount({ selectedId: projection.rootIds[0] });
    const map = fakeMap();
    await act(() => map.emit("style.load"));

    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(map.calls.zoomIn).toHaveLength(1);
    expect(map.calls.zoomOut).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Fit to frame" }));
    expect(map.calls.fitBounds).toHaveLength(1);
    expect(map.calls.fitBounds[0][0]).toEqual([
      [-180, -58],
      [180, 84],
    ]);
  });

  it("disables zoom out at the minimum zoom and zoom in at the maximum", async () => {
    mount();
    const map = fakeMap();
    map.zoom = 0;
    await act(() => map.emit("style.load"));
    expect(screen.getByRole("button", { name: "Zoom out" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Zoom in" })).toBeEnabled();

    map.zoom = 10;
    await act(() => map.emit("zoom"));
    expect(screen.getByRole("button", { name: "Zoom in" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Zoom out" })).toBeEnabled();
  });

  it("opens on the given camera", () => {
    mount({ initialCamera: { lng: 2, lat: 46, zoom: 5 } });

    expect(fakeMap().options).toMatchObject({ center: [2, 46], zoom: 5 });
    expect(fakeMap().options).not.toHaveProperty("bounds");
  });

  it("keeps the world zoom but turns the globe to the home country", () => {
    mount({ homeCenter: [2, 46] });
    const map = fakeMap();

    expect(map.options).toMatchObject({
      bounds: [
        [-180, -58],
        [180, 84],
      ],
    });
    expect(map.calls.jumpTo).toEqual([[{ center: [2, 46] }]]);
  });

  it("ignores the home country when a camera or a focus opens the map", () => {
    mount({ homeCenter: [2, 46], initialCamera: { lng: 2, lat: 46, zoom: 5 } });
    expect(fakeMap().calls.jumpTo).toBeUndefined();

    mount({ homeCenter: [2, 46], focus: { ids: ["Q142"], seq: 0 } });
    expect(fakeMap().calls.jumpTo).toBeUndefined();
  });

  it("opens on the region of the focus present at mount, without flying to it again", async () => {
    mount({ focus: { ids: ["Q142"], seq: 0 } });
    const map = fakeMap();
    await act(() => map.emit("style.load"));

    expect(map.options).toMatchObject({
      bounds: [
        [-5, 42],
        [8, 51],
      ],
    });
    expect(map.calls.fitBounds).toBeUndefined();
  });

  it("flies to each new focus request, and to the world for a null id", async () => {
    const { rerender } = mount();
    const map = fakeMap();
    await act(() => map.emit("style.load"));

    rerender({ focus: { ids: ["Q142"], seq: 1 } });
    rerender({ focus: { ids: [], seq: 2 } });

    expect(map.calls.fitBounds.map(([bounds]) => bounds)).toEqual([
      [
        [-5, 42],
        [8, 51],
      ],
      [
        [-180, -58],
        [180, 84],
      ],
    ]);
    expect(hoisted.instances).toHaveLength(1);
  });

  it("pads the fit by the detail panel width", async () => {
    const host = document.createElement("div");
    const panel = document.createElement("aside");
    panel.setAttribute("data-detail-panel", "");
    panel.getBoundingClientRect = () => ({ left: 0, right: 300, top: 0, bottom: 600 }) as DOMRect;
    host.getBoundingClientRect = () => ({ left: 0, right: 1000, top: 0, bottom: 600 }) as DOMRect;
    document.body.append(host);
    const view = render(
      <RegionMapCanvas
        tilesBaseUrl="https://tiles.example.com"
        nightMode={false}
        projection={projection}
        selectedId={null}
        zoneId={null}
        initialCamera={null}
        homeCenter={null}
        focus={null}
        highlightIds={[]}
        onRegionClick={vi.fn()}
        onClearSelection={vi.fn()}
        onCameraChange={vi.fn()}
        onDrawn={vi.fn()}
        onWebglFailed={vi.fn()}
      />,
      { container: host }
    );
    host.append(panel);
    const map = fakeMap();
    await act(() => map.emit("style.load"));
    view.rerender(
      <RegionMapCanvas
        tilesBaseUrl="https://tiles.example.com"
        nightMode={false}
        projection={projection}
        selectedId={null}
        zoneId={null}
        initialCamera={null}
        homeCenter={null}
        focus={{ ids: ["Q142"], seq: 1 }}
        highlightIds={[]}
        onRegionClick={vi.fn()}
        onClearSelection={vi.fn()}
        onCameraChange={vi.fn()}
        onDrawn={vi.fn()}
        onWebglFailed={vi.fn()}
      />
    );

    expect(map.calls.fitBounds[0][1]).toMatchObject({ padding: { left: 324, right: 24, top: 24, bottom: 24 } });
    host.remove();
  });

  it("reports that the map is drawn once it is idle", async () => {
    const { onDrawn } = mount();
    expect(onDrawn).not.toHaveBeenCalled();
    await act(() => fakeMap().emit("idle"));
    expect(onDrawn).toHaveBeenCalled();
  });

  it("reports the camera once a move ends", () => {
    const { onCameraChange } = mount();
    const map = fakeMap();
    map.center = { lng: 2.5, lat: 46.1 };
    map.zoom = 5.25;

    map.emit("moveend");

    expect(onCameraChange).toHaveBeenCalledWith({ lng: 2.5, lat: 46.1, zoom: 5.25 });
  });

  it("recreates the map when the index points at another tileset", () => {
    const { rerender } = mount();
    const first = fakeMap();

    rerender({ projection: { ...projection, tileset: "e".repeat(64) } });

    expect(first.removed).toBe(true);
    expect(hoisted.instances).toHaveLength(2);
  });

  it("reports a click on a region and sets the cursor and tooltip on hover", async () => {
    const { onRegionClick } = mount();
    const map = fakeMap();
    await act(() => map.emit("style.load"));
    const event = { features: [feature("region-fill", { id: "Q142", depth: 0 })], point: { x: 10, y: 20 } };
    expect(map.canvas.style.cursor).toBe("default");

    await act(() => map.emit("mousemove:region-fill", event));
    expect(map.canvas.style.cursor).toBe("pointer");
    const tooltip = screen.getByText(/France · 120 songs/);
    expect(tooltip.style.left).toBe("22px");
    expect(tooltip.style.top).toBe("32px");

    await act(() => map.emit("mousemove:region-fill", { ...event, point: { x: 50, y: 60 } }));
    expect(screen.getByText(/France · 120 songs/)).toBe(tooltip);
    expect(tooltip.style.left).toBe("62px");
    expect(tooltip.style.top).toBe("72px");

    map.emit("click:region-fill", event);
    expect(onRegionClick).toHaveBeenCalledWith(expect.objectContaining({ id: "Q142" }));

    await act(() => map.emit("mouseleave:region-fill"));
    expect(map.canvas.style.cursor).toBe("default");
    expect(screen.queryByText(/France · 120 songs/)).toBeNull();
  });

  it("treats a region label like its fill: pointer cursor and click select", async () => {
    const { onRegionClick } = mount();
    const map = fakeMap();
    await act(() => map.emit("style.load"));
    const event = { features: [feature("region-fill", { id: "Q142", depth: 0 })], point: { x: 10, y: 20 } };

    await act(() => map.emit("mousemove:region-labels", event));
    expect(map.canvas.style.cursor).toBe("pointer");
    map.emit("click:region-labels", event);
    expect(onRegionClick).toHaveBeenCalledWith(expect.objectContaining({ id: "Q142" }));

    await act(() => map.emit("mouseleave:region-labels"));
    expect(map.canvas.style.cursor).toBe("default");
  });

  it("ignores a region MapLibre snaps to the horizon when the pointer is off the globe", async () => {
    const { onRegionClick } = mount();
    const map = fakeMap();
    await act(() => map.emit("style.load"));
    map.surfaceRadius = 100;
    const onGlobe = { features: [feature("region-fill", { id: "Q142", depth: 0 })], point: { x: 10, y: 20 } };
    const inSpace = { ...onGlobe, point: { x: 300, y: 20 } };

    await act(() => map.emit("mousemove:region-fill", onGlobe));
    expect(screen.getByText(/France · 120 songs/)).toBeInTheDocument();

    await act(() => map.emit("mousemove:region-fill", inSpace));
    expect(screen.queryByText(/France · 120 songs/)).toBeNull();
    expect(map.canvas.style.cursor).toBe("default");

    map.emit("click:region-fill", inSpace);
    expect(onRegionClick).not.toHaveBeenCalled();
  });

  it("clears the selection on a click that hits no region", async () => {
    const { onClearSelection } = mount();
    const map = fakeMap();
    await act(() => map.emit("style.load"));

    map.rendered = [];
    map.emit("click", { point: { x: 10, y: 20 } });
    expect(onClearSelection).toHaveBeenCalledTimes(1);

    map.rendered = [feature("region-fill", { id: "Q142", depth: 0 })];
    map.emit("click", { point: { x: 10, y: 20 } });
    expect(onClearSelection).toHaveBeenCalledTimes(1);
  });

  it("thickens a zone's outline while its label is hovered", async () => {
    mount();
    const map = fakeMap();
    await act(() => map.emit("style.load"));

    await act(() =>
      map.emit("mousemove:zone-labels", {
        features: [feature("zone-labels", { id: "Q236626" })],
        point: { x: 10, y: 20 },
      }),
    );

    expect(map.calls.setFeatureState).toContainEqual([
      { source: expect.any(String), sourceLayer: "zones", id: "Q236626" },
      { hover: true },
    ]);
  });

  it("points MapLibre at its worker bundle", () => {
    expect(hoisted.setWorkerUrl).toHaveBeenCalledWith(expect.stringContaining("maplibre-gl-worker.mjs"));
  });

  it("picks the deepest region under the pointer, so a subdivision wins over its country", async () => {
    const { onRegionClick } = mount();
    const map = fakeMap();
    await act(() => map.emit("style.load"));

    map.emit("click:region-hit", {
      features: [feature("region-hit", { id: "Q142", depth: 0 }), feature("region-hit", { id: "Q12130", depth: 1 })],
      point: { x: 10, y: 20 },
    });

    expect(onRegionClick).toHaveBeenCalledWith(expect.objectContaining({ id: "Q12130" }));
  });

  it("selects a zone through its label, over the regions it lies on", async () => {
    const { onRegionClick } = mount();
    const map = fakeMap();
    await act(() => map.emit("style.load"));

    map.emit("click:zone-labels", {
      features: [feature("region-fill", { id: "Q12130", depth: 1 }), feature("zone-labels", { id: "Q236626" })],
      point: { x: 10, y: 20 },
    });

    expect(onRegionClick).toHaveBeenCalledWith(expect.objectContaining({ id: "Q236626" }));
  });

  it("fills and outlines the selected region, restoring the palette on deselection", async () => {
    const { rerender } = mount();
    const map = fakeMap();
    await act(() => map.emit("style.load"));
    const fillPaint = () => map.calls.setPaintProperty.findLast(([layer, property]) =>
      layer === "region-fill" && property === "fill-color",
    );
    const originalPaint = fillPaint();
    expect(originalPaint).toBeDefined();
    expect(map.calls.setPaintProperty).toContainEqual(["region-remainder", "fill-color", originalPaint?.[2]]);

    rerender({ selectedId: "Q183" });

    expect(map.calls.setFilter).toContainEqual(["region-selected-fill", ["==", ["get", "id"], "Q183"]]);
    expect(map.calls.setFilter).toContainEqual(["region-selected-line", ["==", ["get", "id"], "Q183"]]);
    expect(fillPaint()).not.toEqual(originalPaint);
    expect(map.calls.setPaintProperty).toContainEqual([
      "cities",
      "circle-radius",
      ["case", ["==", ["get", "id"], ""], 6, 4],
    ]);

    rerender({ selectedId: null });

    expect(map.calls.setFilter.findLast(([layer]) => layer === "region-selected-fill"))
      .toEqual(["region-selected-fill", ["==", ["get", "id"], ""]]);
    expect(fillPaint()).toEqual(originalPaint);
  });

  it("paints the backdrop of regions with songs once loaded", async () => {
    mount();
    const map = fakeMap();
    await act(() => map.emit("style.load"));

    expect(map.calls.setFilter).toContainEqual(["region-backdrop", expect.arrayContaining(["all"])]);
    expect(map.calls.setPaintProperty).toContainEqual(["region-backdrop", "fill-color", expect.anything()]);
  });

  it("fills the selected zone and keeps it outlined", async () => {
    const { rerender } = mount();
    const map = fakeMap();
    await act(() => map.emit("style.load"));

    rerender({ zoneId: "Q236626" });

    expect(map.calls.setFilter).toContainEqual(["zone-fill", ["==", ["get", "id"], "Q236626"]]);
    expect(map.calls.setFilter).toContainEqual(["zone-line", expect.arrayContaining(["all"])]);
  });

  it("relights the atmosphere when night mode is toggled", async () => {
    const { rerender } = mount();
    const map = fakeMap();
    await act(() => map.emit("style.load"));
    expect(map.calls.setLight.at(-1)?.[0]).toMatchObject({ anchor: "viewport" });

    rerender({ nightMode: true });

    expect(map.calls.setLight.at(-1)?.[0]).toMatchObject({ anchor: "map" });
  });

  describe("sky tick", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("moves the light then repaints every 10 s once loaded, and stops on unmount", async () => {
      const { unmount } = mount({ nightMode: true });
      const map = fakeMap();
      await act(() => map.emit("style.load"));
      expect(map.calls.setLight).toHaveLength(1);
      map.calls.setLight.length = 0;
      map.calls.order.length = 0;

      act(() => {
        vi.advanceTimersByTime(10_000);
      });
      expect(map.calls.setLight).toHaveLength(1);
      expect(map.calls.setLight[0][0]).toMatchObject({ anchor: "map", position: [1, expect.any(Number), expect.any(Number)] });
      expect(map.calls.order).toEqual([["setLight"], ["triggerRepaint"]]);

      unmount();
      act(() => {
        vi.advanceTimersByTime(30_000);
      });
      expect(map.calls.setLight).toHaveLength(1);
    });
  });

  describe("WebGL context loss", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("adds the sky layers again in order once the restored style loads, with what changed meanwhile", async () => {
      const { rerender } = mount();
      const map = fakeMap();
      await act(() => map.emit("style.load"));
      await act(() => map.emit("webglcontextlost"));
      map.calls.addLayer.length = 0;
      map.calls.setLight.length = 0;
      map.calls.setFilter.length = 0;
      expect(screen.queryByRole("button", { name: "Zoom in" })).toBeNull();

      rerender({ nightMode: true, selectedId: "Q183" });
      act(() => {
        vi.advanceTimersByTime(30_000);
      });
      expect(map.calls.setLight).toHaveLength(0);
      expect(map.calls.setFilter).toHaveLength(0);

      await act(() => map.emit("style.load"));
      expect(map.calls.addLayer.map(([layer, before]) => [(layer as { id: string }).id, before])).toEqual([
        [STARFIELD_LAYER, undefined],
        [MOON_LAYER, STARFIELD_LAYER],
        [SUN_LAYER, STARFIELD_LAYER],
        [NIGHT_LAYER, MOON_LAYER],
      ]);
      expect(map.calls.setLight.at(-1)?.[0]).toMatchObject({ anchor: "map" });
      expect(map.calls.setFilter).toContainEqual(["region-selected-line", ["==", ["get", "id"], "Q183"]]);

      map.calls.setLight.length = 0;
      act(() => {
        vi.advanceTimersByTime(10_000);
      });
      expect(map.calls.setLight).toHaveLength(1);
    });

    it("drops the hover tooltip, whose feature state the restored map no longer holds", async () => {
      mount();
      const map = fakeMap();
      await act(() => map.emit("style.load"));
      await act(() => map.emit("mousemove:region-fill", { point: { x: 1, y: 1 }, features: [feature("region-fill", { id: "Q142" })] }));
      expect(screen.queryByText(/France/, { selector: "[data-tooltip]" })).not.toBeNull();

      await act(() => map.emit("webglcontextlost"));

      expect(screen.queryByText(/France/, { selector: "[data-tooltip]" })).toBeNull();
    });
  });

  it("destroys the map on unmount", () => {
    const { unmount } = mount();
    const map = fakeMap();

    unmount();

    expect(map.removed).toBe(true);
  });

  describe("accessible region list", () => {
    const showRendered = async (ids: string[]) => {
      const map = fakeMap();
      map.rendered = ids.map((id) => ({
        sourceLayer: id === "Q236626" ? "zone_labels" : "regions",
        properties: { id },
      }));
      await act(() => map.emit("idle"));
      return map;
    };

    it("lists the regions drawn on the map, once each and by name, pressing the selected one", async () => {
      mount({ selectedId: "Q183" });
      await showRendered(["Q183", "Q142", "Q142"]);

      const list = screen.getByRole("list", { name: "Regions on the map" });
      const buttons = within(list).getAllByRole("button");
      expect(buttons.map((button) => button.textContent)).toEqual(["France", "Germany"]);
      expect(buttons[0].getAttribute("aria-pressed")).toBe("false");
      expect(buttons[1].getAttribute("aria-pressed")).toBe("true");
    });

    it("asks the map for the remainder layer when listing what it draws", async () => {
      mount();
      const map = await showRendered(["Q142"]);

      expect(map.calls.queryRenderedFeatures?.at(-1)?.[0]).toEqual({ layers: expect.arrayContaining(["region-remainder"]) });
    });

    it("follows what the map draws as it moves", async () => {
      mount();
      await showRendered(["Q142"]);
      await showRendered(["Q12130", "Q236626"]);

      expect(screen.queryByRole("button", { name: /^France/ })).toBeNull();
      expect(screen.getByRole("button", { name: /^Brittany/ })).toBeTruthy();
      expect(screen.getByRole("button", { name: /^Celtic nations/ })).toBeTruthy();
    });

    it("reports a click on a list button", async () => {
      const { onRegionClick } = mount();
      await showRendered(["Q142"]);

      fireEvent.click(screen.getByRole("button", { name: /^France/ }));

      expect(onRegionClick).toHaveBeenCalledWith(expect.objectContaining({ id: "Q142" }));
    });

    it("shows the tooltip while a button has focus", async () => {
      mount();
      await showRendered(["Q142"]);
      const button = screen.getByRole("button", { name: /^France/ });

      await act(() => button.focus());
      expect(screen.queryByText(/France · 120 songs/, { selector: "[data-tooltip]" })).not.toBeNull();

      await act(() => button.blur());
      expect(screen.queryByText(/France · 120 songs/, { selector: "[data-tooltip]" })).toBeNull();
    });
  });

  it("reports a WebGL failure and offers the region hierarchy instead", () => {
    hoisted.failConstruction = true;

    const { onWebglFailed, onDrawn } = mount();

    expect(onWebglFailed).toHaveBeenCalledTimes(1);
    expect(onDrawn).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toMatch(/cannot be displayed/);
    expect(screen.getByRole("button", { name: /^France/ })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Brittany/ })).toHaveLength(2);
    expect(screen.getByText("Subdivisions of France")).toBeTruthy();
  });

  it("lists a region with several parents under each in that hierarchy", () => {
    hoisted.failConstruction = true;
    const shared = snapshot(world.regions.map((region) =>
        region.id === "Q12130"
          ? { ...region, parents: [{ id: "Q142", relation: "political" }, { id: "Q183", relation: "political" }] }
          : region,));

    mount({ projection: projectRegionMap(shared, 2000) });

    expect(screen.getAllByRole("button", { name: /^Brittany/ })).toHaveLength(2);
  });

  it("reaches the districts of a point city in that hierarchy", () => {
    hoisted.failConstruction = true;
    const [template] = world.regions;
    const place = (
      id: string,
      name: string,
      kind: typeof template.kind,
      parent: string,
      bbox: NonNullable<typeof template.bbox>,
    ) => ({
      ...template,
      id,
      name,
      kind,
      startYear: null,
      endYear: null,
      parents: [{ id: parent, relation: "political" as const }],
      drawingId: id,
      bbox,
      mainBbox: bbox,
      centroid: [0, 0] as [number, number],
    });
    const nested = snapshot([
        place("land", "Land", "country", "world", [0, 0, 1, 1]),
        place("town", "Town", "city", "land", [0, 0, 0, 0]),
        place("quarter", "Quarter", "district", "town", [0, 0, 1, 1]),
        place("hamlet", "Hamlet", "city", "land", [1, 1, 1, 1]),
      ]);

    const projection = projectRegionMap(nested, 2000);
    expect(projection.regions.get("land")?.drillable).toBe(true);
    expect(projection.regions.get("hamlet")?.drillable).toBe(false);
    mount({ projection });

    expect(screen.getByRole("button", { name: /^Quarter/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Town/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Hamlet/ })).toBeNull();
  });
});
