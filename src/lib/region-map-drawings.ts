import type { Region, SnapshotRegion } from "@schemas/api/region-map";

export type DrawingFamily = "regions" | "zones" | "cities";
export type DrawingLayer = DrawingFamily | `historical_${DrawingFamily}`;

/** A city is a point when its box has neither width nor height, or when it is not drawn; any other is an area. */
export function drawingFamily({ kind, bbox }: Pick<SnapshotRegion, "kind" | "bbox">): DrawingFamily {
  if (kind === "macro_region" || kind === "cultural_region") return "zones";
  if (kind !== "city") return "regions";
  return bbox !== null && (bbox[0] !== bbox[2] || bbox[1] !== bbox[3]) ? "regions" : "cities";
}

/** Which tile drawings show which region in one year. */
export type MapDrawings = {
  /** drawingId to region id, per tile layer. */
  owners: ReadonlyMap<DrawingLayer, ReadonlyMap<string, string>>;
  /** Drawings the current layers hold: those of regions active at `buildYear`. */
  current: Record<DrawingFamily, ReadonlySet<string>>;
  /** Historical layers the tileset has, whatever the year. */
  layers: ReadonlySet<DrawingLayer>;
  /** Current drawings nobody owns this year. */
  hidden: Record<DrawingFamily, readonly string[]>;
  /** Current region drawings kept past their zoom band: the subdivisions that take over do not exist this year. */
  openBand: readonly string[];
  /** Historical region drawings lying over current subdivisions, drawn below the current fill. */
  underlay: readonly string[];
  /** Label overrides: the owner's name, where it is not the region the drawing is named after. */
  names: ReadonlyMap<DrawingLayer, ReadonlyMap<string, string>>;
  /** Region drawing depths the tiles do not carry: every historical one, and current ones that changed. */
  depths: ReadonlyMap<DrawingLayer, ReadonlyMap<string, number>>;
};

export function drawingLayer(drawings: MapDrawings, region: Pick<SnapshotRegion, "kind" | "bbox" | "drawingId">): DrawingLayer | null {
  if (region.drawingId === null) return null;
  const family = drawingFamily(region);
  return drawings.current[family].has(region.drawingId) ? family : `historical_${family}`;
}

/** What stays the same for every year of one snapshot. */
export type DrawingBase = {
  current: Record<DrawingFamily, ReadonlySet<string>>;
  layers: ReadonlySet<DrawingLayer>;
  /** At `buildYear`: drawings whose region had drawn subdivisions, and each drawing's depth. */
  splitAtBuild: ReadonlySet<string>;
  depthsAtBuild: ReadonlyMap<string, number>;
};

const FAMILIES: readonly DrawingFamily[] = ["regions", "zones", "cities"];

const isAdmin = (region: Region) => drawingFamily(region) === "regions";

/** Whether an administrative region anywhere below this one matches, the districts of a point city included. */
function hasSubdivision(region: Region, regions: ReadonlyMap<string, Region>, matches: (child: Region) => boolean): boolean {
  const seen = new Set<string>();
  const pending = [...region.childIds, ...region.cityIds];
  while (pending.length > 0) {
    const id = pending.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const child = regions.get(id)!;
    const family = drawingFamily(child);
    if (family === "zones") continue;
    if (family === "regions" && matches(child)) return true;
    pending.push(...child.childIds, ...child.cityIds);
  }
  return false;
}

/** Through levels with nothing of their own to show: undrawn, or sharing the region's drawing. */
const hasDrawnSubdivision = (region: Region, regions: ReadonlyMap<string, Region>) =>
  hasSubdivision(region, regions, (child) => child.drawingId !== null && child.drawingId !== region.drawingId);

/** Drawings of which any region, not only the owner, has drawn subdivisions. */
function splitDrawings(regions: ReadonlyMap<string, Region>, candidates?: ReadonlySet<string>): Set<string> {
  const split = new Set<string>();
  for (const region of Array.from(regions.values())) {
    const { drawingId } = region;
    if (drawingId === null || !isAdmin(region) || split.has(drawingId) || (candidates && !candidates.has(drawingId))) continue;
    if (hasDrawnSubdivision(region, regions)) split.add(drawingId);
  }
  return split;
}

