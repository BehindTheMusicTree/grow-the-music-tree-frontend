import { hcl, interpolateYlGnBu, scaleSequentialSqrt } from "d3";
import type {
  ExpressionSpecification,
  LayerSpecification,
  LightSpecification,
  LngLatBoundsLike,
  StyleSpecification,
} from "maplibre-gl";
import { labelHalo } from "@behindthemusictree/ui";
import { drawingFamily, drawingLayer, type DrawingFamily, type DrawingLayer, type MapDrawings } from "./drawings";
import type { RegionMapProjection } from "./projection";
import { WORLD_ID, type MapRegion } from "./types";
import type { Vec3 } from "./moon";
import { sunLightPosition } from "./sun";

export const EMPTY_FILL = "#e5e7eb";
export const MAX_ZOOM = 11;

export const TILES_SOURCE = "tiles";
export const REGION_HIT_LAYER = "region-hit";
export const REGION_BACKDROP_LAYER = "region-backdrop";
export const REGION_REMAINDER_LAYER = "region-remainder";
export const REGION_FILL_LAYER = "region-fill";
export const REGION_LINE_LAYER = "region-line";
export const REGION_SELECTED_FILL_LAYER = "region-selected-fill";
export const REGION_SELECTED_LAYER = "region-selected-line";
const REGION_SELECTED_FILL = "#10b981";
export const REGION_GENRE_LAYER = "region-genre-line";
export const REGION_LABEL_LAYER = "region-labels";
export const ZONE_FILL_LAYER = "zone-fill";
export const ZONE_LINE_LAYER = "zone-line";
export const ZONE_SUPRA_HOVER_LAYER = "zone-supra-hover";
export const ZONE_SUPRA_SELECTED_LAYER = "zone-supra-selected";
export const ZONE_LABEL_LAYER = "zone-labels";
export const CITY_LAYER = "cities";
export const CITY_LABEL_LAYER = "city-labels";
export const REGION_UNDERLAY_LAYER = "historical-region-underlay";
export const STARFIELD_LAYER = "starfield";
export const MOON_LAYER = "moon";
export const SUN_LAYER = "sun";
export const NIGHT_LAYER = "night";
const REMAINDERS_SOURCE_LAYER = "region_remainders";
/** The tileset's last zoom: MapLibre overzooms it up to MAX_ZOOM. */
export const TILESET_MAX_ZOOM = 10;
const FONT = ["Noto Sans Regular"];

const OCEAN = "#60a5fa";

/** MapLibre shades the atmosphere from this light: outside night mode it faces the camera, so no side is darker. */
export const atmosphereLight = (sun: Vec3, nightMode: boolean): LightSpecification =>
  nightMode ? { anchor: "map", position: sunLightPosition(sun) } : { anchor: "viewport", position: [1, 0, 180] };
// Latitudes beyond these hold no region worth framing (Antarctica is not part of the map).
export const WORLD_BOUNDS: LngLatBoundsLike = [
  [-180, -58],
  [180, 84],
];

export const describe = (region: MapRegion) => `${region.name} · ${region.songCount} songs · ${region.genreCount} genres`;

const isAdmin = (region: MapRegion) => drawingFamily(region) === "regions";
const isArea = (region: MapRegion) => drawingFamily(region) === "zones";

/** Whether an administrative region above this one, through political links, has songs. */
function hasSingingAncestor(region: MapRegion, regions: ReadonlyMap<string, MapRegion>): boolean {
  return region.parents.some(({ id, relation }) => {
    const parent = relation === "political" ? regions.get(id) : undefined;
    return parent !== undefined && ((isAdmin(parent) && parent.songCount > 0) || hasSingingAncestor(parent, regions));
  });
}

// Regions with songs start at a clear green; the pale yellow below it is kept for areas only covered by a zone or a
// parent with songs. They stop at a medium blue, short of the navy end of the ramp.
const SONGS_TINT_START = 0.4;
const SONGS_TINT_END = 0.65;
const ZONE_ONLY_FILL = interpolateYlGnBu(0);

const songsScale = (max: number) =>
  scaleSequentialSqrt((t) => interpolateYlGnBu(SONGS_TINT_START + (SONGS_TINT_END - SONGS_TINT_START) * t)).domain([0, max]);

/**
 * Square-root scale over the songs of the admin regions of the same depth: countries are compared with countries and
 * subdivisions with subdivisions worldwide, so a country's rolled-up total does not flatten its own subdivisions.
 */
