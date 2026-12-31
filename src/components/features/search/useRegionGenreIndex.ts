import { useMemo } from "react";
import type { RegionGenreLexiconEntry } from "@behindthemusictree/grow-core/genre-tree";
import type { Region } from "@schemas/api/region-map";

export type RegionGenreEntry = {
  genre: RegionGenreLexiconEntry;
  /** Every region listing the genre: its own overviews first, then regional or tradition, then global, then unknown relations, by name. */
  regions: readonly Region[];
  /** The genre is the "Music of X" of at least one region. */
  isOverview: boolean;
};

const RELATION_RANK: Partial<Record<string, number>> = { regional: 0, tradition: 0, global: 1 };
const UNKNOWN_RELATION_RANK = 2;
// An overview is the region's own "Music of X": it outranks every genre listing.
const OVERVIEW_RANK = -1;

/** Resolves the regions' item IDs (QIDs or `LOCAL:` graph IDs) to lexicon genres, each with all the regions that list it. */
export function buildRegionGenreEntries(regions: ReadonlyMap<string, Region>, lexicon: readonly RegionGenreLexiconEntry[]): RegionGenreEntry[] {
  const byItemId = new Map(lexicon.map((entry) => [entry.itemId, entry]));
  const found = new Map<string, { genre: RegionGenreLexiconEntry; ranks: Map<Region, number> }>();

  const offer = (itemId: string, region: Region, rank: number) => {
    const genre = byItemId.get(itemId);
    if (!genre) return;
    let held = found.get(genre.uuid);
    if (!held) found.set(genre.uuid, (held = { genre, ranks: new Map() }));
    const previous = held.ranks.get(region);
    if (previous === undefined || rank < previous) held.ranks.set(region, rank);
  };

  for (const region of Array.from(regions.values())) {
    if (region.overviewItemId) offer(region.overviewItemId, region, OVERVIEW_RANK);
    for (const { itemId, relation } of region.genres) offer(itemId, region, RELATION_RANK[relation] ?? UNKNOWN_RELATION_RANK);
  }
  return Array.from(found.values()).map(({ genre, ranks }) => ({
    genre,
    regions: Array.from(ranks.keys()).sort(
      (a, b) => (ranks.get(a) as number) - (ranks.get(b) as number) || a.name.localeCompare(b.name),
    ),
    isOverview: Array.from(ranks.values()).includes(OVERVIEW_RANK),
  }));
}

export function useRegionGenreIndex(regions: ReadonlyMap<string, Region> | null | undefined, lexicon: readonly RegionGenreLexiconEntry[]) {
  return useMemo(() => (regions ? buildRegionGenreEntries(regions, lexicon) : []), [regions, lexicon]);
}
