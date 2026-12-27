import { z } from "zod";
import { BackendError, InvalidInputError } from "./app-errors/app-error";
import { ErrorCode } from "./app-errors/app-error-codes";
import { backendServerErrorCode } from "./app-errors/app-error-factory";
import { hasFieldErrors } from "./lib/field-errors";

export type FailureSource = "query" | "mutation";

export type BackendFailure = {
  // server: an unexpected backend failure. contract: the API and the client disagree on the shape of a request or response.
  kind: "server" | "contract";
  // Absent for a response schema failure, which has no error code.
  code?: ErrorCode;
  // Route model relative to the backend base URL (ids replaced by `:id`), never the full URL or its query.
  // For a response schema failure, the name of the parser that rejected it.
  route?: string;
  // Only set when a response was received; a missing status is not inferred.
  status?: number;
  // Response schema failures only: issue paths and codes, never the received values.
  issues?: { path: string; code: string }[];
};

// reportedByServer: the app's own server already sent this failure to error reporting.
export type BackendFailureContext = { status?: number; route?: string; reportedByServer?: boolean };

export const isReportedByServer = (response: Response): boolean => response.headers?.get("x-error-reported") === "1";

const contexts = new WeakMap<object, BackendFailureContext>();

export const recordBackendFailureContext = (error: object, context: BackendFailureContext) => {
  contexts.set(error, context);
};

const ID_SEGMENT = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d+)$/i;

/** For a request made without `fetchWrapper`: a 5xx carrying the context reporting needs. */
export const createServerFailure = (
  status: number,
  route: string,
  message?: string,
  reportedByServer?: boolean,
): BackendError => {
  const error = new BackendError(backendServerErrorCode(status), message);
  recordBackendFailureContext(error, { status, route, reportedByServer });
  return error;
};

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

// Unexpected failures: any 5xx the backend returned, or a BAC5000 that never got a response (server);
// a 400 the API rejected as a contract mismatch, or a response that is not JSON or failed its schema (contract).
// Handled outcomes (auth, 4xx, offline, aborts, third-party services) are not reported.
// A 400 with field errors from a mutation is form validation shown inline, so it is not reported.
export const classifyBackendFailure = (error: unknown, source: FailureSource): BackendFailure | undefined => {
  if (typeof error === "object" && error !== null && contexts.get(error)?.reportedByServer) return undefined;
  if (error instanceof z.ZodError) {
    const { route } = contexts.get(error) ?? {};
    return {
      kind: "contract",
      ...(route !== undefined && { route }),
      issues: error.issues.map((issue) => ({ path: issue.path.map(String).join("."), code: issue.code })),
    };
  }
  if (error instanceof InvalidInputError) {
    if (source === "mutation" && hasFieldErrors(error.json)) return undefined;
    return withContext("contract", error);
  }
  if (!(error instanceof BackendError)) return undefined;
  if (error.code === ErrorCode.BACKEND_INVALID_RESPONSE) return withContext("contract", error);
  const status = contexts.get(error)?.status;
  const unexpected =
    status !== undefined ? status >= 500 && status <= 599 : error.code === ErrorCode.BACKEND_INTERNAL_ERROR;
  if (!unexpected) return undefined;
  return withContext("server", error);
};

const withContext = (kind: BackendFailure["kind"], error: { code: ErrorCode } & object): BackendFailure => {
  const { status, route } = contexts.get(error) ?? {};
  return {
    kind,
    code: error.code,
    ...(route !== undefined && { route }),
    ...(status !== undefined && { status }),
  };
};