export function depthColors(regions: ReadonlyMap<string, MapRegion>): Map<string, string> {
  const byDepth = new Map<number, MapRegion[]>();
  for (const region of Array.from(regions.values())) {
    if (!isAdmin(region)) continue;
    const peers = byDepth.get(region.depth);
    if (peers) peers.push(region);
    else byDepth.set(region.depth, [region]);
  }
  const colors = new Map<string, string>();
  for (const peers of Array.from(byDepth.values())) {
    const max = Math.max(1, ...peers.map((region) => region.songCount));
    const scale = songsScale(max);
    for (const region of peers) {
      // No songs of its own, but part of a zone that has some: lightest tint, not "uncovered" grey.
      // The same goes for a subdivision whose enclosing admin region has songs.
      const inLiveZone = region.zoneIds.some((id) => (regions.get(id)?.songCount ?? 0) > 0);
      const inLiveAncestor = hasSingingAncestor(region, regions);
      if (region.songCount > 0) colors.set(region.id, scale(region.songCount));
      else colors.set(region.id, inLiveZone || inLiveAncestor ? ZONE_ONLY_FILL : EMPTY_FILL);
    }
  }
  return colors;
}

/**
 * Admin regions with songs, painted with the lightest tint once zoomed past their band: the parts of a country its
 * drawn subdivisions do not cover still read as having songs instead of falling back to the grey land.
 */
export function backdropColors(regions: ReadonlyMap<string, MapRegion>): Map<string, string> {
  const colors = new Map<string, string>();
  for (const region of Array.from(regions.values())) {
    if (isAdmin(region) && region.songCount > 0) colors.set(region.id, ZONE_ONLY_FILL);
  }
  return colors;
}

export function fillColorExpression(colors: ReadonlyMap<string, string>): string | ExpressionSpecification {
  // Ids are grouped by colour because MapLibre's worker copies the parsed expression back to the main thread with every
  // tile, one object per output: one output per region made panning and zooming stutter on phones.
  const idsByColor = new Map<string, string[]>();
  for (const [id, color] of Array.from(colors)) {
    if (color === EMPTY_FILL) continue;
    const ids = idsByColor.get(color);
    if (ids) ids.push(id);
    else idsByColor.set(color, [id]);
  }
  if (idsByColor.size === 0) return EMPTY_FILL;
  const branches = Array.from(idsByColor).flatMap(([color, ids]) => [ids, color]);
  return ["match", ["get", "id"], ...branches, EMPTY_FILL] as unknown as ExpressionSpecification;
}

/**
 * Where to centre the opening globe for a visitor in `country` (ISO alpha-2): the middle of the country's main box,
 * not its centroid, which overseas territories drag away. `null` when the index does not know the country.
 */
export function homeCenter(country: string | null, regions: ReadonlyMap<string, MapRegion>): [number, number] | null {
  if (country === null) return null;
  const region = Array.from(regions.values()).find((candidate) => candidate.kind === "country" && candidate.isoCode === country);
  const box = region?.mainBbox ?? region?.bbox ?? null;
  if (box === null) return null;
  // A box that crosses the antimeridian has west > east: measure its width the short way round, then wrap.
  const width = box[2] >= box[0] ? box[2] - box[0] : box[2] + 360 - box[0];
  const lng = ((box[0] + width / 2 + 180) % 360 + 360) % 360 - 180;
  return [lng, (box[1] + box[3]) / 2];
}

type Bbox = NonNullable<MapRegion["mainBbox"]>;

function* zoneMembers(zone: MapRegion, regions: ReadonlyMap<string, MapRegion>): Generator<MapRegion> {
  const seen = new Set([zone.id]);
  const pending = [...zone.childIds];
  while (pending.length > 0) {
    const id = pending.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const child = regions.get(id);
    if (child && isArea(child)) pending.push(...child.childIds);
    else if (child) yield child;
  }
}

function* cityDistrictBoxes(city: MapRegion, regions: ReadonlyMap<string, MapRegion>): Generator<Bbox> {
  const seen = new Set([city.id]);
  const pending = [...city.childIds, ...city.cityIds];
  while (pending.length > 0) {
    const id = pending.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const child = regions.get(id);
    if (!child) continue;
    if (child.mainBbox && drawingFamily(child) === "regions") yield child.mainBbox;
    else pending.push(...child.childIds, ...child.cityIds);
  }
}

/** A zone frames its members, and a point city frames its districts rather than zooming to a single point. */
export function regionBoxes(region: MapRegion, regions: ReadonlyMap<string, MapRegion>): Bbox[] {
  if (region.mainBbox === null) return [];
  const members = isArea(region)
    ? Array.from(zoneMembers(region, regions)).flatMap(({ mainBbox }) => (mainBbox ? [mainBbox] : []))
    : drawingFamily(region) === "cities" && region.drillable
      ? Array.from(cityDistrictBoxes(region, regions))
      : [];
  return members.length > 0 ? members : [region.mainBbox];
}

