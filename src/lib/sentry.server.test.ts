// @vitest-environment node
import * as Sentry from "@sentry/nextjs";
import { notFound, redirect } from "next/navigation";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { initServerSentry, reportRequestError } from "./sentry.server";

const env = vi.hoisted(() => ({
  publicEnv: {
    NEXT_PUBLIC_SENTRY_IS_ACTIVE: "false",
    NEXT_PUBLIC_SENTRY_DSN: "https://key@o0.ingest.sentry.io/1",
    NEXT_PUBLIC_SENTRY_ENVIRONMENT: "staging",
    NEXT_PUBLIC_SENTRY_RELEASE: "abc123",
  },
}));
vi.mock("@lib/env", () => env);

const envelopes: unknown[] = [];
const transport = () => ({
  send: async (envelope: unknown) => {
    envelopes.push(envelope);
    return {};
  },
  flush: async () => true,
});

type SentEvent = {
  environment?: string;
  release?: string;
  transaction?: string;
  request?: unknown;
  user?: unknown;
  breadcrumbs?: unknown;
  exception?: { values: { value: string; stacktrace?: { frames: unknown[] } }[] };
};

const events = async () => {
  await Sentry.flush(2000);
  return envelopes.flatMap((envelope) =>
    (envelope as [unknown, [{ type: string }, SentEvent][]])[1]
      .filter(([header]) => header.type === "event")
      .map(([, event]) => event),
  );
};

const request = {
  path: "/api/grow-proxy/genres/?token=SECRET_QUERY",
  method: "GET",
  headers: {
    cookie: "session=SECRET_COOKIE",
    authorization: "Bearer SECRET_TOKEN",
    "x-forwarded-for": "203.0.113.7",
  },
};
const context = {
  routerKind: "App Router",
  routePath: "/api/grow-proxy/[...path]",
  routeType: "route",
  revalidateReason: undefined,
} as const;

const thrownBy = (fn: () => never): unknown => {
  try {
    fn();
  } catch (error) {
    return error;
  }
};

beforeEach(() => {
  envelopes.length = 0;
});

afterAll(async () => {
  await Sentry.close();
});

// The SDK initializes once per process, so the inactive case must run first.
describe("server Sentry", () => {
  it("sends nothing while inactive", async () => {
    initServerSentry({ transport });

    expect(reportRequestError(new Error("boom"), request, context)).toBe(false);
    expect(await events()).toEqual([]);
  });

  it("sends one sanitized event with the original stack and build identity", async () => {
    env.publicEnv.NEXT_PUBLIC_SENTRY_IS_ACTIVE = "true";
    initServerSentry({ transport });
    const error = new Error("fetch failed", { cause: new Error("ECONNREFUSED") });

    expect(reportRequestError(error, request, context)).toBe(true);

    const sent = await events();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      environment: "staging",
      release: "abc123",
      transaction: "GET /api/grow-proxy/[...path]",
    });
    expect(sent[0].exception?.values.map(({ value }) => value)).toEqual(["ECONNREFUSED", "fetch failed"]);
    expect(sent[0].exception?.values.at(-1)?.stacktrace?.frames.length).toBeGreaterThan(0);
    expect(sent[0].request).toBeUndefined();
    expect(sent[0].user).toBeUndefined();
    expect(sent[0].breadcrumbs).toBeUndefined();
    expect(JSON.stringify(envelopes)).not.toMatch(/SECRET_|203\.0\.113\.7/);
  });

  it("removes query strings quoted by error messages", async () => {
    reportRequestError(new Error("Failed to fetch curation/edges/?page=1&q=SECRET_SEARCH: 500"), request, context);

    const sent = await events();
    expect(sent[0].exception?.values[0].value).toBe("Failed to fetch curation/edges/?[redacted]: 500");
  });

  it("redacts a query from its first question mark", async () => {
    reportRequestError(new SyntaxError("bad url a?SECRET?q=x"), request, context);

    expect((await events())[0].exception?.values[0].value).toBe("bad url a?[redacted]");
  });

  it("redacts in linear time", async () => {
    const start = performance.now();
    reportRequestError(new RangeError("?".repeat(64_000)), request, { ...context, routePath: "/long" });

    expect(await events()).toHaveLength(1);
    expect(performance.now() - start).toBeLessThan(5_000);
  });

  it("ignores redirects and not-found", async () => {
    const expected = [thrownBy(() => redirect("/elsewhere")), thrownBy(() => notFound())];

    expect(expected.map((error) => reportRequestError(error, request, context))).toEqual([false, false]);
    expect(await events()).toEqual([]);
  });

  it("caps identical failures per minute and still claims them", async () => {
    const results = Array.from({ length: 15 }, () =>
      reportRequestError(new TypeError("down"), request, { ...context, routePath: "/capped" }),
    );

    expect(results.every(Boolean)).toBe(true);
    expect(await events()).toHaveLength(10);
  });
});
