import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import type { FailureSource } from "./backend-failure";
import { reportBackendFailure } from "./backend-failure-reporter";
import { AUTH_DETAIL_ERROR_CODES, ErrorCode } from "./app-errors/app-error-codes";
import { AuthRequired, BackendError, BadRequestError, ClientError, NetworkError, isNotFoundError } from "./app-errors/app-error";
import { markBackendUnreachable } from "./backend-reachability";
import { hasInlineErrorDisplay } from "./lib/inline-error-meta";
import { readRetry } from "./lib/resource-result";

export type FallbackErrorNotifier = (error: Error, source: FailureSource) => void;

// Network failures belong to the offline banner, and client errors and aborted calls are handled
// where they happen. A read that fails on auth stays silent, but a user's action must never fail without a message.
export const isFallbackToastable = (error: unknown, source: FailureSource): boolean => {
  if (error instanceof ClientError || error instanceof BadRequestError) return false;
  if (source === "query" && error instanceof AuthRequired) return false;
  if (error instanceof NetworkError) return false;
  // An aborted call was cancelled by its owner (navigation, unmount), not failed.
  if (error instanceof DOMException && error.name === "AbortError") return false;
  if (error instanceof BackendError) {
    if (source === "query" && (AUTH_DETAIL_ERROR_CODES.includes(error.code) || isNotFoundError(error))) return false;
  }
  return true;
};

// An aborted call says nothing about the backend, so only a real network failure shows the offline banner.
const markUnreachableIfNetwork = (error: unknown) => {
  if (error instanceof NetworkError && error.code !== ErrorCode.NETWORK_ABORT_ERROR) markBackendUnreachable();
};

export const createQueryClient = ({ onFallbackError }: { onFallbackError: FallbackErrorNotifier }) =>
  new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        reportBackendFailure(error, "query");
        markUnreachableIfNetwork(error);
        // A query nobody watches (a prefetch, or a stale entry after the user moved on) must not toast.
        if (hasInlineErrorDisplay(query.meta) || query.getObserversCount() === 0) return;
        if (isFallbackToastable(error, "query")) onFallbackError(error, "query");
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, _variables, _context, mutation) => {
        reportBackendFailure(error, "mutation");
        markUnreachableIfNetwork(error);
        if (hasInlineErrorDisplay(mutation.meta)) return;
        if (isFallbackToastable(error, "mutation")) onFallbackError(error, "mutation");
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 60 * 1000, // 1 minute
        retry: readRetry,
      },
    },
  });
