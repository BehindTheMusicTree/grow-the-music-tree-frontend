import { useMemo } from "react";
import { SEARCH_QUERY_MIN_LENGTH, createNameIndex, rankNameIndex } from "@behindthemusictree/grow-core/genre-tree";
import { searchStatus, type SearchGroup } from "@behindthemusictree/grow-ui/genre-tree";
import { WORLD_ID, type Region, type RegionKind } from "@schemas/api/region-map";
import type { RegionGenreEntry } from "./useRegionGenreIndex";

const MAX_LOCAL_RESULTS = 8;

const KIND_LABEL: Record<RegionKind, string> = {
  country: "Country",
  subdivision: "Region",
  macro_region: "Macro-region",
  cultural_region: "Cultural region",
  district: "District",
  city: "City",
};

/** The name of the preferred parent below the world. */
const parentName = (region: Region, regions: ReadonlyMap<string, Region> | null) => {
  const parent = region.parents.find(({ id }) => id !== WORLD_ID);
  return parent && regions?.get(parent.id)?.name;
};

type Source = { ready: boolean; isError: boolean; retry?: () => void };

const Option = ({ name, detail }: { name: string; detail?: string }) => (
  <span className="flex min-w-0 flex-col">
    <span className="truncate">{name}</span>
    {detail && <span className="truncate text-caption text-gray-500">{detail}</span>}
  </span>
);

/** Places from the region index, ranked like the API's typeahead. Undefined until the query is long enough. */
export function usePlaceSearchGroup(
  regions: ReadonlyMap<string, Region> | null,
  source: Source,
  text: string,
  onSelect: (region: Region) => void,
): SearchGroup | undefined {
  const query = text.trim();
  const index = useMemo(() => createNameIndex(regions ? Array.from(regions.values()) : [], (region) => region.name), [regions]);
  return useMemo(() => {
    if (query.length < SEARCH_QUERY_MIN_LENGTH) return undefined;
    const hits = rankNameIndex(index, query, MAX_LOCAL_RESULTS);
    return {
      key: "places",
      label: "Places",
      loading: !source.ready && !source.isError,
      status: searchStatus({ isError: source.isError, settled: source.ready }, hits.length, "places"),
      onRetry: source.isError ? source.retry : undefined,
      items: hits.map((region) => ({
        key: region.id,
        content: (
          <Option
            name={region.name}
            detail={[KIND_LABEL[region.kind], parentName(region, regions)].filter(Boolean).join(" · ")}
          />
        ),
        onSelect: () => onSelect(region),
      })),
    };
  }, [query, regions, index, source.ready, source.isError, source.retry, onSelect]);
}

const SHOWN_REGIONS = 2;

const regionNames = (regions: readonly Region[]) =>
  regions.slice(0, SHOWN_REGIONS).map((region) => region.name).join(" · ") +
  (regions.length > SHOWN_REGIONS ? ` +${regions.length - SHOWN_REGIONS}` : "");

/** Overviews and regional, tradition and global genres linked to a region, ranked locally. */
export function useRegionGenreSearchGroup(
  entries: readonly RegionGenreEntry[],
  source: Source,
  text: string,
  onSelect: (entry: RegionGenreEntry) => void,
): SearchGroup | undefined {
  const query = text.trim();
  const index = useMemo(() => createNameIndex(entries, (entry) => entry.genre.name, (entry) => entry.genre.viewsCount), [entries]);
  return useMemo(() => {
    if (query.length < SEARCH_QUERY_MIN_LENGTH) return undefined;
    const hits = rankNameIndex(index, query, MAX_LOCAL_RESULTS);
    return {
      key: "region-genres",
      label: "Genres",
      loading: !source.ready && !source.isError,
      status: searchStatus({ isError: source.isError, settled: source.ready }, hits.length, "genres"),
      onRetry: source.isError ? source.retry : undefined,
      items: hits.map((entry) => ({
        key: entry.genre.uuid,
        content: (
          <Option
            name={entry.genre.name}
            detail={`${regionNames(entry.regions)}${entry.genre.isUmbrella ? " · umbrella" : ""}`}
          />
        ),
        onSelect: () => onSelect(entry),
      })),
    };
  }, [query, index, source.ready, source.isError, source.retry, onSelect]);
}
