import { describe, it, expect } from "vitest";
import { z } from "zod";
import { BackendError, ClientError, InvalidInputError } from "./app-errors/app-error";
import { ErrorCode } from "./app-errors/app-error-codes";
import { classifyBackendFailure, recordBackendFailureContext, toRouteModel, createServerFailure, isReportedByServer } from "./backend-failure";
import { parseWithLog } from "./lib/parse-with-log";

const BASE = "https://api.example.test/v1";
const FIELD_ERRORS = { details: { fieldErrors: { name: [{ message: "Required" }] } } };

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
  it("leaves a failure the server already reported, on the wrapper and raw fetch paths", () => {
    const wrapped = new BackendError(ErrorCode.BACKEND_INTERNAL_ERROR);
    recordBackendFailureContext(wrapped, { status: 500, route: "genres/tree/", reportedByServer: true });
    const raw = createServerFailure(500, "pipeline/runs/", undefined, true);

    expect(classifyBackendFailure(wrapped, "query")).toBeUndefined();
    expect(classifyBackendFailure(raw, "mutation")).toBeUndefined();
  });

  it("reads the server's report marker from the response", () => {
    expect(isReportedByServer(new Response(null, { status: 500, headers: { "X-Error-Reported": "1" } }))).toBe(true);
    expect(isReportedByServer(new Response(null, { status: 500 }))).toBe(false);
  });

  it("reports a 5xx response as a server failure with its route and status", () => {
    const error = new BackendError(ErrorCode.BACKEND_UNAVAILABLE);
    recordBackendFailureContext(error, { status: 503, route: "genres/tree/" });

    expect(classifyBackendFailure(error, "query")).toEqual({
      kind: "server",
      code: ErrorCode.BACKEND_UNAVAILABLE,
      route: "genres/tree/",
      status: 503,
    });
  });

  it("reports BAC5000 without a response as a server failure, without inventing a status", () => {
    const error = new BackendError(ErrorCode.BACKEND_INTERNAL_ERROR);

    expect(classifyBackendFailure(error, "query")).toEqual({ kind: "server", code: ErrorCode.BACKEND_INTERNAL_ERROR });
  });

  it("reports a 400 from a query as a contract mismatch", () => {
    const error = new InvalidInputError(ErrorCode.BACKEND_INVALID_INPUT, { field: "name" });
    recordBackendFailureContext(error, { status: 400, route: "genres/tree/" });

    expect(classifyBackendFailure(error, "query")).toEqual({
      kind: "contract",
      code: ErrorCode.BACKEND_INVALID_INPUT,
      route: "genres/tree/",
      status: 400,
    });
  });

  it("ignores a 400 with field errors from a mutation, which is form validation", () => {
    const error = new InvalidInputError(ErrorCode.BACKEND_INVALID_INPUT, FIELD_ERRORS);
    recordBackendFailureContext(error, { status: 400, route: "genres/:id/" });

    expect(classifyBackendFailure(error, "mutation")).toBeUndefined();
  });

  it("reports a 400 without field errors from a mutation as a contract mismatch", () => {
    const error = new InvalidInputError(ErrorCode.BACKEND_INVALID_INPUT, { details: {} });
    recordBackendFailureContext(error, { status: 400, route: "genres/:id/" });

    expect(classifyBackendFailure(error, "mutation")).toEqual({
      kind: "contract",
      code: ErrorCode.BACKEND_INVALID_INPUT,
      route: "genres/:id/",
      status: 400,
    });
  });

  it("does not report a null response, which carries no issues to send", () => {
    let thrown: unknown;
    try {
      parseWithLog(z.object({ id: z.string() }), null, "fetchGenre");
    } catch (error) {
      thrown = error;
    }

    expect(classifyBackendFailure(thrown, "query")).toBeUndefined();
  });

  it("reports a response schema failure with its paths and codes only, never the values", () => {
    const schema = z.object({ name: z.string(), count: z.number() });
    let thrown: unknown;
    try {
      parseWithLog(schema, { name: "SECRET-VALUE", count: "nope" }, "fetchGenre");
    } catch (error) {
      thrown = error;
    }

    expect(classifyBackendFailure(thrown, "query")).toEqual({
      kind: "contract",
      route: "fetchGenre",
      issues: [{ path: "count", code: "invalid_type" }],
    });
    expect(classifyBackendFailure(thrown, "mutation")).toEqual(classifyBackendFailure(thrown, "query"));
  });

  it("reports an invalid response body as a contract failure", () => {
    const error = new BackendError(ErrorCode.BACKEND_INVALID_RESPONSE);
    recordBackendFailureContext(error, { status: 200, route: "pipeline/runs/" });

    expect(classifyBackendFailure(error, "mutation")).toEqual({
      kind: "contract",
      code: ErrorCode.BACKEND_INVALID_RESPONSE,
      route: "pipeline/runs/",
      status: 200,
    });
  });

  it("ignores handled 4xx, auth and local errors", () => {
    const notFound = new BackendError(ErrorCode.BACKEND_NOT_FOUND);
    recordBackendFailureContext(notFound, { status: 404, route: "genres/:id/" });

    expect(classifyBackendFailure(notFound, "query")).toBeUndefined();
    expect(classifyBackendFailure(new ClientError(ErrorCode.CLIENT_UNKNOWN), "query")).toBeUndefined();
    expect(classifyBackendFailure(new Error("Invalid input data"), "mutation")).toBeUndefined();
  });
});