/** The smallest box around the regions, going the short way round the antimeridian; the world when none has a box. */
export function boundsOf(list: readonly MapRegion[], regions: ReadonlyMap<string, MapRegion>): LngLatBoundsLike {
  const boxes = list.flatMap((region) => regionBoxes(region, regions));
  if (boxes.length === 0) return WORLD_BOUNDS;
  const south = Math.min(...boxes.map((box) => box[1]));
  const north = Math.max(...boxes.map((box) => box[3]));
  if (boxes.length === 1) {
    const [west, , east] = boxes[0];
    return [
      [west, south],
      [east, north],
    ];
  }
  const arcs = boxes.map(([west, , east]) => ({ west, length: (east >= west ? east - west : east + 360 - west) }));
  // The best covering arc starts at the west edge of one of the boxes.
  let best = { west: arcs[0].west, width: Infinity };
  for (const { west: start } of arcs) {
    const width = Math.max(...arcs.map((arc) => ((((arc.west - start) % 360) + 360) % 360) + arc.length));
    if (width < best.width) best = { west: start, width };
  }
  const width = Math.min(best.width, 360);
  const west = width >= 360 ? -180 : best.west;
  return [
    [west, south],
    [west + width, north],
  ];
}

export const regionBounds = (region: MapRegion | undefined, regions: ReadonlyMap<string, MapRegion>): LngLatBoundsLike =>
  region ? boundsOf([region], regions) : WORLD_BOUNDS;

/** The drawing filled when the region is selected: only an administrative one is. */
export function selectedFillId(region: MapRegion | undefined): string | null {
  return region && isAdmin(region) ? region.drawingId : null;
}

/** Drop hue but keep lightness so the map recedes behind the selected geometry. */
export function greyed(colors: ReadonlyMap<string, string>): Map<string, string> {
  return new Map(
    Array.from(colors, ([id, color]) => {
      const grey = hcl(color);
      grey.c = 0;
      return [id, grey.formatHex()];
    }),
  );
}

/** A zone's own colour, on the same square-root scale as its peer zones, to fill its outline while in focus. */
export function zoneColor(zoneId: string | null, regions: ReadonlyMap<string, MapRegion>): string | null {
  const zone = zoneId === null ? undefined : regions.get(zoneId);
  if (!zone) return null;
  if (zone.songCount === 0) return ZONE_ONLY_FILL;
  const zones = Array.from(regions.values()).filter(isArea);
  return songsScale(Math.max(1, ...zones.map((region) => region.songCount)))(zone.songCount);
}

/**
 * The region and its ancestors up to the world, outermost first. Where a region has several parents, the trail goes
 * through the one in `previousTrailIds`, the path the user navigated, else through the preferred one.
 */
export function trailOf<R extends MapRegion>(
  region: R,
  regions: ReadonlyMap<string, R>,
  previousTrailIds: readonly string[] = [],
): R[] {
  const chain = [region];
  for (let current = region; ; ) {
    const parents = current.parents.filter(({ id }) => id !== WORLD_ID);
    // The deepest one on the previous trail: a region can sit both under a parent and under that parent's parent.
    const link = parents.reduce(
      (best, parent) => (previousTrailIds.indexOf(parent.id) > previousTrailIds.indexOf(best.id) ? parent : best),
      parents[0],
    );
    const next = link && regions.get(link.id);
    if (!next) return chain;
    chain.unshift(next);
    current = next;
  }
}

const hovered: ExpressionSpecification = ["boolean", ["feature-state", "hover"], false];

export const cityRadius = (selectedId: string | null): ExpressionSpecification => [
  "case",
  ["==", ["get", "id"], selectedId ?? ""],
  6,
  4,
];

const GENRE_HIGHLIGHT = "#d97706";

export const idsFilter = (ids: readonly string[]): ExpressionSpecification => ["in", ["get", "id"], ["literal", [...ids]]];

export const cityStrokeColor = (ids: readonly string[]): ExpressionSpecification => [
  "case",
  idsFilter(ids),
  GENRE_HIGHLIGHT,
  "#ffffff",
];

export const cityStrokeWidth = (ids: readonly string[]): ExpressionSpecification => ["case", idsFilter(ids), 3, 1.5];

/** A feature id is never empty, so this matches nothing while no id is given. */
export const idFilter = (id: string | null): ExpressionSpecification => ["==", ["get", "id"], id ?? ""];

/** From which zoom a feature is worth drawing: the tileset's `min_zoom`. */
const byMinZoom: ExpressionSpecification = ["<=", ["get", "min_zoom"], ["zoom"]];

/**
 * A feature's zoom band `[min_zoom, max_zoom)` from the tileset, `max_zoom` absent when the band is open: a region
 * gives way to its subdivisions as the map zooms in, and comes back as it zooms out.
 */
