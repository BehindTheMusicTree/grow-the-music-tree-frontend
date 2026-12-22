"use client";

import type { PlaceholderDataFunction, QueryFunctionContext, UseQueryOptions } from "@tanstack/react-query";
import { useCallback } from "react";
import { z } from "zod";
import { usePlaybackContext } from "../PlaybackContext";
import { isStalePlaybackRetryable } from "../playback-stale";
import { usePlaybackFetch } from "../usePlaybackFetch";
import { useQueryWithParse } from "./use-query-with-parse";

type PlaybackFetch = ReturnType<typeof usePlaybackFetch>["fetchBound"];

type UsePlaybackQueryOptions<T> = Omit<UseQueryOptions<T, Error, T>, "queryFn" | "queryKey" | "retry" | "retryDelay" | "placeholderData"> & {
  placeholderData?: NoInfer<T | PlaceholderDataFunction<T>>;
  queryKey: readonly unknown[];
  getBackendBaseUrl: () => string;
  /** Receives `fetchBound`, which aborts if the playback context changed mid-flight. */
  queryFn: (fetchBound: PlaybackFetch, context: QueryFunctionContext) => Promise<unknown>;
  schema: z.ZodType<T, unknown>;
  context?: string;
  /** Consulted for every failure except the one stale-context retry this hook adds. */
  retry?: (failureCount: number, error: Error) => boolean;
};

function isPlaceholderFunction<T>(value: unknown): value is PlaceholderDataFunction<T> {
  return typeof value === "function";
}

/**
 * `useQueryWithParse` for country-dependent reads: appends `playback.key` to the key, waits for the
 * context to be ready, and retries once with no delay when a request was aborted as stale (which
 * also covers a country mismatch where the key does not change).
 *
 * A function `placeholderData` only receives data that was loaded under the current playback key, so
 * results from another country never show as placeholders.
 */
export function usePlaybackQuery<T>({
  queryKey, getBackendBaseUrl, queryFn, enabled = true, retry, placeholderData, ...options
}: UsePlaybackQueryOptions<T>) {
  const playback = usePlaybackContext();
  const { fetchBound } = usePlaybackFetch(getBackendBaseUrl);
  const run = useCallback((context: QueryFunctionContext) => queryFn(fetchBound, context), [queryFn, fetchBound]);

  const scopedPlaceholder: PlaceholderDataFunction<T> | T | undefined = isPlaceholderFunction<T>(placeholderData)
    ? (previousData, previousQuery) =>
        playback.key !== null && previousQuery?.queryKey.at(-1) === playback.key ? placeholderData(previousData, previousQuery) : undefined
    : placeholderData;

  return useQueryWithParse({
    ...options,
    queryKey: [...queryKey, ...(playback.key ? [playback.key] : [])],
    queryFn: run,
    placeholderData: scopedPlaceholder as UseQueryOptions<T, Error, T>["placeholderData"],
    enabled: typeof enabled === "function" ? (query) => playback.ready && enabled(query) : enabled && playback.ready,
    retry: (failureCount, error) =>
      (failureCount < 1 && isStalePlaybackRetryable(error))
      || (retry?.(failureCount, error) ?? false),
    retryDelay: 0,
  });
}
