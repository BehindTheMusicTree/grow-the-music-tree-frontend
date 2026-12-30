import type { ParentLink, RegionMapSnapshot, SnapshotRegion } from "./types";

const BOX: [number, number, number, number] = [-5, 42, 8, 51];

const political = (id: string): ParentLink => ({ id, relation: "political" });
const cultural = (id: string): ParentLink => ({ id, relation: "cultural" });

const region = (
  id: string,
  name: string,
  kind: SnapshotRegion["kind"],
  parents: ParentLink[],
  songCount: number,
): SnapshotRegion => ({
  id,
  name,
  kind,
  startYear: null,
  endYear: null,
  parents,
  drawingId: id,
  bbox: BOX,
  mainBbox: BOX,
  centroid: [2, 46],
  songCount,
  genreCount: songCount > 0 ? 1 : 0,
});

export const snapshot = (regions: SnapshotRegion[]): RegionMapSnapshot => ({
  tileset: "d".repeat(64),
  buildYear: 2026,
  minYear: 1600,
  maxYear: 2026,
  regions,
});

export const world = snapshot([
  region("Q142", "France", "country", [cultural("world")], 120),
  region("Q12130", "Brittany", "subdivision", [political("Q142"), cultural("Q236626")], 40),
  region("Q183", "Germany", "country", [cultural("world")], 0),
  region("Q236626", "Celtic nations", "cultural_region", [cultural("world")], 40),
]);
