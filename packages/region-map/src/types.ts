export type Camera = { lng: number; lat: number; zoom: number };

/** The regions to frame; none frames the world. A new `seq` repeats the request. */
export type FocusRequest = { ids: readonly string[]; seq: number };

export type MapRegion = {
  id: string;
  name: string;
  kind: string;
  parentId: string | null;
  isoCode?: string;
  childIds: readonly string[];
  zoneIds: readonly string[];
  bbox: [number, number, number, number] | null;
  mainBbox: [number, number, number, number] | null;
  centroid: [number, number] | null;
  boundaryStatus: "available" | "missing";
  songCount: number;
  genreCount: number;
};
