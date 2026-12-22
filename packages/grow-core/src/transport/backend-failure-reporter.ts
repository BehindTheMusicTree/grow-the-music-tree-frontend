import { classifyBackendFailure, type BackendFailure, type FailureSource } from "./backend-failure";

export type BackendFailureReporter = (failure: BackendFailure) => void;

// The app installs its reporter (Sentry) once at startup; requests that fail before that are not reported.
let activeReporter: BackendFailureReporter | undefined;

// The same error object can reach both the owner of a request and a React Query cache.
const reported = new WeakSet<object>();

export const setBackendFailureReporter = (reporter: BackendFailureReporter | undefined) => {
  activeReporter = reporter;
};

/** True when this error is reported now or was already; false when it is not reportable or no reporter is installed. */
export const reportBackendFailure = (error: unknown, source: FailureSource): boolean => {
  if (typeof error === "object" && error !== null && reported.has(error)) return true;
  const failure = classifyBackendFailure(error, source);
  if (!failure || !activeReporter) return false;
  reported.add(error as object);
  try {
    activeReporter(failure);
  } catch {
    // Reporting must never replace the error the request is rejecting with.
  }
  return true;
};

/** Marks an error as covered by an earlier report, so no other owner reports it. */
export const markBackendFailureReported = (error: unknown) => {
  if (typeof error === "object" && error !== null) reported.add(error);
};