export const inBand: ExpressionSpecification = [
  "all",
  byMinZoom,
  ["any", ["!", ["has", "max_zoom"]], ["<", ["zoom"], ["get", "max_zoom"]]],
];

/** Zones are outlined inside their band; the selected zone stays outlined at any zoom. */
export const zoneLineFilter = (zoneId: string | null): ExpressionSpecification => ["any", inBand, idFilter(zoneId)];

/** Areas spanning countries: their outline is only drawn while hovered or selected. */
export const supranationalIds = (regions: ReadonlyMap<string, MapRegion>): string[] =>
  Array.from(regions.values())
    .filter((region) => region.kind === "macro_region")
    .map((region) => region.id);

const depth: ExpressionSpecification = ["get", "depth"];

/** Halves a line's width at world scale, where full-width outlines bury the small regions and islands. */
const byZoom = (width: number | ExpressionSpecification): ExpressionSpecification => [
  "interpolate",
  ["linear"],
  ["zoom"],
  0,
  ["*", 0.5, width],
  6,
  width,
];

// The default miter join turns every sharp turn of a coastline into a spike.
const ROUND_LINE = { "line-join": "round", "line-cap": "round" } as const;

const PLACE_LABEL_SIZE = 11;
const PLACE_LABEL_COLOR = "#374151";
const REGION_LABEL_COLOR = "#111827";
const ZONE_COLOR = "#c2410c";
const SUPRA_ZONE_COLOR = "#2563eb";
const CITY_COLOR = "#7c3aed";

function textPaint(color: string, size: number) {
  const halo = labelHalo(color, size);
  return { "text-color": color, "text-halo-color": halo.color, "text-halo-width": halo.width };
}

/** Matches the ids, looked up by key: these lists can hold thousands of them, which `in` would scan. */
const isOneOf = (ids: readonly string[]): ExpressionSpecification =>
  ids.length === 0 ? idFilter(null) : ["match", ["get", "id"], [...ids], true, false];

/** Each style layer drawn from a tile drawing, with the family it shows. */
const LAYER_FAMILY: Record<string, DrawingFamily> = {
  [REGION_HIT_LAYER]: "regions",
  [REGION_FILL_LAYER]: "regions",
  [REGION_SELECTED_FILL_LAYER]: "regions",
  [REGION_LINE_LAYER]: "regions",
  [REGION_GENRE_LAYER]: "regions",
  [REGION_SELECTED_LAYER]: "regions",
  [REGION_LABEL_LAYER]: "regions",
  [ZONE_FILL_LAYER]: "zones",
  [ZONE_LINE_LAYER]: "zones",
  [ZONE_SUPRA_HOVER_LAYER]: "zones",
  [ZONE_SUPRA_SELECTED_LAYER]: "zones",
  [ZONE_LABEL_LAYER]: "zones",
  [CITY_LAYER]: "cities",
  [CITY_LABEL_LAYER]: "cities",
};

const historicalId = (id: string) => `historical-${id}`;

type Variant = { id: string; layer: DrawingLayer; historical: boolean };

/** The style layers standing for `id`: the current one, and the historical one when the tileset has its drawings. */
function variants(id: string, drawings: MapDrawings): Variant[] {
  const family = LAYER_FAMILY[id];
  const current = { id, layer: family, historical: false };
  const layer: DrawingLayer = `historical_${family}`;
  return drawings.layers.has(layer) ? [current, { id: historicalId(id), layer, historical: true }] : [current];
}

/** The ids of the style layers that exist for these, historical ones included. */
export const existingLayers = (ids: readonly string[], drawings: MapDrawings): string[] =>
  ids.flatMap((id) => variants(id, drawings).map((variant) => variant.id));

/** The layer of drawings a tile source layer belongs to: label points and remainders share the ids of their polygons. */
export const sourceDrawingLayer = (sourceLayer: string): DrawingLayer =>
  (sourceLayer === REMAINDERS_SOURCE_LAYER ? "regions" : sourceLayer.replace(/(region|zone)_labels$/, "$1s")) as DrawingLayer;

const labelSource = (layer: DrawingLayer) => layer.replace(/(region|zone)s$/, "$1_labels");

const ownedIds = (drawings: MapDrawings, layer: DrawingLayer): string[] =>
  Array.from(drawings.owners.get(layer)?.keys() ?? []);

/** `filter`, narrowed to the drawings that show a region this year. */
function shown(drawings: MapDrawings, { layer, historical }: Variant, filter: ExpressionSpecification) {
  if (historical) {
    const ids = ownedIds(drawings, layer);
    return (ids.length === 0 ? idFilter(null) : ["all", filter, isOneOf(ids)]) as ExpressionSpecification;
  }
  const hidden = drawings.hidden[layer as DrawingFamily];
  return (
    hidden.length === 0 ? filter : ["all", filter, ["match", ["get", "id"], [...hidden], false, true]]
  ) as ExpressionSpecification;
}

