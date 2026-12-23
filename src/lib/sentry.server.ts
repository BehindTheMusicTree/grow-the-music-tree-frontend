import * as Sentry from "@sentry/nextjs";
import type { Instrumentation } from "next";
import { publicEnv } from "@lib/env";

// Everything else (HTTP, fetch, console, request data, local variables, process handlers) collects request
// or runtime data this app does not want to send.
const ALLOWED_INTEGRATIONS = new Set([
  "InboundFilters",
  "FunctionToString",
  "LinkedErrors",
  "ContextLines",
  "Context",
  "DistDirRewriteFrames",
]);

const CONTROL_FLOW_DIGEST = /^(NEXT_|BAILOUT_TO_CLIENT_SIDE_RENDERING|DYNAMIC_SERVER_USAGE)/;

const MAX_IDENTICAL_EVENTS_PER_MINUTE = 10;

// Error messages quote the URL that failed, and its query can hold what the visitor typed.
function redactQueries(message: string) {
  // One greedy pass, `=` checked afterwards: a regex looking for it backtracks quadratically.
  return message.replace(/\?[^\s"'`]*/g, (query) => {
    if (!query.includes("=")) return query;
    return query.endsWith(":") ? "?[redacted]:" : "?[redacted]";
  });
}

/** A grow-api outage fails every proxied request: bound what one failure costs the error quota. */
function createRateLimit() {
  let windowStart = 0;
  const counts = new Map<string, number>();
  return (event: Sentry.ErrorEvent) => {
    if (Date.now() - windowStart >= 60_000) {
      windowStart = Date.now();
      counts.clear();
    }
    const key = `${event.exception?.values?.at(-1)?.type}|${event.transaction}`;
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    return count <= MAX_IDENTICAL_EVENTS_PER_MINUTE;
  };
}

export function buildServerSentryOptions(): Sentry.NodeOptions {
  const withinLimit = createRateLimit();
  return {
    dsn: publicEnv.NEXT_PUBLIC_SENTRY_DSN,
    environment: publicEnv.NEXT_PUBLIC_SENTRY_ENVIRONMENT,
    release: publicEnv.NEXT_PUBLIC_SENTRY_RELEASE,
    // Errors only: tracing would also add trace headers to the calls to grow-api and Google.
    skipOpenTelemetrySetup: true,
    tracePropagationTargets: [],
    maxBreadcrumbs: 0,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    },
    integrations: (defaults) => defaults.filter(({ name }) => ALLOWED_INTEGRATIONS.has(name)),
    beforeSend: (event) => {
      if (!withinLimit(event)) return null;
      delete event.request;
      delete event.user;
      delete event.breadcrumbs;
      for (const exception of event.exception?.values ?? []) {
        exception.value = exception.value && redactQueries(exception.value);
      }
      return event;
    },
  };
}

export function initServerSentry(overrides?: Sentry.NodeOptions) {
  if (publicEnv.NEXT_PUBLIC_SENTRY_IS_ACTIVE !== "true") return;
  Sentry.init({ ...buildServerSentryOptions(), ...overrides });
}

function isControlFlow(error: unknown) {
  const digest = (error as { digest?: unknown } | null)?.digest;
  return typeof digest === "string" && CONTROL_FLOW_DIGEST.test(digest);
}

/**
 * True when the failure is now owned by the server's Sentry reporting. The client lives on a global, so this
 * also works from a bundle chunk other than the one `instrumentation.ts` initialized it in.
 */
export function reportRequestError(...[error, request, context]: Parameters<Instrumentation.onRequestError>): boolean {
  if (!Sentry.getClient() || isControlFlow(error)) return false;
  Sentry.captureRequestError(error, { path: request.path.split("?")[0], method: request.method, headers: {} }, context);
  return true;
}
