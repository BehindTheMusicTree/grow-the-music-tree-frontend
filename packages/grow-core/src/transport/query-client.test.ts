import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { createQueryClient, isFallbackToastable } from "./query-client";
import { reportBackendFailure, setBackendFailureReporter } from "./backend-failure-reporter";
import { AuthRequired, BackendError, BadRequestError, ClientError, InvalidInputError, NetworkError } from "./app-errors/app-error";
import { ErrorCode } from "./app-errors/app-error-codes";
import { recordBackendFailureContext } from "./backend-failure";
import { INLINE_ERROR_META } from "./lib/inline-error-meta";
import { readRetry } from "./lib/resource-result";

const failingWith = (error: Error) => () => Promise.reject(error);

const backendError500 = () => {
  const error = new BackendError(ErrorCode.BACKEND_INTERNAL_ERROR);
  recordBackendFailureContext(error, { status: 500, route: "genres/tree/" });
  return error;
};

describe("createQueryClient defaults", () => {
  it("has the expected default query options", () => {
    const defaults = createQueryClient({ onFallbackError: vi.fn() }).getDefaultOptions();

    expect(defaults.queries?.staleTime).toBe(60 * 1000);
    expect(defaults.queries?.retry).toBe(readRetry);
  });
});

describe("createQueryClient failure reporting", () => {
  afterEach(() => setBackendFailureReporter(undefined));

  it("reports one unexpected backend failure per failed query", async () => {
    const report = vi.fn();
    setBackendFailureReporter(report);
    const client = createQueryClient({ onFallbackError: vi.fn() });

    await client.fetchQuery({ queryKey: ["tree"], queryFn: failingWith(backendError500()), retry: false }).catch(() => undefined);

    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith({ kind: "server", code: ErrorCode.BACKEND_INTERNAL_ERROR, route: "genres/tree/", status: 500 });
  });

  it("reports the same error object once when a direct caller and a query both see it", async () => {
    const report = vi.fn();
    setBackendFailureReporter(report);
    const error = backendError500();

    expect(reportBackendFailure(error, "query")).toBe(true);
    const client = createQueryClient({ onFallbackError: vi.fn() });
    await client.fetchQuery({ queryKey: ["read"], queryFn: failingWith(error), retry: false }).catch(() => undefined);

    expect(report).toHaveBeenCalledTimes(1);
  });

  it("reports one unexpected backend failure per failed mutation", async () => {
    const report = vi.fn();
    setBackendFailureReporter(report);
    const client = createQueryClient({ onFallbackError: vi.fn() });

    await client
      .getMutationCache()
      .build(client, { mutationFn: failingWith(backendError500()) })
      .execute(undefined)
      .catch(() => undefined);

    expect(report).toHaveBeenCalledTimes(1);
  });

  it("reports a 5xx without a response as BAC5000 with no status", async () => {
    const report = vi.fn();
    setBackendFailureReporter(report);
    const client = createQueryClient({ onFallbackError: vi.fn() });
    const error = new BackendError(ErrorCode.BACKEND_INTERNAL_ERROR);

    await client.fetchQuery({ queryKey: ["no-response"], queryFn: failingWith(error), retry: false }).catch(() => undefined);

    expect(report).toHaveBeenCalledWith({ kind: "server", code: ErrorCode.BACKEND_INTERNAL_ERROR });
  });

  it("does not report handled client errors", async () => {
    const report = vi.fn();
    setBackendFailureReporter(report);
    const client = createQueryClient({ onFallbackError: vi.fn() });
    const notFound = new BackendError(ErrorCode.BACKEND_NOT_FOUND);
    recordBackendFailureContext(notFound, { status: 404, route: "genres/:id/" });

    await client.fetchQuery({ queryKey: ["missing"], queryFn: failingWith(notFound), retry: false }).catch(() => undefined);
    await client
      .fetchQuery({ queryKey: ["local"], queryFn: failingWith(new ClientError(ErrorCode.CLIENT_UNKNOWN)), retry: false })
      .catch(() => undefined);

    expect(report).not.toHaveBeenCalled();
  });

  it("does not let a throwing reporter replace the original error", async () => {
    setBackendFailureReporter(() => {
      throw new Error("transport down");
    });
    const client = createQueryClient({ onFallbackError: vi.fn() });
    const error = backendError500();

    await expect(client.fetchQuery({ queryKey: ["boom"], queryFn: failingWith(error), retry: false })).rejects.toBe(error);
  });
});