/** The depth of each drawing: the tiles carry it for current ones at `buildYear` only. */
function depthExpression(drawings: MapDrawings, { layer, historical }: Variant): ExpressionSpecification | number {
  const moved = drawings.depths.get(layer);
  const fallback = historical ? 0 : depth;
  if (!moved) return fallback;
  const byDepth = new Map<number, string[]>();
  moved.forEach((value, id) => {
    const ids = byDepth.get(value);
    if (ids) ids.push(id);
    else byDepth.set(value, [id]);
  });
  return [
    "match",
    ["get", "id"],
    ...Array.from(byDepth).flatMap(([value, ids]) => [ids, value]),
    fallback,
  ] as unknown as ExpressionSpecification;
}

function nameExpression(drawings: MapDrawings, { layer }: Variant): ExpressionSpecification {
  const names = drawings.names.get(layer);
  if (!names) return ["get", "name"];
  return ["match", ["get", "id"], ...Array.from(names).flat(), ["get", "name"]] as unknown as ExpressionSpecification;
}

export type LayerUpdate = {
  filter?: ExpressionSpecification;
  paint?: Record<string, unknown>;
  layout?: Record<string, unknown>;
};

/** What a change of the map sets on the style, by layer id; applied to the initial style and to the live map. */
export type LayerUpdates = Record<string, LayerUpdate>;

function mergeUpdates(...list: readonly LayerUpdates[]): LayerUpdates {
  const merged: LayerUpdates = {};
  for (const updates of list) {
    for (const [id, { filter, paint, layout }] of Object.entries(updates)) {
      const held = merged[id] ?? {};
      merged[id] = {
        filter: filter ?? held.filter,
        paint: { ...held.paint, ...paint },
        layout: { ...held.layout, ...layout },
      };
    }
  }
  return merged;
}

/** Which drawings show, at which depth and under which name, in one year. */
export function yearUpdates(drawings: MapDrawings): LayerUpdates {
  const updates: LayerUpdates = {};
  const each = (id: string, of: (variant: Variant) => LayerUpdate) => {
    for (const variant of variants(id, drawings)) updates[variant.id] = of(variant);
  };
  // A current region whose subdivisions do not exist this year stays past its zoom band; historical ones have no band.
  const banded = (variant: Variant): ExpressionSpecification => {
    if (variant.historical) return byMinZoom;
    return drawings.openBand.length === 0 ? inBand : ["any", inBand, ["all", byMinZoom, isOneOf(drawings.openBand)]];
  };
  // Dissolved states over subdivisions that still exist are filled below the current fill, the others above it.
  const underlay = new Set(drawings.underlay);
  const stacked = (variant: Variant, under: boolean) => {
    const ids = ownedIds(drawings, variant.layer).filter((id) => underlay.has(id) === under);
    return (ids.length === 0 ? idFilter(null) : ["all", byMinZoom, isOneOf(ids)]) as ExpressionSpecification;
  };

  each(REGION_HIT_LAYER, (variant) => ({ filter: shown(drawings, variant, byMinZoom) }));
  each(REGION_FILL_LAYER, (variant) => ({
    filter: variant.historical ? stacked(variant, false) : shown(drawings, variant, banded(variant)),
    layout: { "fill-sort-key": depthExpression(drawings, variant) },
  }));
  each(REGION_LINE_LAYER, (variant) => {
    const own = depthExpression(drawings, variant);
    return {
      filter: shown(drawings, variant, byMinZoom),
      layout: { "line-sort-key": ["-", 0, own] },
      paint: { "line-width": byZoom(["case", hovered, 1.5, ["==", own, 0], 1.2, 0.6]) },
    };
  });
  each(REGION_LABEL_LAYER, (variant) => {
    const own = depthExpression(drawings, variant);
    return {
      filter: shown(drawings, variant, banded(variant)),
      layout: {
        "text-field": nameExpression(drawings, variant),
        "text-size": ["case", ["==", own, 0], 14, 12],
        "symbol-sort-key": own,
      },
    };
  });
  each(ZONE_LABEL_LAYER, (variant) => ({
    filter: shown(drawings, variant, inBand),
    layout: { "text-field": nameExpression(drawings, variant) },
  }));
  each(CITY_LAYER, (variant) => ({ filter: shown(drawings, variant, byMinZoom) }));
  each(CITY_LABEL_LAYER, (variant) => ({
    filter: shown(drawings, variant, byMinZoom),
    layout: { "text-field": nameExpression(drawings, variant) },
  }));

  const current: Variant = { id: REGION_BACKDROP_LAYER, layer: "regions", historical: false };
  updates[REGION_BACKDROP_LAYER] = { layout: { "fill-sort-key": depthExpression(drawings, current) } };
  updates[REGION_REMAINDER_LAYER] = {
    filter: shown(drawings, current, banded(current)),
    layout: { "fill-sort-key": depthExpression(drawings, current) },
  };
  if (drawings.layers.has("historical_regions")) {
    const variant: Variant = { id: REGION_UNDERLAY_LAYER, layer: "historical_regions", historical: true };
    updates[REGION_UNDERLAY_LAYER] = {
      filter: stacked(variant, true),
      layout: { "fill-sort-key": depthExpression(drawings, variant) },
    };
  }

  // A hidden layer costs the tile worker nothing.
  const historical = [...Object.keys(LAYER_FAMILY), REGION_UNDERLAY_LAYER].flatMap((id) =>
    id === REGION_UNDERLAY_LAYER
      ? drawings.layers.has("historical_regions")
        ? [{ id, layer: "historical_regions" as DrawingLayer }]
        : []
      : variants(id, drawings).filter((variant) => variant.historical),
  );
  for (const { id, layer } of historical) {
    const visibility = drawings.owners.get(layer)?.size ? "visible" : "none";
    updates[id] = { ...updates[id], layout: { ...updates[id]?.layout, visibility } };
  }
  return updates;
}

