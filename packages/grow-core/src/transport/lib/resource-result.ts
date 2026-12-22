import { isNotFoundError, isRetryableError } from "../app-errors/app-error";

const MAX_RESOURCE_ATTEMPTS = 3;

/** React Query `retry` for a single resource: final errors (see `isRetryableError`) never retry, others retry up to three times. */
export const readRetry = (failureCount: number, error: Error) =>
  isRetryableError(error) && failureCount < MAX_RESOURCE_ATTEMPTS;

export type ResourceResult<T> =
  | { status: "idle" }
  | { status: "not-found" }
  | { status: "error"; retry: () => void }
  | { status: "loading" }
  | { status: "success"; data: T };

/**
 * Maps a single-resource query to the state a panel renders. `isValidId: false` means the id can't
 * name a resource (e.g. a malformed uuid from the URL), so it is not found without a request.
 */
export function toResourceResult<T>({ id, isValidId, data, error, isPending, refetch }: {
  id: string | null;
  isValidId: boolean;
  data: T | undefined;
  error: Error | null;
  isPending: boolean;
  refetch: () => void;
}): ResourceResult<T> {
  if (id === null) return { status: "idle" };
  if (!isValidId || isNotFoundError(error)) return { status: "not-found" };
  if (error) return { status: "error", retry: refetch };
  if (isPending || data === undefined) return { status: "loading" };
  return { status: "success", data };
}
