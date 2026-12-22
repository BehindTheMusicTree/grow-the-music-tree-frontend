"use client";

import { useMemo } from "react";
import {
  useRegionGenreLexicon,
  type RegionGenreLexicon,
  type RegionGenreLexiconEntry,
} from "@behindthemusictree/grow-core/genre-tree";
import { getGrowBackendBaseUrl } from "@lib/site-urls";

/** The region map lexicon from the Grow backend. */
export function useRegionLexicon(enabled: boolean): RegionGenreLexicon {
  return useRegionGenreLexicon(getGrowBackendBaseUrl, enabled);
}

export type RegionLexiconLookup = {
  /** Undefined while loading or without an item ID, null when the lexicon has no such genre. */
  data: RegionGenreLexiconEntry | null | undefined;
  isError: boolean;
  retry: () => void;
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
    if (itemId === null) return { data: undefined, isError: false, retry: lexicon.retry };
    if (lexicon.isError) return { data: undefined, isError: true, retry: lexicon.retry };
    if (lexicon.isPending) return { data: undefined, isError: false, retry: lexicon.retry };
    return { data: byItemId(lexicon.entries).get(itemId) ?? null, isError: false, retry: lexicon.retry };
  }, [itemId, lexicon.entries, lexicon.isError, lexicon.isPending, lexicon.retry]);
}
