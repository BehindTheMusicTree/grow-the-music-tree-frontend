"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  addProtocol,
  Map as MapLibreMap,
  setWorkerUrl,
  type MapGeoJSONFeature,
  type MapLayerMouseEvent,
} from "maplibre-gl";
import { Protocol } from "pmtiles";
import { useHoverTooltip } from "@hooks/useHoverTooltip";
import { publicEnv } from "@lib/env";
import { drawingFamily, drawingLayer, type DrawingLayer } from "@lib/region-map-drawings";
import type { RegionMapProjection } from "@lib/region-map-projection";
import type { Region } from "@schemas/api/region-map";
import {
  backdropColors,
  boundsOf,
  buildStyle,
  CITY_LABEL_LAYER,
  CITY_LAYER,
  colorUpdates,
  depthColors,
  describe,
  existingLayers,
  greyed,
  highlightUpdates,
  MAX_ZOOM,
  MOON_LAYER,
  REGION_FILL_LAYER,
  REGION_HIT_LAYER,
  REGION_LABEL_LAYER,
  selectedFillId,
  selectionUpdates,
  sourceDrawingLayer,
  atmosphereLight,
  STARFIELD_LAYER,
  TILES_SOURCE,
  yearUpdates,
  ZONE_LABEL_LAYER,
  zoneUpdates,
  type LayerUpdates,
} from "./regionMapLayers";
import { containerFitPadding } from "./panelInset";
import { RegionMapControls } from "./RegionMapControls";
import { createMoonLayer } from "./moonLayer";
import { createNightLayer, type NightState } from "./nightLayer";
import { useNightMode } from "@contexts/NightModeProvider";
import { createStarfieldLayer } from "./starfieldLayer";
import { createSunLayer } from "./sunLayer";
import { sunDirectionAt, type Sky } from "./sun";
import type { Camera } from "./useRegionMapUrlState";

/** Asks the map to fly to a region, or to the world when `id` is null; `seq` makes a repeated request a new one. */
/** The regions to frame; none frames the world. */
export type FocusRequest = { ids: readonly string[]; seq: number };

type Props = {
  /** The regions of the year shown; only a new tileset rebuilds the map. */
  projection: RegionMapProjection;
  selectedId: string | null;
  zoneId: string | null;
  /** Where the map opens; without it the map opens on the region of `focus`, or the world. */
  initialCamera: Camera | null;
  /** Where the world view opens when there is neither a camera nor a focus: the visitor's country, if known. */
  homeCenter: [number, number] | null;
  /** Each new `seq` flies to a region; the request present at mount frames the opening view instead. */
  focus: FocusRequest | null;
  /** Regions outlined for the selected genre. */
  highlightIds: readonly string[];
  onRegionClick: (region: Region) => void;
  onClearSelection: () => void;
  onCameraChange: (camera: Camera) => void;
  /** The map finished drawing; called again after each later change. */
  onDrawn: () => void;
  /** The browser refused WebGL, so the map is replaced by the region hierarchy and never draws. */
  onWebglFailed: () => void;
};

const TOOLTIP_OFFSET = 12;
const ON_GLOBE_TOLERANCE_PX = 1;
const FIT_PADDING = 24;
/** The Sun moves 0.04° per tick: invisible jumps, and little repaint work. */
const SKY_TICK_MS = 10_000;
const TILES_BASE_URL = publicEnv.NEXT_PUBLIC_TILES_BASE_URL;
/** The polygon carrying a region's hover state; point cities and undrawn regions have none. */
type HoverTarget = { regionId: string; source: string; sourceLayer: DrawingLayer; id: string };

function hoverTarget({ drawings }: RegionMapProjection, region: Region): HoverTarget | null {
  const sourceLayer = drawingFamily(region) === "cities" ? null : drawingLayer(drawings, region);
  return sourceLayer && { regionId: region.id, source: TILES_SOURCE, sourceLayer, id: region.drawingId! };
}

