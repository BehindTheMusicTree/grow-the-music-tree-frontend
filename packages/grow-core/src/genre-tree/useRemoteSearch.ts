"use client";

import type { QueryKey } from "@tanstack/react-query";
import { INLINE_ERROR_META } from "../transport/lib/inline-error-meta";
import { useEffect, useState } from "react";
import type { z } from "zod";

import { useFetchWrapper } from "../transport/useFetchWrapper";
import { useQueryWithParse } from "../transport/lib/use-query-with-parse";

export const SEARCH_DEBOUNCE_MS = 250;
/** Mirrors the API's `SEARCH_QUERY_LEN_MIN`. */
export const SEARCH_QUERY_MIN_LENGTH = 2;

export interface UseRemoteSearchOptions<TSchema extends z.ZodTypeAny> {
  /** Builds the cache key from the debounced, trimmed query. */
  queryKey: (query: string) => QueryKey;
  endpoint: string;
  /** Builds the request params from the debounced, trimmed query. */
  params: (query: string) => Record<string, string | number | boolean>;
  schema: TSchema;
  context: string;
  text: string;
  /** Extra gate besides the minimum length, e.g. playback readiness. */
  enabled?: boolean;
  /** True when the `enabled` gate cannot open (e.g. the playback context failed); reported as an error, not a wait. */
  gateFailed?: boolean;
  /** Replaces the plain fetch, e.g. `usePlaybackFetch`'s `fetchBound` for country-dependent endpoints. */
  fetch?: ReturnType<typeof useFetchWrapper>["fetch"];
}

export interface UseRemoteSearchResult<T> {
  results: T[];
  isError: boolean;
  retry: () => void;
  /**
   * True once the debounced query has caught up with the typed one and its fetch has finished. Empty `results`
   * while settled is the only "no results" state.
   */
  settled: boolean;
  /** True from the first typed character past the minimum until results arrive or the search fails; covers the debounce. */
  pending: boolean;
}

/** Debounced typeahead against a search endpoint; the shared core of the artist, song and genre searches. */
export function useRemoteSearch<TSchema extends z.ZodType<unknown[]>>(
  getBackendBaseUrl: () => string,
  {
    queryKey, endpoint, params, schema, context, text, enabled: extraEnabled = true, gateFailed = false, fetch: fetchOverride,
  }: UseRemoteSearchOptions<TSchema>,
): UseRemoteSearchResult<z.infer<TSchema>[number]> {
  const { fetch: plainFetch } = useFetchWrapper(getBackendBaseUrl);
  const fetch = fetchOverride ?? plainFetch;
  const trimmed = text.trim();
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQuery(trimmed), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [trimmed]);

  const long = trimmed.length >= SEARCH_QUERY_MIN_LENGTH;
  const enabled = long && query === trimmed && extraEnabled;
  const { data, isFetching, isError, refetch } = useQueryWithParse({
    queryKey: queryKey(query),
    queryFn: ({ signal }) => fetch(endpoint, true, { signal }, params(query)),
    schema,
    context,
    enabled,
    // Each keystroke re-issues the search, so a failed one fails at once instead of waiting out a retry.
    retry: false,
    meta: INLINE_ERROR_META,
  });

  const settled = enabled && !isFetching;
  const failed = (enabled && isError) || (long && !extraEnabled && gateFailed);

  return {
    results: enabled ? ((data ?? []) as z.infer<TSchema>[number][]) : [],
    isError: failed,
    retry: refetch,
    settled,
    pending: long && !settled && !failed,
  };
}
