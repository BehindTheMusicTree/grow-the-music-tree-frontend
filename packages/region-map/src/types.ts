export type Camera = { lng: number; lat: number; zoom: number };

/** The regions to frame; none frames the world. A new `seq` repeats the request. */
export type FocusRequest = { ids: readonly string[]; seq: number };

export const WORLD_ID = "world";

export const REGION_KINDS = ["macro_region", "country", "subdivision", "cultural_region", "district", "city"] as const;
export const PARENT_RELATIONS = ["political", "cultural"] as const;

export type RegionKind = (typeof REGION_KINDS)[number];
export type ParentRelation = (typeof PARENT_RELATIONS)[number];
export type ParentLink = { id: string; relation: ParentRelation };

/** A region of the dated graph, whatever the year. A host may carry more fields: the projection keeps them. */
export type SnapshotRegion = {
  id: string;
  name: string;
  kind: RegionKind;
  isoCode?: string;
  startYear: number | null;
  endYear: number | null;
  parents: readonly ParentLink[];
  /** Null when the region has no boundary to draw. */
  drawingId: string | null;
  bbox: [number, number, number, number] | null;
  mainBbox: [number, number, number, number] | null;
  centroid: [number, number] | null;
  songCount: number;
  genreCount: number;
};

export type RegionMapSnapshot<S extends SnapshotRegion = SnapshotRegion> = {
  tileset: string;
  buildYear: number;
  minYear: number;
  maxYear: number;
  regions: readonly S[];
};

/** A region as it stands in one year: only active links, and what they imply. */
export type Projected<S extends SnapshotRegion> = S & {
  /** Active and not redundant, the preferred one first; `world` included. */
  parents: readonly ParentLink[];
  childIds: readonly string[];
  cityIds: readonly string[];
  zoneIds: readonly string[];
  depth: number;
  drillable: boolean;
};

export type MapRegion = Projected<SnapshotRegion>;