function setHoverState(map: MapLibreMap, { source, sourceLayer, id }: HoverTarget, hover: boolean) {
  map.setFeatureState({ source, sourceLayer, id }, { hover });
}

/** MapLibre types property names per layer kind; `LayerUpdates` holds them as plain strings. */
type PropertySetters = Record<"setPaintProperty" | "setLayoutProperty", (layer: string, name: string, value: unknown) => void>;

function applyUpdates(map: MapLibreMap, updates: LayerUpdates) {
  const setters = map as unknown as PropertySetters;
  for (const [layer, { filter, paint, layout }] of Object.entries(updates)) {
    if (filter) map.setFilter(layer, filter);
    for (const [name, value] of Object.entries(paint ?? {})) setters.setPaintProperty(layer, name, value);
    for (const [name, value] of Object.entries(layout ?? {})) setters.setLayoutProperty(layer, name, value);
  }
}

addProtocol("pmtiles", new Protocol().tile);

// MapLibre 6 locates its worker from `import.meta.url`, which a bundler rewrites, so the worker must be emitted explicitly.
setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);

// A label can overflow its region onto the sea: it must hover and select like the fill.
const HIT_LAYERS = [
  REGION_HIT_LAYER,
  REGION_FILL_LAYER,
  REGION_LABEL_LAYER,
  ZONE_LABEL_LAYER,
  CITY_LAYER,
  CITY_LABEL_LAYER,
];
// A zone or city is only reachable through its label or dot, drawn over the regions it lies on.
const POINT_FAMILIES = new Set(["zones", "cities"]);
const LISTED_LAYERS = [REGION_FILL_LAYER, ZONE_LABEL_LAYER, CITY_LAYER];

type PickedFeature = Pick<MapGeoJSONFeature, "properties" | "sourceLayer" | "layer">;

/** The region a tile feature shows this year: its drawing's owner. */
function regionOf({ regions, drawings }: RegionMapProjection, { properties, sourceLayer }: PickedFeature) {
  if (sourceLayer === undefined || typeof properties.id !== "string") return undefined;
  const id = drawings.owners.get(sourceDrawingLayer(sourceLayer))?.get(properties.id);
  return id === undefined ? undefined : regions.get(id);
}

/**
 * The region under the pointer: a zone or city first, then a country label drawn below the subdivision repeating it
 * (that subdivision's fill is deeper and lies under it), else the deepest region, the one drawn on top.
 */
export function pickRegion(features: readonly PickedFeature[], projection: RegionMapProjection): Region | undefined {
  let deepest: Region | undefined;
  let labelled: Region | undefined;
  for (const feature of features) {
    const region = regionOf(projection, feature);
    if (!region) continue;
    if (POINT_FAMILIES.has(drawingFamily(region))) return region;
    if (feature.layer.id === REGION_LABEL_LAYER && feature.properties.label_anchor === "top") labelled ??= region;
    if (!deepest || region.depth > deepest.depth) deepest = region;
  }
  return labelled ?? deepest;
}

const byName = (a: Region, b: Region) => a.name.localeCompare(b.name);

