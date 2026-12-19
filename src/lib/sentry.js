import * as Sentry from "@sentry/nextjs";
import { getGrowBackendBaseUrl } from "@lib/site-urls";
import { publicEnv } from "@lib/env";
import { setBackendFailureReporter } from "@behindthemusictree/grow-core/transport";

const reportBackendFailure = (failure) => {
  Sentry.captureException(new Error(`Unexpected backend failure: ${failure.code}`), {
    fingerprint: ["backend-failure", failure.code, failure.route ?? "", String(failure.status ?? "")],
    tags: {
      backend_error_code: failure.code,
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
    });
  } catch (error) {
    console.error("Failed to initialize Sentry:", error);
  }
}
