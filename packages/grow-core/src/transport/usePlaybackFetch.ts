"use client";

import { useCallback } from "react";
import { usePlaybackContext } from "./PlaybackContext";
import { useBackendRequest } from "./lib/use-backend-request";
import { PlaybackCountryMismatch } from "./playback-stale";

const stale = () => new DOMException("Playback context changed", "AbortError");

/**
 * Fetches for responses that depend on the viewer's playback country. Same positional arguments as
 * `useFetchWrapper`'s `fetch`.
 *
 * - `fetchBound`: tied to the context of the render that created it; aborts (AbortError) if the
 *   context changed meanwhile, or rejects with `PlaybackCountryMismatch` when the country did not
 *   settle after a refresh. For queries, whose key carries `playback.key` and so re-runs.
 * - `fetchLatest`: adopts the refreshed context. For explicit play intents that have no query key to
 *   re-run them. A changed context retries once; a country that did not settle rejects at once with
 *   `PlaybackCountryMismatch`, as does a changed context on the final attempt, so the play reports it.
 */
export const usePlaybackFetch = (getBackendBaseUrl: () => string) => {
  const playback = usePlaybackContext();
  const { request } = useBackendRequest(getBackendBaseUrl);

  const run = useCallback(<T,>(
    adoptRefreshed: boolean,
    backendEndpointOrUrl: string,
    fromBackend: boolean,
    requiresAuth: boolean,
    options: RequestInit,
    queryParams: Record<string, string | number | boolean> | undefined,
    expectBinary: boolean,
  ) => {
    const perform = async (retryContextChange: boolean): Promise<T | null> => {
      // An explicit play has no retry left on its final attempt, so a changed context is reported, not cancelled silently.
      const staleError = () => (adoptRefreshed && !retryContextChange ? new PlaybackCountryMismatch() : stale());
      let requestContext = { key: playback.key, country: playback.country };
      await playback.refresh();
      if (adoptRefreshed) requestContext = playback.snapshot();
      if (!playback.isCurrent(requestContext.key)) throw staleError();
      try {
        const result = await request<T>(
          backendEndpointOrUrl, fromBackend, requiresAuth, options, queryParams, expectBinary,
          async (response) => {
            const responseCountry = response.headers.get("x-playback-country");
            if (playback.key !== null && responseCountry !== null && responseCountry !== (requestContext.country ?? "unknown")) {
              await playback.refresh(true);
              if (playback.isCurrent(requestContext.key)) throw new PlaybackCountryMismatch();
              throw staleError();
            }
            if (!playback.isCurrent(requestContext.key)) throw staleError();
          },
        );
        if (!playback.isCurrent(requestContext.key)) throw staleError();
        return result;
      } catch (error) {
        if (retryContextChange && error instanceof DOMException && error.name === "AbortError"
          && !playback.isCurrent(requestContext.key)) {
          return perform(false);
        }
        throw error;
      }
    };
    return perform(adoptRefreshed);
  }, [playback, request]);

  const fetchBound = useCallback(<T,>(
    backendEndpointOrUrl: string,
    fromBackend: boolean = true,
    requiresAuth: boolean = true,
    options: RequestInit = {},
    queryParams?: Record<string, string | number | boolean>,
    expectBinary: boolean = false,
  ) => run<T>(false, backendEndpointOrUrl, fromBackend, requiresAuth, options, queryParams, expectBinary), [run]);

  const fetchLatest = useCallback(<T,>(
    backendEndpointOrUrl: string,
    fromBackend: boolean = true,
    requiresAuth: boolean = true,
    options: RequestInit = {},
    queryParams?: Record<string, string | number | boolean>,
    expectBinary: boolean = false,
  ) => run<T>(true, backendEndpointOrUrl, fromBackend, requiresAuth, options, queryParams, expectBinary), [run]);

  return { fetchBound, fetchLatest };
};
