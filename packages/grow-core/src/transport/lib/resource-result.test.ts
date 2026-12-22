import { describe, it, expect } from "vitest";
import { z } from "zod";
import { AuthRequired, BackendError, BadRequestError, NetworkError, ServiceError } from "../app-errors/app-error";
import { ErrorCode } from "../app-errors/app-error-codes";
import { readRetry, toResourceResult } from "./resource-result";

const refetch = () => {};
const base = { id: "id-1", isValidId: true, data: undefined, error: null, isPending: false, refetch };
const notFound = new BackendError(ErrorCode.BACKEND_NOT_FOUND);

describe("toResourceResult", () => {
  it("is idle without an id", () => {
    expect(toResourceResult({ ...base, id: null })).toEqual({ status: "idle" });
  });

  it("is not found for an invalid id, even without an error", () => {
    expect(toResourceResult({ ...base, isValidId: false, isPending: true })).toEqual({ status: "not-found" });
  });

  it("is not found on a 404 and an error with retry on any other failure", () => {
    expect(toResourceResult({ ...base, error: notFound })).toEqual({ status: "not-found" });
    expect(toResourceResult({ ...base, error: new Error("boom") })).toEqual({ status: "error", retry: refetch });
  });

  it("is loading while pending or without data", () => {
    expect(toResourceResult({ ...base, isPending: true })).toEqual({ status: "loading" });
    expect(toResourceResult({ ...base })).toEqual({ status: "loading" });
  });

  it("carries the data on success", () => {
    expect(toResourceResult({ ...base, data: { a: 1 } })).toEqual({ status: "success", data: { a: 1 } });
  });
});

describe("readRetry", () => {
  it("never retries an AuthRequired, so a rejected token gives one request", () => {
    expect(readRetry(0, new AuthRequired(ErrorCode.BACKEND_UNAUTHORIZED))).toBe(false);
  });

  it("never retries a bad request or an auth-detail backend error", () => {
    expect(readRetry(0, new BadRequestError(ErrorCode.BACKEND_INVALID_INPUT))).toBe(false);
    expect(readRetry(0, new BackendError(ErrorCode.BACKEND_GOOGLE_AUTHENTICATION_ERROR))).toBe(false);
  });

  it("retries network and service failures", () => {
    expect(readRetry(0, new NetworkError(ErrorCode.NETWORK_TIMEOUT))).toBe(true);
    expect(readRetry(0, new ServiceError(ErrorCode.SERVICE_BAD_REQUEST))).toBe(true);
  });

  it("never retries a 404", () => {
    expect(readRetry(0, notFound)).toBe(false);
  });

  it("never retries a schema mismatch", () => {
    expect(readRetry(0, new z.ZodError([]))).toBe(false);
  });

  it("retries other failures up to three times", () => {
    expect(readRetry(2, new Error("boom"))).toBe(true);
    expect(readRetry(3, new Error("boom"))).toBe(false);
  });
});
