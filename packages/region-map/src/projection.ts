import { drawingBase, drawingFamily, yearDrawings, type DrawingBase, type MapDrawings } from "./drawings";
import { WORLD_ID, type ParentRelation, type Projected, type RegionMapSnapshot, type SnapshotRegion } from "./types";

export type RegionMapProjection<S extends SnapshotRegion = SnapshotRegion> = {
  year: number;
  tileset: string;
  regions: ReadonlyMap<string, Projected<S>>;
  /** Regions attached to the world only. */
  rootIds: readonly string[];
  drawings: MapDrawings;
};

const RELATION_ORDER: Record<ParentRelation, number> = { political: 0, cultural: 1 };
const EMPTY: ReadonlySet<number> = new Set();

type Link = { index: number; relation: ParentRelation; id: string };
type Prepared = {
  parents: Link[][];
  start: number[];
  end: number[];
  area: boolean[];
  city: boolean[];
};

function prepare({ regions }: RegionMapSnapshot): Prepared {
  const index = new Map(regions.map((region, at) => [region.id, at]));
  return {
    parents: regions.map((region) =>
      region.parents
        .map(({ id, relation }) => ({ index: id === WORLD_ID ? -1 : index.get(id)!, relation, id }))
        .sort((a, b) => RELATION_ORDER[a.relation] - RELATION_ORDER[b.relation] || (a.id < b.id ? -1 : 1)),
    ),
    start: regions.map((region) => region.startYear ?? -Infinity),
    end: regions.map((region) => region.endYear ?? Infinity),
    area: regions.map((region) => drawingFamily(region) === "zones"),
    city: regions.map((region) => drawingFamily(region) === "cities"),
  };
}

/** The regions of one year, keyed by id in snapshot order, and the ids attached to the world only. */
function projectRegions<S extends SnapshotRegion>(snapshot: RegionMapSnapshot<S>, { parents, start, end, area, city }: Prepared, year: number) {
  const size = snapshot.regions.length;
  const active = snapshot.regions.map((_, at) => start[at] <= year && year < end[at]);
  const links = (at: number) => parents[at].filter((link) => link.index < 0 || active[link.index]);

  // Parents before children, so each region is derived from already derived parents.
  const state = new Uint8Array(size);
  const order: number[] = [];
  const visit = (at: number) => {
    if (state[at] === 2) return;
    if (state[at] === 1) throw new Error(`region map graph has a cycle through ${snapshot.regions[at].id}`);
    state[at] = 1;
    for (const link of links(at)) if (link.index >= 0) visit(link.index);
    state[at] = 2;
    order.push(at);
  };
  for (let at = 0; at < size; at++) if (active[at]) visit(at);

  const reaches = (from: number, to: number): boolean =>
    links(from).some((link) => link.index >= 0 && (link.index === to || reaches(link.index, to)));

  const kept = new Array<Link[]>(size);
  const depth = new Int32Array(size);
  const areasAbove = new Array<ReadonlySet<number>>(size);
  const children = new Map<number, string[]>();
  const cities = new Map<number, string[]>();
  for (const at of order) {
    let own = links(at);
    if (own.length > 1) {
      // A higher parent already reached through another is redundant, unless only the higher link is political.
      // The world is redundant beside any other parent.
      own = own.filter(
        (link) =>
          link.index >= 0 &&
          !own.some(
            (other) =>
              other !== link &&
              other.index >= 0 &&
              (link.relation !== "political" || other.relation === "political") &&
              reaches(other.index, link.index),
          ),
      );
    }
    kept[at] = own;
    // A single administrative parent adds no area: share its set instead of copying it.
    const only = own.length === 1 && own[0].index >= 0 && !area[own[0].index] ? areasAbove[own[0].index] : null;
    const above = only ?? new Set<number>();
    for (const link of own) {
      if (link.index < 0) continue;
      if (link.relation === "political") depth[at] = Math.max(depth[at], depth[link.index] + 1);
      if (!only) {
        const set = above as Set<number>;
        areasAbove[link.index].forEach((id) => set.add(id));
        if (area[link.index]) set.add(link.index);
      }
      const list = city[at] ? cities : children;
      const siblings = list.get(link.index);
      if (siblings) siblings.push(snapshot.regions[at].id);
      else list.set(link.index, [snapshot.regions[at].id]);
    }
    areasAbove[at] = above.size === 0 ? EMPTY : above;
  }

  // An administrative region also belongs to the areas of its subdivisions and cities.
  const zones = areasAbove.slice();
  const drillable = new Set<string>();
  for (let position = order.length - 1; position >= 0; position--) {
    const at = order[position];
    if (children.has(at) || cities.get(at)?.some((id) => drillable.has(id))) {
      drillable.add(snapshot.regions[at].id);
    }
    if (area[at]) continue;
    for (const { index: parent } of kept[at]) {
      if (parent < 0 || area[parent]) continue;
      let set = zones[parent];
      let copied = set !== areasAbove[parent];
      zones[at].forEach((id) => {
        if (set.has(id)) return;
        if (!copied) {
          set = new Set(set);
          copied = true;
        }
        (set as Set<number>).add(id);
      });
      zones[parent] = set;
    }
  }

  const regions = new Map<string, Projected<S>>();
  const rootIds: string[] = [];
  snapshot.regions.forEach((region, at) => {
    if (!active[at]) return;
    const childIds = children.get(at) ?? [];
    if (kept[at].length === 1 && kept[at][0].index < 0) rootIds.push(region.id);
    regions.set(region.id, {
      ...region,
      parents: kept[at].map(({ id, relation }) => ({ id, relation })),
      childIds,
      cityIds: cities.get(at) ?? [],
      zoneIds: Array.from(zones[at], (id) => snapshot.regions[id].id),
      depth: depth[at],
      drillable: drillable.has(region.id),
    });
  });
  return { regions, rootIds };
}

type Cached = { prepared: Prepared; base: DrawingBase; last: RegionMapProjection | null };
const cache = new WeakMap<RegionMapSnapshot, Cached>();

function cached(snapshot: RegionMapSnapshot): Cached {
  let entry = cache.get(snapshot);
  if (!entry) {
    const prepared = prepare(snapshot);
    const atBuild = projectRegions(snapshot, prepared, snapshot.buildYear);
    entry = { prepared, base: drawingBase(snapshot.regions, atBuild.regions), last: null };
    cache.set(snapshot, entry);
  }
  return entry;
}

/** The current year, held within the years the snapshot covers. */
export const defaultYear = ({ minYear, maxYear }: RegionMapSnapshot, now: Date): number =>
  Math.min(Math.max(now.getFullYear(), minYear), maxYear);

/** The map of one year. A pure function of its arguments; the last year asked of each snapshot is kept. */
export function projectRegionMap<S extends SnapshotRegion>(
  snapshot: RegionMapSnapshot<S>,
  year: number,
): RegionMapProjection<S> {
  if (year < snapshot.minYear || year > snapshot.maxYear) throw new Error(`year ${year} is outside the region map`);
  const entry = cached(snapshot);
  if (entry.last?.year !== year) {
    const { regions, rootIds } = projectRegions(snapshot, entry.prepared, year);
    entry.last = { year, tileset: snapshot.tileset, regions, rootIds, drawings: yearDrawings(entry.base, regions) };
  }
  // The cache is keyed by the snapshot, so what it holds was projected from regions of its type.
  return entry.last as RegionMapProjection<S>;
}
