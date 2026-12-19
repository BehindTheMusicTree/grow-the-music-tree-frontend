import { describe, it, expect, vi, afterEach } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { queryClient, createQueryClient, setBackendFailureReporter } from "./query-client";
import { BackendError, ClientError } from "./app-errors/app-error";
import { ErrorCode } from "./app-errors/app-error-codes";
import { recordBackendFailureContext } from "./backend-failure";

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
    expect(defaults.queries?.retry).toBe(false);
  });
});

describe("createQueryClient failure reporting", () => {
  afterEach(() => setBackendFailureReporter(undefined));

  it("reports one unexpected backend failure per failed query", async () => {
    const report = vi.fn();
    setBackendFailureReporter(report);
    const client = createQueryClient();

    await client.fetchQuery({ queryKey: ["tree"], queryFn: failingWith(backendError500()) }).catch(() => undefined);

    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith({ code: ErrorCode.BACKEND_INTERNAL_ERROR, route: "genres/tree/", status: 500 });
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

    await client.fetchQuery({ queryKey: ["no-response"], queryFn: failingWith(error) }).catch(() => undefined);

    expect(report).toHaveBeenCalledWith({ code: ErrorCode.BACKEND_INTERNAL_ERROR });
  });

  it("does not report handled client errors", async () => {
    const report = vi.fn();
    setBackendFailureReporter(report);
    const client = createQueryClient();
    const notFound = new BackendError(ErrorCode.BACKEND_NOT_FOUND);
    recordBackendFailureContext(notFound, { status: 404, route: "genres/:id/" });

    await client.fetchQuery({ queryKey: ["missing"], queryFn: failingWith(notFound) }).catch(() => undefined);
    await client
      .fetchQuery({ queryKey: ["local"], queryFn: failingWith(new ClientError(ErrorCode.CLIENT_UNKNOWN)) })
      .catch(() => undefined);

    expect(report).not.toHaveBeenCalled();
  });

  it("does not let a throwing reporter replace the original error", async () => {
    setBackendFailureReporter(() => {
      throw new Error("transport down");
    });
    const client = createQueryClient();
    const error = backendError500();

    await expect(client.fetchQuery({ queryKey: ["boom"], queryFn: failingWith(error) })).rejects.toBe(error);
  });
});