describe("createQueryClient read retry", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    setBackendFailureReporter(undefined);
  });

  const observe = (client: QueryClient, queryFn: () => Promise<unknown>) => {
    const observer = new QueryObserver(client, { queryKey: ["read"], queryFn });
    const unsubscribe = observer.subscribe(() => undefined);
    return { observer, unsubscribe };
  };

  it("returns the data of a read that succeeds on a retry after a transient failure", async () => {
    const queryFn = vi.fn()
      .mockRejectedValueOnce(backendError500())
      .mockResolvedValueOnce({ genres: [] });
    const { observer, unsubscribe } = observe(createQueryClient({ onFallbackError: vi.fn() }), queryFn);

    await vi.runAllTimersAsync();

    expect(queryFn).toHaveBeenCalledTimes(2);
    expect(observer.getCurrentResult()).toMatchObject({ status: "success", data: { genres: [] } });
    unsubscribe();
  });

  it.each([
    ["a 404", () => new BackendError(ErrorCode.BACKEND_NOT_FOUND)],
    ["an expired session", () => new AuthRequired(ErrorCode.BACKEND_UNAUTHORIZED)],
    ["an invalid input", () => new InvalidInputError(ErrorCode.BACKEND_INVALID_INPUT, {})],
  ])("does not retry a read that fails with %s", async (_, makeError) => {
    const queryFn = vi.fn().mockRejectedValue(makeError());
    const { observer, unsubscribe } = observe(createQueryClient({ onFallbackError: vi.fn() }), queryFn);

    await vi.runAllTimersAsync();

    expect(queryFn).toHaveBeenCalledTimes(1);
    expect(observer.getCurrentResult().status).toBe("error");
    unsubscribe();
  });

  it("reports a read once, after its last attempt fails", async () => {
    const report = vi.fn();
    setBackendFailureReporter(report);
    const queryFn = vi.fn().mockRejectedValue(backendError500());
    const { observer, unsubscribe } = observe(createQueryClient({ onFallbackError: vi.fn() }), queryFn);

    await vi.runAllTimersAsync();

    expect(queryFn).toHaveBeenCalledTimes(4);
    expect(report).toHaveBeenCalledTimes(1);
    expect(observer.getCurrentResult().status).toBe("error");
    unsubscribe();
  });
});

