import * as Sentry from "@sentry/nextjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({
  publicEnv: {
    NEXT_PUBLIC_SENTRY_IS_ACTIVE: "false",
    NEXT_PUBLIC_SENTRY_DSN: "https://key@o0.ingest.sentry.io/1",
    NEXT_PUBLIC_SENTRY_ENVIRONMENT: "staging",
    NEXT_PUBLIC_SENTRY_RELEASE: "abc123",
    NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE: 0,
    NEXT_PUBLIC_SENTRY_REPLAY_SESSION_SAMPLE_RATE: 0,
    NEXT_PUBLIC_SENTRY_REPLAY_ON_ERROR_SAMPLE_RATE: 0,
  },
}));
// Vitest resolves the package to its Node build, which has no browser error handlers.
// @ts-expect-error The client build has no declaration file of its own.
vi.mock("@sentry/nextjs", () => import("../node_modules/@sentry/nextjs/build/cjs/index.client.js"));
vi.mock("@lib/env", () => env);
vi.mock("@lib/site-urls", () => ({ getGrowBackendBaseUrl: () => "http://grow.test" }));

const fetchMock = vi.fn<typeof fetch>(async () => new Response("{}"));

const sentEvents = async () => {
  await Sentry.flush(2000);
  return fetchMock.mock.calls
    .map(([, init]) => String(init?.body).split("\n"))
    .filter(([, itemHeader]) => JSON.parse(itemHeader).type === "event")
    .map(([, , event]) => JSON.parse(event));
};

// What the browser does with an exception nobody catches.
const throwUncaught = (error: Error) => window.onerror?.(error.message, "http://grow.test/app.js", 1, 1, error);

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// The SDK keeps its client for the whole file, so the inactive case must run first.
describe("client instrumentation entry point", () => {
  it("sends nothing while Sentry is inactive", async () => {
    await import("./instrumentation-client");
    throwUncaught(new Error("inactive"));

    expect(Sentry.getClient()).toBeUndefined();
    expect(await sentEvents()).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports an uncaught error once, before any component mounts", async () => {
    env.publicEnv.NEXT_PUBLIC_SENTRY_IS_ACTIVE = "true";
    vi.resetModules();
    await import("./instrumentation-client");
    throwUncaught(new Error("before mount"));

    const events = await sentEvents();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      environment: "staging",
      release: "abc123",
      exception: { values: [{ value: "before mount" }] },
    });
  });
});
