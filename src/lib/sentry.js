import * as Sentry from "@sentry/nextjs";
import { getGrowBackendBaseUrl } from "@lib/site-urls";
import { publicEnv } from "@lib/env";
import { setBackendFailureReporter } from "@behindthemusictree/grow-core/transport";

// Array indices are folded so one bad item in a list is one group, not one per index.
const normalizedIssueKeys = (issues) =>
  [...new Set(issues.map((issue) => `${issue.path.replace(/(^|\.)\d+(?=\.|$)/g, "$1*")}:${issue.code}`))]
    .sort()
    .join(",");

const reportBackendFailure = (failure) => {
  const message =
    failure.kind === "contract"
      ? `API contract mismatch: ${failure.code ?? "response schema"}`
      : `Unexpected backend failure: ${failure.code}`;
  Sentry.captureException(new Error(message), {
    fingerprint: [
      "backend-failure",
      failure.kind,
      failure.code ?? "",
      failure.route ?? "",
      String(failure.status ?? ""),
      failure.issues ? normalizedIssueKeys(failure.issues) : "",
    ],
    extra: failure.issues ? { issues: failure.issues } : undefined,
    tags: {
      backend_failure_kind: failure.kind,
      backend_error_code: failure.code ?? "none",
      backend_route: failure.route ?? "none",
      backend_status: String(failure.status ?? "none"),
    },
  });
};

export function initSentry() {
  if (publicEnv.NEXT_PUBLIC_SENTRY_IS_ACTIVE !== "true") {
    return;
  }

  const isBrowser = typeof window !== "undefined";

  if (!isBrowser) {
    return;
  }

  try {
    const integrations = [];

    if (typeof Sentry.browserTracingIntegration === "function") {
      integrations.push(Sentry.browserTracingIntegration());
    }

    if (typeof Sentry.replayIntegration === "function") {
      integrations.push(Sentry.replayIntegration());
    }

    const tracesSampleRate = publicEnv.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE;
    const replaysSessionSampleRate = publicEnv.NEXT_PUBLIC_SENTRY_REPLAY_SESSION_SAMPLE_RATE;
    const replaysOnErrorSampleRate = publicEnv.NEXT_PUBLIC_SENTRY_REPLAY_ON_ERROR_SAMPLE_RATE;

    setBackendFailureReporter(reportBackendFailure);

    Sentry.init({
      dsn: publicEnv.NEXT_PUBLIC_SENTRY_DSN,
      environment: publicEnv.NEXT_PUBLIC_SENTRY_ENVIRONMENT,
      release: publicEnv.NEXT_PUBLIC_SENTRY_RELEASE,
      integrations,
      tracesSampleRate,
      tracePropagationTargets: ["localhost", getGrowBackendBaseUrl()],
      replaysSessionSampleRate,
      replaysOnErrorSampleRate,
      enabled: publicEnv.NEXT_PUBLIC_SENTRY_IS_ACTIVE === "true",
      // A digest marks an error thrown in the Next server, which reports it itself.
      beforeSend: (event, hint) => (hint.originalException?.digest ? null : event),
    });
  } catch (error) {
    console.error("Failed to initialize Sentry:", error);
  }
}