/** Values keyed by region id, rekeyed by the drawing that shows each owner. */
function onDrawings(values: ReadonlyMap<string, string>, drawings: MapDrawings, layer: DrawingLayer) {
  const byDrawing = new Map<string, string>();
  drawings.owners.get(layer)?.forEach((regionId, drawingId) => {
    const value = values.get(regionId);
    if (value !== undefined) byDrawing.set(drawingId, value);
  });
  return byDrawing;
}

/** The fills and the backdrop, from colours keyed by region id. */
export function colorUpdates(
  drawings: MapDrawings,
  colors: ReadonlyMap<string, string>,
  backdrop: ReadonlyMap<string, string>,
): LayerUpdates {
  const updates: LayerUpdates = {};
  for (const { id, layer } of variants(REGION_FILL_LAYER, drawings)) {
    const paint = { "fill-color": fillColorExpression(onDrawings(colors, drawings, layer)) };
    updates[id] = { paint };
    updates[layer === "historical_regions" ? REGION_UNDERLAY_LAYER : REGION_REMAINDER_LAYER] = { paint };
  }
  // Regions kept past their band are still filled: no backdrop for them.
  const lit = onDrawings(backdrop, drawings, "regions");
  for (const id of drawings.openBand) lit.delete(id);
  updates[REGION_BACKDROP_LAYER] = {
    filter: ["all", byMinZoom, ["!", inBand], isOneOf(Array.from(lit.keys()))],
    paint: { "fill-color": fillColorExpression(lit) },
  };
  return updates;
}

/** The drawing showing a region, in one style variant: null when the variant holds another layer. */
const drawingIn = (drawings: MapDrawings, region: MapRegion | undefined, layer: DrawingLayer): string | null =>
  region && drawingLayer(drawings, region) === layer ? region.drawingId : null;

export function zoneUpdates({ regions, drawings }: MapState, zoneId: string | null): LayerUpdates {
  const zone = zoneId === null ? undefined : regions.get(zoneId);
  const fill = zoneColor(zoneId, regions) ?? EMPTY_FILL;
  const supra = new Set(supranationalIds(regions));
  const updates: LayerUpdates = {};
  const each = (id: string, of: (variant: Variant, selected: string | null, supraIds: string[]) => LayerUpdate) => {
    for (const variant of variants(id, drawings)) {
      const supraIds = Array.from(drawings.owners.get(variant.layer) ?? []).flatMap(([drawingId, regionId]) =>
        supra.has(regionId) ? [drawingId] : [],
      );
      updates[variant.id] = of(variant, drawingIn(drawings, zone, variant.layer), supraIds);
    }
  };
  each(ZONE_FILL_LAYER, (_, selected) => ({ filter: idFilter(selected), paint: { "fill-color": fill } }));
  // A supranational zone never shows its dashed outline.
  each(ZONE_LINE_LAYER, (variant, selected, supraIds) => ({
    filter: shown(drawings, variant, ["all", zoneLineFilter(selected), ["!", isOneOf(supraIds)]]),
  }));
  each(ZONE_SUPRA_HOVER_LAYER, (_, __, supraIds) => ({ filter: isOneOf(supraIds) }));
  each(ZONE_SUPRA_SELECTED_LAYER, (_, selected, supraIds) => ({
    filter: ["all", idFilter(selected), isOneOf(supraIds)],
  }));
  return updates;
}

