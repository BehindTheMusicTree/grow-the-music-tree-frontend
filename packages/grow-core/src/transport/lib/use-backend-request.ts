"use client";

import { useCallback } from "react";

import { fetchWrapper } from "../fetch-wrapper";
import { markBackendReachable } from "../backend-reachability";

export type ResponseHook = (response: Response) => void | Promise<void>;

/**
 * Shared request path behind `useFetchWrapper` and `usePlaybackFetch`: URL building and backend
 * reachability, with an optional per-request `onResponse` hook. Knows nothing about playback.
 */
export const useBackendRequest = (getBackendBaseUrl: () => string) => {
  const request = useCallback(<T,>(
    backendEndpointOrUrl: string,
    fromBackend: boolean = true,
    options: RequestInit = {},
    queryParams?: Record<string, string | number | boolean>,
    expectBinary: boolean = false,
    onResponse?: ResponseHook,
  ) => {
    const baseUrl = getBackendBaseUrl().replace(/\/+$/, "");
    const endpointPath = String(backendEndpointOrUrl);
    if (fromBackend && endpointPath.startsWith("/")) {
      throw new Error(`Endpoint path must be relative (no leading slash). Got: "${endpointPath}".`);
    }
    const url = fromBackend ? (endpointPath ? `${baseUrl}/${endpointPath}` : baseUrl) : backendEndpointOrUrl;
    // A backend response proves the backend is reachable, so it dismisses the offline banner.
    // A third-party response says nothing about the backend.
    const handleResponse: ResponseHook = (response) => {
      if (fromBackend) markBackendReachable();
      return onResponse?.(response);
    };
    return fetchWrapper<T>(url, options, queryParams, expectBinary, baseUrl, handleResponse);
  }, [getBackendBaseUrl]);

  return { request };
};
