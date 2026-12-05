"use client";

import { useMemo } from "react";
import { useRegionGenreLexicon, type RegionGenreLexiconEntry } from "@behindthemusictree/app-kit/genre-tree";
import { getGrowBackendBaseUrl } from "@lib/site-urls";

type RegionLexicon = { entries: readonly RegionGenreLexiconEntry[]; isError: boolean; isPending: boolean };

/**
 * The lexicon typed from the installed grow-api schema, which the hook parses with at runtime.
 * app-kit 44.0.4 declares its return with the fields of the grow-api it was built against, without `itemId`.
 */
export function useRegionLexicon(enabled: boolean): RegionLexicon {
  return useRegionGenreLexicon(getGrowBackendBaseUrl, enabled) as unknown as RegionLexicon;
}

export type RegionLexiconLookup = {
  /** Undefined while loading or without an item ID, null when the lexicon has no such genre. */
  data: RegionGenreLexiconEntry | null | undefined;
  isError: boolean;
};

// Every region panel genre reads the same cached lexicon, so the index is built once per response.
const byItemIdCache = new WeakMap<readonly RegionGenreLexiconEntry[], Map<string, RegionGenreLexiconEntry>>();

function byItemId(entries: readonly RegionGenreLexiconEntry[]) {
  let map = byItemIdCache.get(entries);
  if (!map) byItemIdCache.set(entries, (map = new Map(entries.map((entry) => [entry.itemId, entry]))));
  return map;
}

/** Resolves a region map item ID (a QID or a `LOCAL:` graph ID) to its genre through the map's lexicon. */
export function useRegionLexiconEntry(itemId: string | null): RegionLexiconLookup {
  const lexicon = useRegionLexicon(itemId !== null);
  return useMemo(() => {
    if (itemId === null) return { data: undefined, isError: false };
    if (lexicon.isError) return { data: undefined, isError: true };
    if (lexicon.isPending) return { data: undefined, isError: false };
    return { data: byItemId(lexicon.entries).get(itemId) ?? null, isError: false };
  }, [itemId, lexicon.entries, lexicon.isError, lexicon.isPending]);
}
