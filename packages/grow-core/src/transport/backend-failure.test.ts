import { describe, it, expect } from "vitest";
import { BackendError, ClientError } from "./app-errors/app-error";
import { ErrorCode } from "./app-errors/app-error-codes";
import { classifyBackendFailure, recordBackendFailureContext, toRouteModel } from "./backend-failure";

const BASE = "https://api.example.test/v1";

describe("toRouteModel", () => {
  it("drops the query string and replaces identifiers with :id", () => {
    expect(toRouteModel(`${BASE}/genres/3f2504e0-4f89-11d3-9a0c-0305e82c3301/overview/?token=SECRET`, BASE)).toBe(
      "genres/:id/overview/",
    );
    expect(toRouteModel(`${BASE}/songs/42/`, BASE)).toBe("songs/:id/");
  });

  it("returns undefined for a URL outside the backend base", () => {
    expect(toRouteModel("https://other.example.test/v1/genres/", BASE)).toBeUndefined();
    expect(toRouteModel(`${BASE}evil/genres/`, BASE)).toBeUndefined();
  });
});

describe("classifyBackendFailure", () => {
  it("reports a 5xx response with its route and status", () => {
    const error = new BackendError(ErrorCode.BACKEND_UNAVAILABLE);
    recordBackendFailureContext(error, { status: 503, route: "genres/tree/" });

    expect(classifyBackendFailure(error)).toEqual({ code: ErrorCode.BACKEND_UNAVAILABLE, route: "genres/tree/", status: 503 });
  });

  it("reports BAC5000 without a response, without inventing a status", () => {
    expect(classifyBackendFailure(new BackendError(ErrorCode.BACKEND_INTERNAL_ERROR))).toEqual({
      code: ErrorCode.BACKEND_INTERNAL_ERROR,
    });
  });

  it("ignores handled 4xx, auth and local errors", () => {
    const notFound = new BackendError(ErrorCode.BACKEND_NOT_FOUND);
    recordBackendFailureContext(notFound, { status: 404, route: "genres/:id/" });

    expect(classifyBackendFailure(notFound)).toBeUndefined();
    expect(classifyBackendFailure(new ClientError(ErrorCode.CLIENT_UNKNOWN))).toBeUndefined();
    expect(classifyBackendFailure(new Error("boom"))).toBeUndefined();
  });
});
