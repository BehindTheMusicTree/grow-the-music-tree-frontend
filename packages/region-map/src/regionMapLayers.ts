import { hcl, interpolateYlGnBu, scaleSequentialSqrt } from "d3";
import type { ExpressionSpecification, LightSpecification, LngLatBoundsLike, StyleSpecification } from "maplibre-gl";
import { labelHalo } from "@behindthemusictree/ui";
import type { MapRegion } from "./types";
import type { Vec3 } from "./moon";
import { sunLightPosition } from "./sun";

export const WORLD_ID = "world";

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
export const STARFIELD_LAYER = "starfield";
export const MOON_LAYER = "moon";
export const SUN_LAYER = "sun";
export const NIGHT_LAYER = "night";
export const REGIONS_SOURCE_LAYER = "regions";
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

const isAdmin = (region: MapRegion) => region.kind === "country" || region.kind === "admin_unit";

/** Distance of an admin region below the world: 0 for a country, 1 for its subdivisions… */
export function depthOf(region: MapRegion, regions: ReadonlyMap<string, MapRegion>): number {
  let depth = 0;
  for (let parent = region.parentId; parent !== null && parent !== WORLD_ID; depth++) {
    const next = regions.get(parent);
    if (!next) throw new Error(`region ${region.id} has an unknown ancestor ${parent}`);
    parent = next.parentId;
  }
  return depth;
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
    const depth = depthOf(region, regions);
    byDepth.set(depth, [...(byDepth.get(depth) ?? []), region]);
  }
  const colors = new Map<string, string>();
  for (const peers of Array.from(byDepth.values())) {
    const max = Math.max(1, ...peers.map((region) => region.songCount));
    const scale = songsScale(max);
    for (const region of peers) {
      // No songs of its own, but part of a zone that has some: lightest tint, not "uncovered" grey.
      // The same goes for a subdivision whose enclosing admin region has songs.
      const inLiveZone = region.zoneIds.some((id) => (regions.get(id)?.songCount ?? 0) > 0);
      const inLiveAncestor = ancestry(region, regions).some((a) => a.id !== region.id && isAdmin(a) && a.songCount > 0);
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

/** Regions zoomed past their band whose backdrop is painted: the others stay transparent over the land. */
export const backdropFilter = (colors: ReadonlyMap<string, string>): ExpressionSpecification => [
  "all",
  byMinZoom,
  ["!", inBand],
  ["in", ["get", "id"], ["literal", Array.from(colors.keys())]],
];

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
    if (child?.kind === "zone") pending.push(...child.childIds);
    else if (child) yield child;
  }
}

