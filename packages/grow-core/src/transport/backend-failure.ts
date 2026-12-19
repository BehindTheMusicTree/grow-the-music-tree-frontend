import { BackendError } from "./app-errors/app-error";
import { ErrorCode } from "./app-errors/app-error-codes";

export type BackendFailure = {
  code: ErrorCode;
  // Route model relative to the backend base URL (ids replaced by `:id`), never the full URL or its query.
  route?: string;
  // Only set when a response was received; a missing status is not inferred.
  status?: number;
};

export type BackendFailureContext = { status?: number; route?: string };

const contexts = new WeakMap<object, BackendFailureContext>();

export const recordBackendFailureContext = (error: object, context: BackendFailureContext) => {
  contexts.set(error, context);
};

const ID_SEGMENT = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d+)$/i;

// Keeps only the path shape of a backend URL: query strings and identifiers are dropped.
export const toRouteModel = (url: string, backendBaseUrl: string): string | undefined => {
  let base = backendBaseUrl;
  while (base.endsWith("/")) base = base.slice(0, -1);
  if (!base || !url.startsWith(`${base}/`)) return undefined;
  const path = url.slice(base.length + 1).split(/[?#]/)[0];
  return path
    .split("/")
    .map((segment) => (ID_SEGMENT.test(segment) ? ":id" : segment))
    .join("/");
};

// Unexpected failures: any 5xx the backend returned, or a BAC5000 that never got a response.
// Handled outcomes (auth, 4xx, offline, aborts, third-party services) are not reported.
export const classifyBackendFailure = (error: unknown): BackendFailure | undefined => {
  if (!(error instanceof BackendError)) return undefined;
  const context = contexts.get(error) ?? {};
  const { status, route } = context;
  const unexpected =
    status !== undefined ? status >= 500 && status <= 599 : error.code === ErrorCode.BACKEND_INTERNAL_ERROR;
  if (!unexpected) return undefined;
  return {
    code: error.code,
    ...(route !== undefined && { route }),
    ...(status !== undefined && { status }),
  };
};
