import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { classifyBackendFailure, type BackendFailure, type FailureSource } from "./backend-failure";
import { readRetry } from "./lib/resource-result";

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

export const createQueryClient = () =>
  new QueryClient({
    queryCache: new QueryCache({ onError: (error) => reportFailure(error, "query") }),
    mutationCache: new MutationCache({ onError: (error) => reportFailure(error, "mutation") }),
    defaultOptions: {
      queries: {
        staleTime: 60 * 1000, // 1 minute
        retry: readRetry,
      },
    },
  });

export const queryClient = createQueryClient();