/** The boxes to frame for a region: a zone's members (its own box spans the antimeridian through overseas members). */
export function regionBoxes(region: MapRegion, regions: ReadonlyMap<string, MapRegion>): Bbox[] {
  if (region.mainBbox === null) return [];
  const members =
    region.kind === "zone" ? Array.from(zoneMembers(region, regions)).flatMap(({ mainBbox }) => (mainBbox ? [mainBbox] : [])) : [];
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

export function selectedFillId(region: MapRegion | undefined, hiddenIds: readonly string[] = []): string | null {
  return region && isAdmin(region) && region.boundaryStatus !== "missing" && !hiddenIds.includes(region.id)
    ? region.id
    : null;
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
  const zones = Array.from(regions.values()).filter((region) => region.kind === "zone");
  return songsScale(Math.max(1, ...zones.map((region) => region.songCount)))(zone.songCount);
}

/** The region and its ancestors up to the world, outermost first. */
export function ancestry<R extends MapRegion>(region: R, regions: ReadonlyMap<string, R>): R[] {
  const chain = [region];
  for (let parent = region.parentId; parent !== null && parent !== WORLD_ID; ) {
    const next = regions.get(parent);
    if (!next) break;
    chain.unshift(next);
    parent = next.parentId;
  }
  return chain;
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

/** Zones spanning several countries: their outline is only drawn while hovered or selected. */
export const supranationalZoneIds = (regions: ReadonlyMap<string, MapRegion>): string[] =>
  Array.from(regions.values())
    .filter((r) => r.kind === "zone" && Array.from(zoneMembers(r, regions)).some((member) => member.kind === "country"))
    .map((r) => r.id);

const isSupranational = (ids: readonly string[]): ExpressionSpecification => [
  "in",
  ["get", "id"],
  ["literal", [...ids]],
];

export function zoneFilters(zoneId: string | null, supranationalIds: readonly string[]) {
  const supra = isSupranational(supranationalIds);
  return {
    fill: idFilter(zoneId),
    // A supranational zone never shows its dashed outline.
    line: ["all", zoneLineFilter(zoneId), ["!", supra]] as ExpressionSpecification,
    supraHover: supra,
    supraSelected: ["all", idFilter(zoneId), supra] as ExpressionSpecification,
  };
}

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

export function regionVisibilityFilters(hiddenIds: readonly string[]) {
  const visible = (filter: ExpressionSpecification): ExpressionSpecification =>
    hiddenIds.length === 0 ? filter : ["all", filter, ["!", idsFilter(hiddenIds)]];
  return {
    [REGION_HIT_LAYER]: visible(byMinZoom),
    [REGION_REMAINDER_LAYER]: visible(inBand),
    [REGION_FILL_LAYER]: visible(inBand),
    [REGION_LINE_LAYER]: visible(byMinZoom),
    [REGION_LABEL_LAYER]: visible(inBand),
  };
}

type StyleOptions = {
  hiddenIds?: readonly string[];
  tilesetUrl: string;
  glyphsUrl: string;
  zoneId: string | null;
  supranationalIds: readonly string[];
  selectedId: string | null;
  selectedFillId: string | null;
  colors: ReadonlyMap<string, string>;
  backdrop: ReadonlyMap<string, string>;
  zoneFill: string | null;
  sun: Vec3;
  nightMode: boolean;
};

export function buildStyle({
  hiddenIds = [],
  tilesetUrl,
  glyphsUrl,
  zoneId,
  supranationalIds,
  selectedId,
  selectedFillId,
  colors,
  backdrop,
  zoneFill,
  sun,
  nightMode,
}: StyleOptions): StyleSpecification {
  const zone = zoneFilters(zoneId, supranationalIds);
  const visibility = regionVisibilityFilters(hiddenIds);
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
        promoteId: { [REGIONS_SOURCE_LAYER]: "id", zones: "id" },
      },
    },
    layers: [
      { id: "ocean", type: "background", paint: { "background-color": OCEAN } },
      { id: "land", type: "fill", source: TILES_SOURCE, "source-layer": "land", paint: { "fill-color": EMPTY_FILL } },
      { id: "lakes", type: "fill", source: TILES_SOURCE, "source-layer": "lakes", paint: { "fill-color": OCEAN } },
      {
        // A split region stays clickable in the gaps its genre-less subdivisions leave.
        id: REGION_HIT_LAYER,
        type: "fill",
        source: TILES_SOURCE,
        "source-layer": REGIONS_SOURCE_LAYER,
        filter: visibility[REGION_HIT_LAYER],
        paint: { "fill-color": EMPTY_FILL, "fill-opacity": 0 },
      },
      {
        id: REGION_BACKDROP_LAYER,
        type: "fill",
        source: TILES_SOURCE,
        "source-layer": REGIONS_SOURCE_LAYER,
        filter: backdropFilter(backdrop),
        layout: { "fill-sort-key": depth },
        paint: { "fill-color": fillColorExpression(backdrop) },
      },
      {
        // What no subdivision tile covers once a region splits keeps the region's colour. Older tilesets lack this
        // source layer: MapLibre ignores it silently because the PMTiles protocol declares no `vector_layers`.
        id: REGION_REMAINDER_LAYER,
        type: "fill",
        source: TILES_SOURCE,
        "source-layer": REMAINDERS_SOURCE_LAYER,
        filter: visibility[REGION_REMAINDER_LAYER],
        layout: { "fill-sort-key": depth },
        paint: { "fill-color": fillColorExpression(colors) },
      },
      {
        id: REGION_FILL_LAYER,
        type: "fill",
        source: TILES_SOURCE,
        "source-layer": REGIONS_SOURCE_LAYER,
        filter: visibility[REGION_FILL_LAYER],
        layout: { "fill-sort-key": depth },
        paint: { "fill-color": fillColorExpression(colors) },
      },
      {
        // Cover the whole selection even past its zoom band, above subdivision fills but below borders.
        id: REGION_SELECTED_FILL_LAYER,
        type: "fill",
        source: TILES_SOURCE,
        "source-layer": REGIONS_SOURCE_LAYER,
        filter: idFilter(selectedFillId),
        paint: { "fill-color": REGION_SELECTED_FILL },
      },
      {
        // Drawn from the zone's own outline, so only its share of a country is lit.
        id: ZONE_FILL_LAYER,
        type: "fill",
        source: TILES_SOURCE,
        "source-layer": "zones",
        filter: zone.fill,
        paint: { "fill-color": zoneFill ?? EMPTY_FILL },
      },
      {
        id: "rivers",
        type: "line",
        source: TILES_SOURCE,
        "source-layer": "rivers",
        filter: byMinZoom,
        paint: { "line-color": OCEAN, "line-width": 0.8 },
      },
      {
        // Borders outlive their band, so a country's outline stays under its subdivisions.
        id: REGION_LINE_LAYER,
        type: "line",
        source: TILES_SOURCE,
        "source-layer": REGIONS_SOURCE_LAYER,
        filter: visibility[REGION_LINE_LAYER],
        layout: { ...ROUND_LINE, "line-sort-key": ["-", 0, depth] },
        paint: {
          "line-color": ["case", hovered, "#111827", "#1f2937"],
          "line-width": byZoom(["case", hovered, 1.5, ["==", depth, 0], 1.2, 0.6]),
        },
      },
      {
        id: "disputed",
        type: "line",
        source: TILES_SOURCE,
        "source-layer": "disputed",
        layout: ROUND_LINE,
        paint: { "line-color": "#6b7280", "line-width": byZoom(1), "line-dasharray": [2, 2] },
      },
      {
        id: ZONE_LINE_LAYER,
        type: "line",
        source: TILES_SOURCE,
        "source-layer": "zones",
        filter: zone.line,
        layout: ROUND_LINE,
        paint: { "line-color": ZONE_COLOR, "line-width": byZoom(["case", hovered, 3, 1.5]), "line-dasharray": [4, 3] },
      },
      {
        id: ZONE_SUPRA_HOVER_LAYER,
        type: "line",
        source: TILES_SOURCE,
        "source-layer": "zones",
        filter: zone.supraHover,
        layout: ROUND_LINE,
        paint: { "line-color": SUPRA_ZONE_COLOR, "line-width": 4, "line-opacity": ["case", hovered, 1, 0] },
      },
      {
        // No zoom filter: the selection stays outlined once the map zooms past its band.
        id: ZONE_SUPRA_SELECTED_LAYER,
        type: "line",
        source: TILES_SOURCE,
        "source-layer": "zones",
        filter: zone.supraSelected,
        layout: ROUND_LINE,
        paint: { "line-color": SUPRA_ZONE_COLOR, "line-width": 4 },
      },
      {
        id: REGION_GENRE_LAYER,
        type: "line",
        source: TILES_SOURCE,
        "source-layer": REGIONS_SOURCE_LAYER,
        filter: idsFilter([]),
        layout: ROUND_LINE,
        paint: { "line-color": GENRE_HIGHLIGHT, "line-width": byZoom(2) },
      },
      {
        // No zoom filter: the selection stays outlined once the map zooms past its band.
        id: REGION_SELECTED_LAYER,
        type: "line",
        source: TILES_SOURCE,
        "source-layer": REGIONS_SOURCE_LAYER,
        filter: idFilter(selectedId),
        layout: ROUND_LINE,
        paint: { "line-color": "#111827", "line-width": byZoom(2) },
      },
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
      {
        id: CITY_LAYER,
        type: "circle",
        source: TILES_SOURCE,
        "source-layer": "cities",
        filter: byMinZoom,
        paint: {
          "circle-radius": cityRadius(selectedId),
          "circle-color": CITY_COLOR,
          "circle-stroke-color": cityStrokeColor([]),
          "circle-stroke-width": cityStrokeWidth([]),
        },
      },
      {
        id: CITY_LABEL_LAYER,
        type: "symbol",
        source: TILES_SOURCE,
        "source-layer": "cities",
        filter: byMinZoom,
        layout: {
          "text-field": ["get", "name"],
          "text-font": FONT,
          "text-size": 12,
          "text-anchor": "top",
          "text-offset": [0, 0.6],
        },
        paint: textPaint(CITY_COLOR, 12),
      },
      {
        id: ZONE_LABEL_LAYER,
        type: "symbol",
        source: TILES_SOURCE,
        "source-layer": "zone_labels",
        filter: inBand,
        layout: { "text-field": ["get", "name"], "text-font": FONT, "text-size": 13, "text-letter-spacing": 0.05 },
        paint: textPaint(ZONE_COLOR, 13),
      },
      {
        id: REGION_LABEL_LAYER,
        type: "symbol",
        source: TILES_SOURCE,
        "source-layer": "region_labels",
        filter: visibility[REGION_LABEL_LAYER],
        layout: {
          "text-field": ["get", "name"],
          "text-font": FONT,
          "text-size": ["case", ["==", depth, 0], 14, 12],
          "symbol-sort-key": depth,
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
        },
        paint: textPaint(REGION_LABEL_COLOR, 13),
      },
    ],
  };
}
