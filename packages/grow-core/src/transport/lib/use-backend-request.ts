"use client";

import { useCallback } from "react";
import { useConnectivityError } from "../connectivity-error-context";
import { useSession } from "../../auth/SessionContext";
import { BackendError, AuthRequired } from "../app-errors/app-error";
import { markBackendReachable } from "../backend-reachability";
import { fetchWrapper as rawFetch } from "../fetch-wrapper";
import { createAppErrorFromErrorCode } from "../app-errors/app-error-factory";
import { ErrorCode } from "../app-errors/app-error-codes";

export type ResponseHook = (response: Response) => void | Promise<void>;

/**
 * Shared request path behind `useFetchWrapper` and `usePlaybackFetch`: auth, error handling and URL
 * building, with an optional per-request `onResponse` hook. Knows nothing about playback.
 */
export const useBackendRequest = (getBackendBaseUrl: () => string) => {
  const { setConnectivityError } = useConnectivityError();
  const { clearSession, session, sessionRestored } = useSession();

  // Only auth failures reach the global connectivity state. Every other error is returned to its caller,
  // which renders it in place. fetchWrapper rethrows regardless, so this handler only sets state.
  const handleAuthError = useCallback((error: Error) => {
    if (error instanceof AuthRequired) {
      clearSession();
      setConnectivityError(error);
    } else if (error instanceof BackendError && error.code === ErrorCode.BACKEND_SPOTIFY_AUTHORIZATION_REQUIRED) {
      setConnectivityError(error);
    }
  }, [clearSession, setConnectivityError]);

  const handleMissingRequiredSession = () => {
    if (!sessionRestored) return;
    setConnectivityError(createAppErrorFromErrorCode(ErrorCode.SESSION_REQUIRED));
  };

  const request = useCallback(<T,>(
    backendEndpointOrUrl: string,
    fromBackend: boolean = true,
    requiresAuth: boolean = true,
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
    return rawFetch<T>(
      url,
      requiresAuth,
      options,
      session?.accessToken || undefined,
      queryParams,
      handleMissingRequiredSession,
      handleAuthError,
      expectBinary,
      baseUrl,
      handleResponse,
    );
  }, [session?.accessToken, handleAuthError, getBackendBaseUrl, sessionRestored, setConnectivityError]);

  return { request };
};
