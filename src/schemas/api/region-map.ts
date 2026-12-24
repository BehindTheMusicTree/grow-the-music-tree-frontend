import { knownOrFallback, zGrowResponseRegionMap } from "@behindthemusictree/grow-api";
import { z } from "zod";

export const WORLD_ID = "world";

export const REGION_KINDS = ["country", "admin_unit", "zone", "city"] as const;
export const REGION_GENRE_RELATIONS = ["global", "regional", "tradition"] as const;

export type KnownRegionKind = (typeof REGION_KINDS)[number];
type KnownRegionGenreRelation = (typeof REGION_GENRE_RELATIONS)[number];
/** Open: a value the API adds later is kept as is, and no consumer may assume the known set is exhaustive. */
export type RegionKind = KnownRegionKind | (string & {});
export type RegionGenreRelation = KnownRegionGenreRelation | (string & {});

const NonEmpty = z.string().min(1);
const Position = z.tuple([z.number(), z.number()]);
const Bbox = z.tuple([z.number(), z.number(), z.number(), z.number()]);

/** Indexes archived before the current contract. Unknown keys are ignored. */
const ArchiveRegionSchema = z
  .looseObject({
    id: NonEmpty,
    name: NonEmpty,
    kind: NonEmpty,
    parentId: z.string().nullable(),
    isoCode: z.string().regex(/^[A-Z]{2}$/).optional(),
    childIds: z.array(NonEmpty),
    zoneIds: z.array(NonEmpty),
    cityIds: z.array(NonEmpty).optional(),
    boundaryStatus: z.enum(["available", "missing"]).optional(),
    bbox: Bbox.nullable(),
    mainBbox: Bbox.nullable().optional(),
    centroid: Position.nullable(),
    drillable: z.boolean().optional(),
    overviewItemId: NonEmpty.nullable(),
    inheritedOverviewItemId: NonEmpty.nullable().optional(),
    genres: z.array(z.looseObject({ itemId: NonEmpty, relation: NonEmpty })),
    songCount: z.number().int().min(0),
    genreCount: z.number().int().min(0),
  })
  .refine((region) => region.boundaryStatus === undefined || (region.boundaryStatus === "missing") === (region.bbox === null), {
    message: "Boundary status and coordinates disagree",
  });

const ArchiveRegionMapSchema = z.looseObject({
  regions: z.array(ArchiveRegionSchema).min(1),
  tileset: z.string().regex(/^[0-9a-f]{64}$/),
  worldChildIds: z.array(NonEmpty).optional(),
  worldZoneIds: z.array(NonEmpty).optional(),
  sources: zGrowResponseRegionMap.shape.sources.optional(),
});

type ArchiveRegion = z.output<typeof ArchiveRegionSchema>;
type CurrentRegion = z.output<typeof zGrowResponseRegionMap>["regions"][number];
/** Credits and licensing of the geometries the map draws. */
export type RegionGeography = NonNullable<z.output<typeof zGrowResponseRegionMap>["sources"]>["geography"];

/**
 * The API serves stored maps byte for byte, so a map without `sources` is a legacy one that predates the current
 * contract, whatever else it carries. The relation vocabulary marks the generation too: `canonical` was renamed
 * `global`. Production's archive carries the world arrays but lacks `inheritedOverviewItemId`, so the arrays alone
 * would misclassify it.
 */
function isArchive(raw: unknown): boolean {
  const index = raw as
    | { worldChildIds?: unknown; worldZoneIds?: unknown; regions?: unknown; sources?: unknown }
    | null
    | undefined;
  if (index?.sources === undefined) return true;
  if (!Array.isArray(index?.worldChildIds) || !Array.isArray(index.worldZoneIds)) return true;
  return (
    Array.isArray(index.regions) &&
    index.regions.some((region: { genres?: unknown } | null) =>
      Array.isArray(region?.genres)
        ? region.genres.some((genre: { relation?: unknown } | null) => genre?.relation === "canonical")
        : false,
    )
  );
}

function normalizeRegion(region: ArchiveRegion | CurrentRegion) {
  const bbox = region.bbox as [number, number, number, number] | null;
  const mainBbox = region.mainBbox as [number, number, number, number] | null | undefined;
  // Only archived indexes carry `drillable`; the current contract derives it from `childIds`.
  const archiveDrillable = (region as { drillable?: unknown }).drillable;
  return {
    id: region.id,
    name: region.name,
    kind: knownOrFallback(region.kind, REGION_KINDS, region.kind) as RegionKind,
    // A lineage head's dates include predecessors. Only standalone dated countries are former states.
    isFormerState: region.kind === "country" && region.members === undefined && typeof region.endYear === "number" && Number.isInteger(region.endYear),
    parentId: region.parentId,
    isoCode: region.isoCode,
    childIds: region.childIds,
    zoneIds: region.zoneIds,
    cityIds: region.cityIds,
    bbox,
    mainBbox: mainBbox === undefined ? bbox : mainBbox,
    centroid: region.centroid as [number, number] | null,
    boundaryStatus: bbox === null ? ("missing" as const) : ("available" as const),
    drillable: typeof archiveDrillable === "boolean" ? archiveDrillable : region.childIds.length > 0,
    overviewItemId: region.overviewItemId,
    // Absent from archives. The pipeline owns the inheritance rule, so it is not recomputed here.
    inheritedOverviewItemId: region.inheritedOverviewItemId ?? null,
    genres: region.genres.map(({ itemId, relation }) => {
      const renamed = relation === "canonical" ? "global" : relation;
      return { itemId, relation: knownOrFallback(renamed, REGION_GENRE_RELATIONS, renamed) as RegionGenreRelation };
    }),
    songCount: region.songCount,
    genreCount: region.genreCount,
  };
}

/**
 * Reads grow-api's region map index: the current contract, or an archived one, into one shape for the app. The branch
 * is chosen up front, with no retry, so a current index that breaks its contract fails instead of being read leniently.
 * Drop the archive branch once every environment serves a current index.
 */
export const RegionMapIndexSchema = z
  .unknown()
  .transform((raw, ctx) => {
    const parsed = (isArchive(raw) ? ArchiveRegionMapSchema : zGrowResponseRegionMap).safeParse(raw);
    if (!parsed.success) {
      for (const { path, message } of parsed.error.issues) ctx.addIssue({ code: "custom", path, message });
      return z.NEVER;
    }
    const regions = (parsed.data.regions as (ArchiveRegion | CurrentRegion)[]).map(normalizeRegion);
    return {
      regions,
      tileset: parsed.data.tileset,
      // Null only for an archive, which predates the credits.
      geography: parsed.data.sources?.geography ?? null,
      // An archive without the world arrays implied the world level through `parentId`.
      worldChildIds:
        parsed.data.worldChildIds ?? regions.filter((region) => region.parentId === WORLD_ID).map((region) => region.id),
      worldZoneIds:
        parsed.data.worldZoneIds ??
        regions.filter((region) => region.kind === "zone" && region.parentId === null).map((region) => region.id),
    };
  })
  .superRefine(({ regions }, ctx) => {
    regions.forEach((region, index) => {
      if ((region.bbox === null) !== (region.centroid === null)) {
        ctx.addIssue({ code: "custom", path: ["regions", index], message: "bbox and centroid must both be null or both be set" });
      }
      if ((region.mainBbox === null) !== (region.bbox === null)) {
        ctx.addIssue({ code: "custom", path: ["regions", index], message: "mainBbox and bbox must both be null or both be set" });
      }
    });
  });

export type RegionMapIndex = z.output<typeof RegionMapIndexSchema>;
export type Region = RegionMapIndex["regions"][number];
