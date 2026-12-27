import { knownOrFallback, zGrowResponseRegionMapGraph } from "@behindthemusictree/grow-api";
import { z } from "zod";

export const WORLD_ID = "world";

export const REGION_KINDS = ["macro_region", "country", "subdivision", "cultural_region", "district", "city"] as const;
export const PARENT_RELATIONS = ["political", "cultural"] as const;
export const REGION_GENRE_RELATIONS = ["global", "regional", "tradition"] as const;

export type RegionKind = (typeof REGION_KINDS)[number];
export type ParentRelation = (typeof PARENT_RELATIONS)[number];
type KnownRegionGenreRelation = (typeof REGION_GENRE_RELATIONS)[number];
/** Open: a value the API adds later is kept as is, and no consumer may assume the known set is exhaustive. */
export type RegionGenreRelation = KnownRegionGenreRelation | (string & {});

export type ParentLink = { id: string; relation: ParentRelation };

type GraphRegion = z.output<typeof zGrowResponseRegionMapGraph>["regions"][number];
/** Credits and licensing of the geometries the map draws. */
export type RegionGeography = z.output<typeof zGrowResponseRegionMapGraph>["sources"]["geography"];

// The generated schema leaves `kind` and `relation` open, and checks no reference between regions.
const Graph = zGrowResponseRegionMapGraph.superRefine(({ buildYear, minYear, maxYear, regions }, ctx) => {
  const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: "custom", path, message });
  if (buildYear < minYear || buildYear > maxYear) issue(["buildYear"], "buildYear is outside the selectable years");
  const ids = new Set<string>();
  regions.forEach(({ id }, index) => {
    if (ids.has(id)) issue(["regions", index, "id"], `duplicate region id ${id}`);
    ids.add(id);
  });
  regions.forEach((region, index) => {
    const at = (key: string) => ["regions", index, key];
    if (!(REGION_KINDS as readonly string[]).includes(region.kind)) issue(at("kind"), `unknown kind ${region.kind}`);
    for (const parent of region.parents) {
      if (!(PARENT_RELATIONS as readonly string[]).includes(parent.relation)) issue(at("parents"), `unknown relation ${parent.relation}`);
      if (parent.id !== WORLD_ID && !ids.has(parent.id)) issue(at("parents"), `unknown parent ${parent.id}`);
    }
    const drawn = region.drawingId !== null;
    if ((region.bbox !== null) !== drawn || (region.centroid !== null) !== drawn) {
      issue(at("drawingId"), "drawingId, bbox and centroid must all be null or all be set");
    }
    if (!drawn && region.mainBbox !== undefined) issue(at("mainBbox"), "an undrawn region has no mainBbox");
  });
});

function normalizeRegion(region: GraphRegion) {
  const bbox = region.bbox as [number, number, number, number] | null;
  return {
    id: region.id,
    name: region.name,
    kind: region.kind as RegionKind,
    isoCode: region.isoCode,
    startYear: region.startYear,
    endYear: region.endYear,
    parents: region.parents as ParentLink[],
    drawingId: region.drawingId,
    bbox,
    mainBbox: (region.mainBbox as [number, number, number, number] | undefined) ?? bbox,
    centroid: region.centroid as [number, number] | null,
    boundaryStatus: bbox === null ? ("missing" as const) : ("available" as const),
    overviewItemId: region.overviewItemId,
    inheritedOverviewItemId: region.inheritedOverviewItemId,
    genres: region.genres.map(({ itemId, relation }) => ({
      itemId,
      relation: knownOrFallback(relation, REGION_GENRE_RELATIONS, relation) as RegionGenreRelation,
    })),
    songCount: region.songCount,
    genreCount: region.genreCount,
  };
}

/** Reads grow-api's dated region graph, version 2. The year's map is derived from it by `projectRegionMap`. */
export const RegionMapIndexSchema = Graph.transform((graph) => ({
  tileset: graph.tileset,
  buildYear: graph.buildYear,
  minYear: graph.minYear,
  maxYear: graph.maxYear,
  geography: graph.sources.geography,
  regions: graph.regions.map(normalizeRegion),
}));

export type RegionMapSnapshot = z.output<typeof RegionMapIndexSchema>;
export type SnapshotRegion = RegionMapSnapshot["regions"][number];

/** A region as it stands in one year: only active links, and what they imply. */
export type Region = SnapshotRegion & {
  /** Active and not redundant, the preferred one first; `world` included. */
  parents: readonly ParentLink[];
  childIds: readonly string[];
  cityIds: readonly string[];
  zoneIds: readonly string[];
  depth: number;
  drillable: boolean;
};
