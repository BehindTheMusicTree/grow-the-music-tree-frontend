import type { Instrumentation } from "next";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { getServerEnv } = await import("@lib/env.server");
    getServerEnv();
    const { initServerSentry } = await import("@lib/sentry.server");
    initServerSentry();
  }
}

export const onRequestError: Instrumentation.onRequestError = async (...args) => {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { reportRequestError } = await import("@lib/sentry.server");
    reportRequestError(...args);
  }
};