export default function RegionMapCanvas({
  projection,
  selectedId,
  zoneId,
  initialCamera,
  focus,
  highlightIds,
  homeCenter,
  onRegionClick,
  onClearSelection,
  onCameraChange,
  onDrawn,
  onWebglFailed,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const { tileset, regions, rootIds, drawings } = projection;
  const projectionRef = useRef(projection);
  const onClickRef = useRef(onRegionClick);
  const onClearRef = useRef(onClearSelection);
  const onCameraRef = useRef(onCameraChange);
  const onDrawnRef = useRef(onDrawn);
  const onWebglFailedRef = useRef(onWebglFailed);
  const initialRef = useRef({ initialCamera, selectedId, zoneId, focus, homeCenter });
  const focusSeqRef = useRef(focus?.seq);
  const hoveredRef = useRef<HoverTarget | null>(null);
  const { nightMode } = useNightMode();
  const nightRef = useRef<NightState>({ enabled: nightMode });
  useEffect(() => {
    nightRef.current.enabled = nightMode;
    mapRef.current?.triggerRepaint();
  }, [nightMode]);
  const [ready, setReady] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const [zoomLimits, setZoomLimits] = useState({ canZoomIn: true, canZoomOut: true });
  /** `<source layer> <drawing id>` of the features on screen, resolved to the year's regions at render. */
  const [visible, setVisible] = useState<readonly string[]>([]);
  const { text: tooltipText, ref: tooltipRef, show: showTooltip, hide: hideTooltip } = useHoverTooltip();

  useEffect(() => {
    projectionRef.current = projection;
    onClickRef.current = onRegionClick;
    onClearRef.current = onClearSelection;
    onCameraRef.current = onCameraChange;
    onDrawnRef.current = onDrawn;
    onWebglFailedRef.current = onWebglFailed;
  });

  const depth = useMemo(() => depthColors(regions), [regions]);
  const selected = selectedId === null ? undefined : regions.get(selectedId);
  const dimmed =
    selectedFillId(selected) !== null ||
    (selected !== undefined && drawingFamily(selected) === "zones" && selected.boundaryStatus !== "missing");
  const colors = useMemo(() => (dimmed ? greyed(depth) : depth), [dimmed, depth]);
  const colorsRef = useRef(colors);
  colorsRef.current = colors;
  const lit = useMemo(() => backdropColors(regions), [regions]);
  const backdrop = useMemo(() => (dimmed ? greyed(lit) : lit), [dimmed, lit]);
  const backdropRef = useRef(backdrop);
  backdropRef.current = backdrop;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const {
      initialCamera: camera,
      selectedId: initialSelected,
      zoneId: initialZone,
      focus: initialFocus,
      homeCenter: initialHome,
    } = initialRef.current;
    const initial = projectionRef.current;
    const opening = (initialFocus?.ids ?? []).flatMap((id) => initial.regions.get(id) ?? []);
    let skyTimer: ReturnType<typeof setInterval> | undefined;
    const sky: Sky = { sun: sunDirectionAt(new Date()) };
    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container,
        style: buildStyle({
          tilesetUrl: `${TILES_BASE_URL}/regions/${tileset}.pmtiles`,
          glyphsUrl: `${TILES_BASE_URL}/fonts/{fontstack}/{range}.pbf`,
          projection: initial,
          zoneId: initialZone,
          selectedId: initialSelected,
          highlightIds: [],
          colors: colorsRef.current,
          backdrop: backdropRef.current,
          sun: sky.sun,
          nightMode: nightRef.current.enabled,
        }),
        ...(camera
          ? { center: [camera.lng, camera.lat] as [number, number], zoom: camera.zoom }
          : {
              bounds: boundsOf(opening, initial.regions),
              fitBoundsOptions: { padding: containerFitPadding(FIT_PADDING, container), maxZoom: MAX_ZOOM },
            }),
        maxZoom: MAX_ZOOM,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        attributionControl: false,
      });
    } catch {
      onWebglFailedRef.current();
      setWebglFailed(true);
      return;
    }
    mapRef.current = map;
    // Same zoom as the world bounds, only turned.
    if (!camera && opening.length === 0 && initialHome) map.jumpTo({ center: initialHome });
    // Overrides MapLibre's grab/grabbing container cursor: background shows the arrow, regions the pointer.
    map.getCanvas().style.cursor = "default";

    // Which style layers exist depends on the tileset only.
    const hitLayers = existingLayers(HIT_LAYERS, initial.drawings);
    const listedLayers = existingLayers(LISTED_LAYERS, initial.drawings);
    const setHover = (region: Region | null) => {
      const next = region && hoverTarget(projectionRef.current, region);
      const current = hoveredRef.current;
      if (current?.regionId === next?.regionId) return;
      if (current) setHoverState(map, current, false);
      if (next) setHoverState(map, next, true);
      hoveredRef.current = next;
    };
    const isOnGlobe = (point: { x: number; y: number }) => {
      const back = map.project(map.unproject([point.x, point.y]));
      return Math.hypot(back.x - point.x, back.y - point.y) <= ON_GLOBE_TOLERANCE_PX;
    };
    const regionAt = (event: MapLayerMouseEvent) => {
      // On the globe, MapLibre snaps a point in space to the nearest point of the sphere, so the
      // layer events report the region on the horizon all along the ray out to the viewport edge.
      // Such a point does not round-trip through unproject/project back onto itself.
      if (!isOnGlobe(event.point)) return undefined;
      return pickRegion(event.features ?? [], projectionRef.current);
    };
    const clearHover = () => {
      setHover(null);
      map.getCanvas().style.cursor = "default";
      hideTooltip();
    };
    const listVisible = () => {
      const keys = new Set<string>();
      for (const { properties, sourceLayer } of map.queryRenderedFeatures({ layers: listedLayers })) {
        if (sourceLayer && typeof properties.id === "string") keys.add(`${sourceDrawingLayer(sourceLayer)} ${properties.id}`);
      }
      const next = Array.from(keys).sort();
      setVisible((current) => (current.join("\n") === next.join("\n") ? current : next));
    };

    // Not "load", which fires once: after a lost WebGL context MapLibre reloads the style without its custom layers.
    map.on("style.load", () => {
      // The sky timer stops while the context is lost.
      sky.sun = sunDirectionAt(new Date());
      // Ready first: a failing decorative layer must not leave the region styling and selection disabled.
      setReady(true);
      syncZoomLimits();
      // Topmost: drawn last of the layers, before MapLibre's atmosphere glow.
      map.addLayer(createStarfieldLayer());
      // Just before the stars: all draw "under" the frame, so the Moon and the Sun must go first to hide the stars
      // behind them. Order: Moon, Sun, stars.
      map.addLayer(createMoonLayer(sky), STARFIELD_LAYER);
      map.addLayer(createSunLayer(sky), STARFIELD_LAYER);
      // Over every map layer, under the Moon: darkens the side of the globe facing away from the Sun.
      map.addLayer(createNightLayer(sky, nightRef.current), MOON_LAYER);
      skyTimer = setInterval(() => {
        sky.sun = sunDirectionAt(new Date());
        map.setLight(atmosphereLight(sky.sun, nightRef.current.enabled));
        map.triggerRepaint();
      }, SKY_TICK_MS);
    });
    map.on("webglcontextlost", () => {
      // MapLibre has no style until the restore: `setLight` would create an empty one and setters drop their calls.
      // Turning ready off also makes the effects apply the current props again once the style is back.
      clearInterval(skyTimer);
      setReady(false);
      // Feature state is not part of the restored style.
      hoveredRef.current = null;
      map.getCanvas().style.cursor = "default";
      hideTooltip();
    });
    const syncZoomLimits = () => {
      const zoom = map.getZoom();
      const next = { canZoomIn: zoom < map.getMaxZoom(), canZoomOut: zoom > map.getMinZoom() };
      setZoomLimits((current) =>
        current.canZoomIn === next.canZoomIn && current.canZoomOut === next.canZoomOut ? current : next,
      );
    };
    map.on("zoom", syncZoomLimits);
    map.on("idle", listVisible);
    map.on("idle", () => onDrawnRef.current());
    map.on("moveend", () => {
      const { lng, lat } = map.getCenter();
      onCameraRef.current({ lng, lat, zoom: map.getZoom() });
    });
    map.on("click", hitLayers, (event) => {
      const region = regionAt(event);
      if (region) onClickRef.current(region);
    });
    // Layer handlers only fire over a feature: a click on the ocean or off the globe clears the selection.
    map.on("click", (event) => {
      const features = map.queryRenderedFeatures(event.point, { layers: hitLayers });
      if (!isOnGlobe(event.point) || features.length === 0) onClearRef.current();
    });
    map.on("mousemove", hitLayers, (event) => {
      const region = regionAt(event);
      if (!region) {
        clearHover();
        return;
      }
      setHover(region);
      map.getCanvas().style.cursor = "pointer";
      showTooltip(event.point.x + TOOLTIP_OFFSET, event.point.y + TOOLTIP_OFFSET, describe(region));
    });
    map.on("mouseleave", hitLayers, clearHover);

    return () => {
      clearInterval(skyTimer);
      map.remove();
      mapRef.current = null;
      hoveredRef.current = null;
      setReady(false);
    };
  }, [tileset, showTooltip, hideTooltip]);

  useEffect(() => {
    const map = mapRef.current;
    if (ready && map) applyUpdates(map, yearUpdates(drawings));
  }, [ready, drawings]);

  useEffect(() => {
    const map = mapRef.current;
    if (ready && map) applyUpdates(map, colorUpdates(drawings, colors, backdrop));
  }, [ready, drawings, colors, backdrop]);

  useEffect(() => {
    const map = mapRef.current;
    if (ready && map) applyUpdates(map, zoneUpdates(projection, zoneId));
  }, [ready, projection, zoneId]);

  useEffect(() => {
    const map = mapRef.current;
    if (ready && map) applyUpdates(map, selectionUpdates(projection, selectedId));
  }, [ready, projection, selectedId]);

  useEffect(() => {
    const map = mapRef.current;
    if (ready && map) applyUpdates(map, highlightUpdates(projection, highlightIds));
  }, [ready, projection, highlightIds]);

  // A year can take the hovered region off the map, or move it to another drawing: the pointer did not leave it.
  useEffect(() => {
    const map = mapRef.current;
    const hovered = hoveredRef.current;
    if (!map || !hovered) return;
    const region = projection.regions.get(hovered.regionId);
    const target = region && hoverTarget(projection, region);
    if (target?.sourceLayer === hovered.sourceLayer && target.id === hovered.id) return;
    setHoverState(map, hovered, false);
    hoveredRef.current = null;
    hideTooltip();
  }, [projection, hideTooltip]);

  useEffect(() => {
    if (ready) mapRef.current?.setLight(atmosphereLight(sunDirectionAt(new Date()), nightMode));
  }, [ready, nightMode]);

  const frameRegions = useCallback((ids: readonly string[]) => {
    const map = mapRef.current;
    if (!map) return;
    const { regions } = projectionRef.current;
    const targets = ids.flatMap((id) => regions.get(id) ?? []).filter((region) => region.boundaryStatus !== "missing");
    if (ids.length > 0 && targets.length === 0) return;
    const container = containerRef.current;
    const padding = container ? containerFitPadding(FIT_PADDING, container) : FIT_PADDING;
    map.fitBounds(boundsOf(targets, regions), { padding, maxZoom: MAX_ZOOM });
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || focus === null || focus.seq === focusSeqRef.current) return;
    focusSeqRef.current = focus.seq;
    frameRegions(focus.ids);
  }, [ready, focus, frameRegions]);

  const listed = useMemo(() => {
    const ids = new Set(
      visible.flatMap((key) => {
        const [layer, drawingId] = key.split(" ", 2);
        return drawings.owners.get(layer as DrawingLayer)?.get(drawingId) ?? [];
      }),
    );
    return Array.from(ids)
      .flatMap((id) => regions.get(id) ?? [])
      .sort(byName);
  }, [visible, regions, drawings]);

  const onFocusRegion = (region: Region) => {
    const map = mapRef.current;
    if (!map || region.centroid === null) return;
    // Feature state throws until the style has loaded.
    const target = ready ? hoverTarget(projection, region) : null;
    if (target) {
      if (hoveredRef.current && hoveredRef.current.regionId !== region.id) setHoverState(map, hoveredRef.current, false);
      setHoverState(map, target, true);
      hoveredRef.current = target;
    }
    const point = map.project(region.centroid);
    showTooltip(point.x + TOOLTIP_OFFSET, point.y + TOOLTIP_OFFSET, describe(region));
  };
  const onBlurRegion = (region: Region) => {
    const map = mapRef.current;
    if (ready && map && hoveredRef.current?.regionId === region.id) setHoverState(map, hoveredRef.current, false);
    hoveredRef.current = null;
    hideTooltip();
  };

  const regionButton = (region: Region, withMapFeedback: boolean) => (
    <button
      type="button"
      aria-label={describe(region)}
      aria-pressed={selectedId === region.id}
      onClick={() => onRegionClick(region)}
      onFocus={withMapFeedback ? () => onFocusRegion(region) : undefined}
      onBlur={withMapFeedback ? () => onBlurRegion(region) : undefined}
      className="w-full rounded px-2 py-1 text-left hover:bg-gray-100 focus-visible:outline focus-visible:outline-2"
    >
      {region.name}
    </button>
  );

  return (
    <div className="relative h-full w-full overflow-hidden rounded-lg max-md:rounded-none" role="group" aria-label="Region map">
      {!webglFailed && <div ref={containerRef} className="h-full w-full bg-space" />}
      {webglFailed ? (
        <>
          <p role="alert" className="bg-white p-3 text-body text-red-600">
            The map cannot be displayed on this device. Use the region list instead.
          </p>
          <RegionTree ids={rootIds} regions={regions} renderButton={(region) => regionButton(region, false)} />
        </>
      ) : (
        <ul
          aria-label="Regions on the map"
          className="sr-only text-body focus-within:not-sr-only focus-within:absolute focus-within:left-2 focus-within:top-2 focus-within:max-h-64 focus-within:overflow-y-auto focus-within:rounded focus-within:bg-white focus-within:p-1"
        >
          {listed.map((region) => (
            <li key={region.id}>{regionButton(region, true)}</li>
          ))}
        </ul>
      )}
      {ready && !webglFailed && (
        <RegionMapControls
          canZoomIn={zoomLimits.canZoomIn}
          canZoomOut={zoomLimits.canZoomOut}
          onZoomIn={() => mapRef.current?.zoomIn()}
          onZoomOut={() => mapRef.current?.zoomOut()}
          onFit={() => frameRegions([])}
        />
      )}
      {tooltipText !== null && (
        <div
          ref={tooltipRef}
          aria-hidden
          data-tooltip
          className="pointer-events-none absolute rounded bg-black/80 px-2 py-1 text-body text-white"
        >
          {tooltipText}
        </div>
      )}
    </div>
  );
}

type TreeProps = {
  ids: readonly string[];
  regions: ReadonlyMap<string, Region>;
  renderButton: (region: Region) => React.ReactNode;
};

/** The point cities under a region are listed only when something hangs below them, so that it can be reached. */
function subdivisionIds(region: Region, regions: ReadonlyMap<string, Region>): string[] {
  const passages = region.cityIds.filter((id) => subdivisionIds(regions.get(id)!, regions).length > 0);
  return [...region.childIds, ...passages];
}

/** The admin hierarchy as nested lists, for a device that cannot draw the map. */
function RegionTree({ ids, regions, renderButton }: TreeProps) {
  const level = ids.flatMap((id) => regions.get(id) ?? []).sort(byName);
  if (level.length === 0) return null;
  return (
    <ul className="max-h-64 overflow-y-auto bg-white p-1 text-body">
      {level.map((region) => {
        const below = subdivisionIds(region, regions);
        return (
          <li key={region.id}>
            {renderButton(region)}
            {below.length > 0 && (
              <details className="pl-4">
                <summary className="cursor-pointer px-2 py-1 text-gray-600">Subdivisions of {region.name}</summary>
                <RegionTree ids={below} regions={regions} renderButton={renderButton} />
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
}