/** A shared drawing shows one region: the one it is named after, else the highest, else the first id. */
function ownersOf(regions: ReadonlyMap<string, Region>, layerOf: (region: Region) => DrawingLayer) {
  const owners = new Map<DrawingLayer, Map<string, Region>>();
  const rank = (region: Region) => (region.id === region.drawingId ? -1 : region.depth);
  for (const region of Array.from(regions.values())) {
    if (region.drawingId === null) continue;
    const layer = layerOf(region);
    let held = owners.get(layer);
    if (!held) owners.set(layer, (held = new Map()));
    const other = held.get(region.drawingId);
    if (!other || rank(region) < rank(other) || (rank(region) === rank(other) && region.id < other.id)) {
      held.set(region.drawingId, region);
    }
  }
  return owners;
}

export function drawingBase(snapshotRegions: readonly SnapshotRegion[], atBuild: ReadonlyMap<string, Region>): DrawingBase {
  const current: Record<DrawingFamily, Set<string>> = { regions: new Set(), zones: new Set(), cities: new Set() };
  for (const region of Array.from(atBuild.values())) {
    if (region.drawingId !== null) current[drawingFamily(region)].add(region.drawingId);
  }
  const layers = new Set<DrawingLayer>();
  for (const region of snapshotRegions) {
    const { drawingId } = region;
    const family = drawingFamily(region);
    if (drawingId !== null && !current[family].has(drawingId)) layers.add(`historical_${family}`);
  }
  const depthsAtBuild = new Map<string, number>();
  const owners = ownersOf(atBuild, drawingFamily).get("regions");
  owners?.forEach((region, drawingId) => depthsAtBuild.set(drawingId, region.depth));
  return { current, layers, splitAtBuild: splitDrawings(atBuild), depthsAtBuild };
}

export function yearDrawings(base: DrawingBase, regions: ReadonlyMap<string, Region>): MapDrawings {
  const held = ownersOf(regions, (region) => {
    const family = drawingFamily(region);
    return base.current[family].has(region.drawingId!) ? family : `historical_${family}`;
  });
  const owners = new Map<DrawingLayer, Map<string, string>>();
  const names = new Map<DrawingLayer, Map<string, string>>();
  const depths = new Map<DrawingLayer, Map<string, number>>();
  const openBand: string[] = [];
  const underlay: string[] = [];
  const stillSplit = splitDrawings(regions, base.splitAtBuild);
  held.forEach((byDrawing, layer) => {
    const ids = new Map<string, string>();
    const renamed = new Map<string, string>();
    const moved = new Map<string, number>();
    byDrawing.forEach((region, drawingId) => {
      ids.set(drawingId, region.id);
      if (region.id !== drawingId) renamed.set(drawingId, region.name);
      if (layer === "historical_regions") {
        moved.set(drawingId, region.depth);
        const coversCurrent = (child: Region) => child.drawingId !== null && base.current.regions.has(child.drawingId);
        if (hasSubdivision(region, regions, coversCurrent)) underlay.push(drawingId);
      } else if (layer === "regions") {
        if (base.depthsAtBuild.get(drawingId) !== region.depth) moved.set(drawingId, region.depth);
        if (base.splitAtBuild.has(drawingId) && !stillSplit.has(drawingId)) openBand.push(drawingId);
      }
    });
    owners.set(layer, ids);
    if (renamed.size > 0) names.set(layer, renamed);
    if (moved.size > 0) depths.set(layer, moved);
  });
  const hidden = Object.fromEntries(
    FAMILIES.map((family) => [family, Array.from(base.current[family]).filter((id) => !owners.get(family)?.has(id))]),
  ) as Record<DrawingFamily, string[]>;
  return { owners, current: base.current, layers: base.layers, hidden, openBand, underlay, names, depths };
}
