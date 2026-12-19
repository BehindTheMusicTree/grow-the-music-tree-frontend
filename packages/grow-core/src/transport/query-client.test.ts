import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { queryClient, createQueryClient, setBackendFailureReporter } from "./query-client";
import { AuthRequired, BackendError, ClientError, InvalidInputError } from "./app-errors/app-error";
import { ErrorCode } from "./app-errors/app-error-codes";
import { recordBackendFailureContext } from "./backend-failure";
import { readRetry } from "./lib/resource-result";

const failingWith = (error: Error) => () => Promise.reject(error);

const backendError500 = () => {
  const error = new BackendError(ErrorCode.BACKEND_INTERNAL_ERROR);
  recordBackendFailureContext(error, { status: 500, route: "genres/tree/" });
  return error;
};

describe("queryClient", () => {
  it("is a QueryClient instance", () => {
    expect(queryClient).toBeInstanceOf(QueryClient);
  });

  it("has the expected default query options", () => {
    const defaults = queryClient.getDefaultOptions();

    expect(defaults.queries?.staleTime).toBe(60 * 1000);
    expect(defaults.queries?.retry).toBe(readRetry);
  });
});

describe("createQueryClient failure reporting", () => {
  afterEach(() => setBackendFailureReporter(undefined));

  it("reports one unexpected backend failure per failed query", async () => {
    const report = vi.fn();
    setBackendFailureReporter(report);
    const client = createQueryClient();

    await client.fetchQuery({ queryKey: ["tree"], queryFn: failingWith(backendError500()), retry: false }).catch(() => undefined);

    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith({ kind: "server", code: ErrorCode.BACKEND_INTERNAL_ERROR, route: "genres/tree/", status: 500 });
  });

  it("reports one unexpected backend failure per failed mutation", async () => {
    const report = vi.fn();
    setBackendFailureReporter(report);
    const client = createQueryClient();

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
    const client = createQueryClient();
    const error = new BackendError(ErrorCode.BACKEND_INTERNAL_ERROR);

    await client.fetchQuery({ queryKey: ["no-response"], queryFn: failingWith(error), retry: false }).catch(() => undefined);

    expect(report).toHaveBeenCalledWith({ kind: "server", code: ErrorCode.BACKEND_INTERNAL_ERROR });
  });

  it("does not report handled client errors", async () => {
    const report = vi.fn();
    setBackendFailureReporter(report);
    const client = createQueryClient();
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
    const client = createQueryClient();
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
    const { observer, unsubscribe } = observe(createQueryClient(), queryFn);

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
    const { observer, unsubscribe } = observe(createQueryClient(), queryFn);

    await vi.runAllTimersAsync();

    expect(queryFn).toHaveBeenCalledTimes(1);
    expect(observer.getCurrentResult().status).toBe("error");
    unsubscribe();
  });

  it("reports a read once, after its last attempt fails", async () => {
    const report = vi.fn();
    setBackendFailureReporter(report);
    const queryFn = vi.fn().mockRejectedValue(backendError500());
    const { observer, unsubscribe } = observe(createQueryClient(), queryFn);

    await vi.runAllTimersAsync();

    expect(queryFn).toHaveBeenCalledTimes(4);
    expect(report).toHaveBeenCalledTimes(1);
    expect(observer.getCurrentResult().status).toBe("error");
    unsubscribe();
  });
});
