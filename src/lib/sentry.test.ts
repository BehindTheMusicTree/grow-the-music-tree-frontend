import * as Sentry from "@sentry/nextjs";
import { describe, expect, it, vi } from "vitest";
import { initSentry } from "./sentry";

vi.mock("@sentry/nextjs", () => ({
  init: vi.fn(),
  browserTracingIntegration: undefined,
  replayIntegration: undefined,
}));
vi.mock("@lib/env", () => ({ publicEnv: { NEXT_PUBLIC_SENTRY_IS_ACTIVE: "true" } }));
vi.mock("@lib/site-urls", () => ({ getGrowBackendBaseUrl: () => "http://grow.test" }));

describe("browser Sentry", () => {
  it("drops errors rendered by the server, which carry a digest and are reported there", () => {
    initSentry();
    const { beforeSend } = vi.mocked(Sentry.init).mock.calls[0][0]!;
    const event = { type: undefined };

    expect(beforeSend!(event, { originalException: Object.assign(new Error("#419"), { digest: "123" }) })).toBeNull();
    expect(beforeSend!(event, { originalException: new Error("client") })).toBe(event);
    expect(beforeSend!(event, { originalException: "text" })).toBe(event);
  });
});