export function selectionUpdates({ regions, drawings }: MapState, selectedId: string | null): LayerUpdates {
  const region = selectedId === null ? undefined : regions.get(selectedId);
  const updates: LayerUpdates = {};
  for (const { id, layer } of variants(REGION_SELECTED_FILL_LAYER, drawings)) {
    updates[id] = {
      filter: idFilter(selectedFillId(region) === null ? null : drawingIn(drawings, region, layer)),
    };
  }
  for (const { id, layer } of variants(REGION_SELECTED_LAYER, drawings)) {
    updates[id] = { filter: idFilter(drawingIn(drawings, region, layer)) };
  }
  for (const { id, layer } of variants(CITY_LAYER, drawings)) {
    updates[id] = { paint: { "circle-radius": cityRadius(drawingIn(drawings, region, layer)) } };
  }
  return updates;
}

export function highlightUpdates({ regions, drawings }: MapState, highlightIds: readonly string[]): LayerUpdates {
  const held = highlightIds.flatMap((id) => regions.get(id) ?? []);
  const idsIn = (layer: DrawingLayer) =>
    Array.from(new Set(held.flatMap((region) => drawingIn(drawings, region, layer) ?? [])));
  const updates: LayerUpdates = {};
  for (const { id, layer } of variants(REGION_GENRE_LAYER, drawings)) updates[id] = { filter: idsFilter(idsIn(layer)) };
  for (const { id, layer } of variants(CITY_LAYER, drawings)) {
    const ids = idsIn(layer);
    updates[id] = {
      paint: { "circle-stroke-color": cityStrokeColor(ids), "circle-stroke-width": cityStrokeWidth(ids) },
    };
  }
  return updates;
}

type MapState = Pick<RegionMapProjection, "regions" | "drawings">;

type StyleOptions = {
  tilesetUrl: string;
  glyphsUrl: string;
  projection: MapState;
  zoneId: string | null;
  selectedId: string | null;
  highlightIds: readonly string[];
  /** Keyed by region id. */
  colors: ReadonlyMap<string, string>;
  backdrop: ReadonlyMap<string, string>;
  sun: Vec3;
  nightMode: boolean;
};

