import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { classifyBackendFailure, type BackendFailure, type FailureSource } from "./backend-failure";
import { AUTH_DETAIL_ERROR_CODES, ErrorCode } from "./app-errors/app-error-codes";
import { AuthRequired, BackendError, BadRequestError, ClientError, NetworkError, isNotFoundError } from "./app-errors/app-error";
import { markBackendUnreachable } from "./backend-reachability";
import { hasInlineErrorDisplay } from "./lib/inline-error-meta";
import { readRetry } from "./lib/resource-result";

export type FallbackErrorNotifier = (error: Error, source: FailureSource) => void;

// Auth has its own popup, network failures belong to the offline banner, and client errors and
// aborted calls are handled where they happen, so none of them gets a fallback toast.
export const isFallbackToastable = (error: unknown, source: FailureSource): boolean => {
  if (error instanceof AuthRequired || error instanceof ClientError || error instanceof BadRequestError) return false;
  if (error instanceof NetworkError) return false;
  // An aborted call was cancelled by its owner (navigation, unmount), not failed.
  if (error instanceof DOMException && error.name === "AbortError") return false;
  if (error instanceof BackendError) {
    if (AUTH_DETAIL_ERROR_CODES.includes(error.code)) return false;
    if (source === "query" && isNotFoundError(error)) return false;
  }
  return true;
};

export type BackendFailureReporter = (failure: BackendFailure) => void;

// The app installs its reporter (Sentry) once at startup; queries that fail before that are not reported.
let activeReporter: BackendFailureReporter | undefined;

export const setBackendFailureReporter = (reporter: BackendFailureReporter | undefined) => {
  activeReporter = reporter;
};

const reportFailure = (error: unknown, source: FailureSource) => {
  const failure = classifyBackendFailure(error, source);
  if (!failure || !activeReporter) return;
  try {
    activeReporter(failure);
  } catch {
    // Reporting must never replace the error the query or mutation is rejecting with.
  }
};

// An aborted call says nothing about the backend, so only a real network failure shows the offline banner.
const markUnreachableIfNetwork = (error: unknown) => {
  if (error instanceof NetworkError && error.code !== ErrorCode.NETWORK_ABORT_ERROR) markBackendUnreachable();
};

export const createQueryClient = ({ onFallbackError }: { onFallbackError: FallbackErrorNotifier }) =>
  new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        reportFailure(error, "query");
        markUnreachableIfNetwork(error);
        // A query nobody watches (a prefetch, or a stale entry after the user moved on) must not toast.
        if (hasInlineErrorDisplay(query.meta) || query.getObserversCount() === 0) return;
        if (isFallbackToastable(error, "query")) onFallbackError(error, "query");
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, _variables, _context, mutation) => {
        reportFailure(error, "mutation");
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
