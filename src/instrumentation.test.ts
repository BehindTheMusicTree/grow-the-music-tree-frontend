// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onRequestError, register } from "./instrumentation";

const getServerEnv = vi.fn();
const initServerSentry = vi.fn();
const reportRequestError = vi.fn();
vi.mock("@lib/env.server", () => ({ getServerEnv: () => getServerEnv() }));
vi.mock("@lib/sentry.server", () => ({
  initServerSentry: () => initServerSentry(),
  reportRequestError: (...args: unknown[]) => reportRequestError(...args),
}));

beforeEach(() => vi.stubEnv("NEXT_RUNTIME", "nodejs"));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("instrumentation", () => {
  it("validates the server env before starting Sentry", async () => {
    getServerEnv.mockImplementation(() => {
      throw new Error("Invalid server environment variables");
    });

    await expect(register()).rejects.toThrow("Invalid server environment variables");
    expect(initServerSentry).not.toHaveBeenCalled();
  });

  it("starts Sentry and forwards request errors in the Node runtime", async () => {
    const args = [new Error("boom"), { path: "/", method: "GET", headers: {} }, { routeType: "render" }] as never;

    await register();
    await onRequestError(...(args as Parameters<typeof onRequestError>));

    expect(initServerSentry).toHaveBeenCalledTimes(1);
    expect(reportRequestError).toHaveBeenCalledWith(...(args as unknown[]));
  });
});