describe("createQueryClient fallback toast", () => {
  it("never toasts an aborted call", () => {
    const aborted = new DOMException("The operation was aborted.", "AbortError");

    expect(isFallbackToastable(aborted, "query")).toBe(false);
    expect(isFallbackToastable(aborted, "mutation")).toBe(false);
  });

  const fallbackClient = () => {
    const onFallbackError = vi.fn();
    return { client: createQueryClient({ onFallbackError }), onFallbackError };
  };

  // Subscribing makes the query watched, as a mounted component does.
  const failWatched = async (client: QueryClient, error: Error, meta?: Record<string, unknown>) => {
    const queryFn = failingWith(error);
    const observer = new QueryObserver(client, { queryKey: ["watched"], queryFn, retry: false, meta });
    const unsubscribe = observer.subscribe(() => undefined);
    await client.fetchQuery({ queryKey: ["watched"], queryFn, retry: false, meta }).catch(() => undefined);
    unsubscribe();
  };

  const failUnwatched = (client: QueryClient, error: Error) =>
    client.fetchQuery({ queryKey: ["unwatched"], queryFn: failingWith(error), retry: false }).catch(() => undefined);

  const failMutation = (client: QueryClient, error: Error, meta?: Record<string, unknown>) =>
    client.getMutationCache().build(client, { mutationFn: failingWith(error), meta }).execute(undefined).catch(() => undefined);

  it("toasts a failed mutation once", async () => {
    const { client, onFallbackError } = fallbackClient();
    const error = backendError500();

    await failMutation(client, error);

    expect(onFallbackError).toHaveBeenCalledTimes(1);
    expect(onFallbackError).toHaveBeenCalledWith(error, "mutation");
  });

  it("does not toast a mutation that renders its own failure", async () => {
    const { client, onFallbackError } = fallbackClient();

    await failMutation(client, backendError500(), INLINE_ERROR_META);

    expect(onFallbackError).not.toHaveBeenCalled();
  });

  it("toasts a watched query once after it fails", async () => {
    const { client, onFallbackError } = fallbackClient();
    const error = backendError500();

    await failWatched(client, error);

    expect(onFallbackError).toHaveBeenCalledTimes(1);
    expect(onFallbackError).toHaveBeenCalledWith(error, "query");
  });

  it("does not toast a query nobody watches", async () => {
    const { client, onFallbackError } = fallbackClient();

    await failUnwatched(client, backendError500());

    expect(onFallbackError).not.toHaveBeenCalled();
  });

  it("does not toast a watched query that renders its own failure", async () => {
    const { client, onFallbackError } = fallbackClient();

    await failWatched(client, backendError500(), INLINE_ERROR_META);

    expect(onFallbackError).not.toHaveBeenCalled();
  });

  it.each([
    ["a 404", () => new BackendError(ErrorCode.BACKEND_NOT_FOUND)],
    ["an expired session", () => new AuthRequired(ErrorCode.BACKEND_UNAUTHORIZED)],
    ["an auth-detail error", () => new BackendError(ErrorCode.BACKEND_GOOGLE_AUTHENTICATION_ERROR)],
    ["a network failure", () => new NetworkError(ErrorCode.NETWORK_FAILED_TO_FETCH)],
    ["a rejected input", () => new InvalidInputError(ErrorCode.BACKEND_INVALID_INPUT, {})],
    ["a bad request", () => new BadRequestError(ErrorCode.BACKEND_BAD_REQUEST)],
    ["a client error", () => new ClientError(ErrorCode.CLIENT_UNKNOWN)],
    ["a conflict", () => new ClientError(ErrorCode.CLIENT_CONFLICT)],
    ["a rate limit", () => new ClientError(ErrorCode.CLIENT_RATE_LIMITED)],
  ])("does not toast a watched query that fails with %s", async (_, makeError) => {
    const { client, onFallbackError } = fallbackClient();

    await failWatched(client, makeError());

    expect(onFallbackError).not.toHaveBeenCalled();
  });

  it("toasts a mutation that returns 404, since no read is waiting on it", async () => {
    const { client, onFallbackError } = fallbackClient();
    const error = new BackendError(ErrorCode.BACKEND_NOT_FOUND);

    await failMutation(client, error);

    expect(onFallbackError).toHaveBeenCalledWith(error, "mutation");
  });

  it.each([
    ["an expired session", () => new AuthRequired(ErrorCode.BACKEND_UNAUTHORIZED)],
    ["an auth-detail error", () => new BackendError(ErrorCode.BACKEND_GOOGLE_AUTHENTICATION_ERROR)],
    ["a conflict", () => new ClientError(ErrorCode.CLIENT_CONFLICT)],
    ["a rate limit", () => new ClientError(ErrorCode.CLIENT_RATE_LIMITED)],
    ["an unmapped status", () => new ClientError(ErrorCode.CLIENT_UNKNOWN)],
  ])("toasts a mutation that fails with %s", async (_, makeError) => {
    const { client, onFallbackError } = fallbackClient();
    const error = makeError();

    await failMutation(client, error);

    expect(onFallbackError).toHaveBeenCalledTimes(1);
    expect(onFallbackError).toHaveBeenCalledWith(error, "mutation");
  });

  it("does not toast a mutation whose input is rejected, which shows inline", async () => {
    const { client, onFallbackError } = fallbackClient();

    await failMutation(client, new InvalidInputError(ErrorCode.BACKEND_INVALID_INPUT, {}));

    expect(onFallbackError).not.toHaveBeenCalled();
  });

  it("does not toast an expired session from a mutation that renders its own failure", async () => {
    const { client, onFallbackError } = fallbackClient();

    await failMutation(client, new AuthRequired(ErrorCode.BACKEND_UNAUTHORIZED), INLINE_ERROR_META);

    expect(onFallbackError).not.toHaveBeenCalled();
  });
});