/** Everything but what follows the year, the selection and the colours, which `LayerUpdates` set. */
function baseLayers(drawings: MapDrawings): LayerSpecification[] {
  const drawn = (id: string, type: "fill" | "line" | "circle" | "symbol", paint: object, layout: object = {}) =>
    variants(id, drawings).map(
      (variant) =>
        ({
          id: variant.id,
          type,
          source: TILES_SOURCE,
          "source-layer": type === "symbol" && LAYER_FAMILY[id] !== "cities" ? labelSource(variant.layer) : variant.layer,
          paint,
          layout,
        }) as LayerSpecification,
    );
  const underlay: LayerSpecification[] = drawings.layers.has("historical_regions")
    ? [{ id: REGION_UNDERLAY_LAYER, type: "fill", source: TILES_SOURCE, "source-layer": "historical_regions" }]
    : [];
  return [
    { id: "ocean", type: "background", paint: { "background-color": OCEAN } },
    { id: "land", type: "fill", source: TILES_SOURCE, "source-layer": "land", paint: { "fill-color": EMPTY_FILL } },
    { id: "lakes", type: "fill", source: TILES_SOURCE, "source-layer": "lakes", paint: { "fill-color": OCEAN } },
    // A split region stays clickable in the gaps its genre-less subdivisions leave.
    ...drawn(REGION_HIT_LAYER, "fill", { "fill-color": EMPTY_FILL, "fill-opacity": 0 }),
    { id: REGION_BACKDROP_LAYER, type: "fill", source: TILES_SOURCE, "source-layer": "regions" },
    ...underlay,
    // What no subdivision tile covers once a region splits keeps the region's colour. Older tilesets lack this
    // source layer: MapLibre ignores it silently because the PMTiles protocol declares no `vector_layers`.
    { id: REGION_REMAINDER_LAYER, type: "fill", source: TILES_SOURCE, "source-layer": REMAINDERS_SOURCE_LAYER },
    ...drawn(REGION_FILL_LAYER, "fill", {}),
    // Cover the whole selection even past its zoom band, above subdivision fills but below borders.
    ...drawn(REGION_SELECTED_FILL_LAYER, "fill", { "fill-color": REGION_SELECTED_FILL }),
    // Drawn from the zone's own outline, so only its share of a country is lit.
    ...drawn(ZONE_FILL_LAYER, "fill", {}),
    {
      id: "rivers",
      type: "line",
      source: TILES_SOURCE,
      "source-layer": "rivers",
      filter: byMinZoom,
      paint: { "line-color": OCEAN, "line-width": 0.8 },
    },
    // Borders outlive their band, so a country's outline stays under its subdivisions.
    ...drawn(REGION_LINE_LAYER, "line", { "line-color": ["case", hovered, "#111827", "#1f2937"] }, ROUND_LINE),
    {
      id: "disputed",
      type: "line",
      source: TILES_SOURCE,
      "source-layer": "disputed",
      layout: ROUND_LINE,
      paint: { "line-color": "#6b7280", "line-width": byZoom(1), "line-dasharray": [2, 2] },
    },
    ...drawn(
      ZONE_LINE_LAYER,
      "line",
      { "line-color": ZONE_COLOR, "line-width": byZoom(["case", hovered, 3, 1.5]), "line-dasharray": [4, 3] },
      ROUND_LINE,
    ),
    ...drawn(
      ZONE_SUPRA_HOVER_LAYER,
      "line",
      { "line-color": SUPRA_ZONE_COLOR, "line-width": 4, "line-opacity": ["case", hovered, 1, 0] },
      ROUND_LINE,
    ),
    // No zoom filter: the selection stays outlined once the map zooms past its band.
    ...drawn(ZONE_SUPRA_SELECTED_LAYER, "line", { "line-color": SUPRA_ZONE_COLOR, "line-width": 4 }, ROUND_LINE),
    ...drawn(REGION_GENRE_LAYER, "line", { "line-color": GENRE_HIGHLIGHT, "line-width": byZoom(2) }, ROUND_LINE),
    ...drawn(REGION_SELECTED_LAYER, "line", { "line-color": "#111827", "line-width": byZoom(2) }, ROUND_LINE),
    {
      id: "places",
      type: "circle",
      source: TILES_SOURCE,
      "source-layer": "places",
      filter: byMinZoom,
      paint: {
        "circle-radius": 2.5,
        "circle-color": "#374151",
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 1,
      },
    },
    {
      id: "place-labels",
      type: "symbol",
      source: TILES_SOURCE,
      "source-layer": "places",
      filter: byMinZoom,
      layout: {
        "text-field": ["get", "name"],
        "text-font": FONT,
        "text-size": PLACE_LABEL_SIZE,
        "text-anchor": "top",
        "text-offset": [0, 0.5],
      },
      paint: textPaint(PLACE_LABEL_COLOR, PLACE_LABEL_SIZE),
    },
    ...drawn(CITY_LAYER, "circle", { "circle-color": CITY_COLOR }),
    ...drawn(CITY_LABEL_LAYER, "symbol", textPaint(CITY_COLOR, 12), {
      "text-font": FONT,
      "text-size": 12,
      "text-anchor": "top",
      "text-offset": [0, 0.6],
    }),
    ...drawn(ZONE_LABEL_LAYER, "symbol", textPaint(ZONE_COLOR, 13), {
      "text-font": FONT,
      "text-size": 13,
      "text-letter-spacing": 0.05,
    }),
    ...drawn(REGION_LABEL_LAYER, "symbol", textPaint(REGION_LABEL_COLOR, 13), {
      "text-font": FONT,
      // Two labels sharing a point (a country and the subdivision repeating it) sit above and below it.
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
    }),
  ];
}

export function buildStyle({
  tilesetUrl,
  glyphsUrl,
  projection,
  zoneId,
  selectedId,
  highlightIds,
  colors,
  backdrop,
  sun,
  nightMode,
}: StyleOptions): StyleSpecification {
  const { drawings } = projection;
  const updates = mergeUpdates(
    yearUpdates(drawings),
    colorUpdates(drawings, colors, backdrop),
    zoneUpdates(projection, zoneId),
    selectionUpdates(projection, selectedId),
    highlightUpdates(projection, highlightIds),
  );
  const promoted = ["regions", "zones", "historical_regions", "historical_zones"].filter(
    (layer) => !layer.startsWith("historical_") || drawings.layers.has(layer as DrawingLayer),
  );
  return {
    version: 8,
    projection: { type: "globe" },
    sky: {
      "sky-color": "#0b1d3a",
      "horizon-color": "#1e40af",
      "sky-horizon-blend": 0.6,
      "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.25, 5, 0.25, 7, 0],
    },
    light: atmosphereLight(sun, nightMode),
    glyphs: glyphsUrl,
    sources: {
      [TILES_SOURCE]: {
        type: "vector",
        url: `pmtiles://${tilesetUrl}`,
        maxzoom: TILESET_MAX_ZOOM,
        promoteId: Object.fromEntries(promoted.map((layer) => [layer, "id"])),
      },
    },
    layers: baseLayers(drawings).map((layer) => {
      const update = updates[layer.id];
      if (!update) return layer;
      const { paint, layout } = layer as LayerUpdate;
      return {
        ...layer,
        ...(update.filter && { filter: update.filter }),
        paint: { ...paint, ...update.paint },
        layout: { ...layout, ...update.layout },
      } as LayerSpecification;
    }),
  };
}
