import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { AppError, AuthRequired, BackendError, ClientError, isRetryableError } from "./app-errors/app-error";
import { ErrorCode } from "./app-errors/app-error-codes";

const { createAppErrorFromResultMock, createNetworkOrBackendErrorMock } = vi.hoisted(() => ({
  createAppErrorFromResultMock: vi.fn(),
  createNetworkOrBackendErrorMock: vi.fn(),
}));

vi.mock("./app-errors/app-error-factory", async (importOriginal) => ({
  createAppErrorFromErrorCode: (await importOriginal<typeof import("./app-errors/app-error-factory")>())
    .createAppErrorFromErrorCode,
  createAppErrorFromResult: (...args: unknown[]) => createAppErrorFromResultMock(...args),
  createNetworkOrBackendError: (...args: unknown[]) => createNetworkOrBackendErrorMock(...args),
}));

import { classifyBackendFailure } from "./backend-failure";
import { fetchWrapper } from "./fetch-wrapper";

describe("fetchWrapper", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns parsed json when the response is ok", async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ id: 1 }) } as unknown as Response);

    const result = await fetchWrapper("things/");

    expect(result).toEqual({ id: 1 });
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      "things/",
      expect.objectContaining({ headers: { "Content-Type": "application/json" } }),
    );
  });

  it.each([200, 404, 500])("discards stale responses before parsing status %s or classifying them", async (status) => {
    const response = new Response("{}", { status });
    const json = vi.spyOn(response, "json");
    vi.mocked(fetch).mockResolvedValue(response);
    const aborted = new DOMException("Playback context changed", "AbortError");
    const onResponse = vi.fn(async () => { throw aborted; });

    await expect(fetchWrapper("things/", {}, undefined, false, undefined, onResponse)).rejects.toBe(aborted);

    expect(json).not.toHaveBeenCalled();
    expect(createAppErrorFromResultMock).not.toHaveBeenCalled();
    expect(createNetworkOrBackendErrorMock).not.toHaveBeenCalled();
  });

  it("returns null without reading the body for a 204 No Content response", async () => {
    const json = vi.fn();
    vi.mocked(fetch).mockResolvedValue({ ok: true, status: 204, json } as unknown as Response);

    expect(await fetchWrapper("things/")).toBeNull();
    expect(json).not.toHaveBeenCalled();
  });

  it("returns an array buffer when expectBinary is true", async () => {
    const buffer = new ArrayBuffer(4);
    vi.mocked(fetch).mockResolvedValue({ ok: true, arrayBuffer: async () => buffer } as unknown as Response);

    const result = await fetchWrapper("things/file", {}, undefined, true);

    expect(result).toBe(buffer);
  });

  it("appends query params with '?' when the url has none", async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({}) } as unknown as Response);

    await fetchWrapper("things/", {}, { page: 2, active: true });

    expect(vi.mocked(fetch)).toHaveBeenCalledWith("things/?page=2&active=true", expect.anything());
  });

  it("appends query params with '&' when the url already has a query string", async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({}) } as unknown as Response);

    await fetchWrapper("things/?existing=1", {}, { page: 2 });

    expect(vi.mocked(fetch)).toHaveBeenCalledWith("things/?existing=1&page=2", expect.anything());
  });

  it("merges caller-supplied headers over the defaults", async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({}) } as unknown as Response);

    await fetchWrapper("things/", { headers: { "X-Custom": "1" } });

    const [, options] = vi.mocked(fetch).mock.calls[0];
    expect((options as RequestInit).headers).toEqual({ "Content-Type": "application/json", "X-Custom": "1" });
  });

  it("throws the app error from a non-ok response ", async () => {
    const response = { ok: false } as unknown as Response;
    vi.mocked(fetch).mockResolvedValue(response);
    const appError = new AppError(ErrorCode.BACKEND_AUTH_ERROR);
    createAppErrorFromResultMock.mockResolvedValue(appError);

    await expect(fetchWrapper("things/")).rejects.toBe(appError);
    expect(createAppErrorFromResultMock).toHaveBeenCalledWith(response, undefined);
  });

  it.each([
    ["1", false],
    [null, true],
  ])("keeps throwing a 500 marked %s and leaves reporting to the server only then", async (marker, reportable) => {
    const headers = new Headers(marker ? { "X-Error-Reported": marker } : {});
    vi.mocked(fetch).mockResolvedValue({ ok: false, status: 500, headers } as unknown as Response);
    const appError = new BackendError(ErrorCode.BACKEND_INTERNAL_ERROR);
    createAppErrorFromResultMock.mockResolvedValue(appError);

    await expect(fetchWrapper("things/")).rejects.toBe(appError);
    expect(classifyBackendFailure(appError, "query") !== undefined).toBe(reportable);
  });

  it.each([
    [401, 1006, "Unauthorized", "Authentication required", "authentication_required", ErrorCode.BACKEND_UNAUTHORIZED, undefined],
    [403, 1004, "Forbidden", "You do not have permission to perform this action.", "permission_denied", ErrorCode.BACKEND_FORBIDDEN, undefined],
    [400, 6001, "Bad Request", "Invalid request", "suspicious_operation", ErrorCode.BACKEND_INVALID_INPUT, "contract"],
  ])(
    "treats the API's %s as final and not a server failure",
    async (status, apiCode, message, detailsMessage, detailsCode, errorCode, failureKind) => {
      const { createAppErrorFromResult } = await vi.importActual<typeof import("./app-errors/app-error-factory")>(
        "./app-errors/app-error-factory",
      );
      createAppErrorFromResultMock.mockImplementation(createAppErrorFromResult);
      const body = { code: apiCode, message, success: false, details: { message: detailsMessage, code: detailsCode } };
      const response = new Response(JSON.stringify(body), { status });
      Object.defineProperty(response, "url", { value: "https://api.example.test/things/" });
      vi.mocked(fetch).mockResolvedValue(response);

      const error = await fetchWrapper(
        "https://api.example.test/things/",
        {},
        undefined,
        false,
        "https://api.example.test",
      ).catch((thrown: unknown) => thrown);

      expect(error).toMatchObject({ code: errorCode });
      expect(error instanceof AuthRequired).toBe(status === 401);
      expect(isRetryableError(error)).toBe(false);
      expect(classifyBackendFailure(error, "query")?.kind).toBe(failureKind);
      expect(classifyBackendFailure(error, "mutation")?.kind).toBe(failureKind);
    },
  );

  it("rejects with the app error for a non-ok GET, so callers keep the typed error", async () => {
    const response = { ok: false } as unknown as Response;
    vi.mocked(fetch).mockResolvedValue(response);
    const appError = new AppError(ErrorCode.BACKEND_AUTH_ERROR);
    createAppErrorFromResultMock.mockResolvedValue(appError);

    await expect(
      fetchWrapper("things/"),
    ).rejects.toBe(appError);
  });

  it.each(["POST", "PUT", "PATCH", "DELETE"])(
    "throws for a non-ok %s response",
    async (method) => {
      vi.mocked(fetch).mockResolvedValue({ ok: false } as unknown as Response);
      const appError = new AppError(ErrorCode.BACKEND_AUTH_ERROR);
      createAppErrorFromResultMock.mockResolvedValue(appError);

      await expect(
        fetchWrapper("things/", { method }),
      ).rejects.toBe(appError);
    },
  );

  it("wraps a thrown non-AppError network failure via createNetworkOrBackendError and throws it", async () => {
    const networkFailure = new TypeError("Failed to fetch");
    vi.mocked(fetch).mockRejectedValue(networkFailure);
    const appError = new AppError(ErrorCode.BACKEND_AUTH_ERROR);
    createNetworkOrBackendErrorMock.mockReturnValue(appError);

    vi.useFakeTimers();
    const assertion = expect(fetchWrapper("things/")).rejects.toBe(appError);
    await vi.runAllTimersAsync();
    await assertion;
    vi.useRealTimers();
    expect(createNetworkOrBackendErrorMock).toHaveBeenCalledWith(networkFailure, "things/", undefined);
  });

  it("classifies a success response whose body is not JSON", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response("<html>", { status: 200 }));
    const appError = new AppError(ErrorCode.BACKEND_INVALID_RESPONSE);
    createNetworkOrBackendErrorMock.mockReturnValue(appError);

    await expect(fetchWrapper("things/")).rejects.toBe(appError);
    expect(createNetworkOrBackendErrorMock).toHaveBeenCalledWith(expect.any(SyntaxError), "things/", undefined);
  });

  it("retries a failing GET before throwing the wrapped network failure", async () => {
    const networkFailure = new TypeError("Failed to fetch");
    vi.mocked(fetch).mockRejectedValue(networkFailure);
    const appError = new AppError(ErrorCode.BACKEND_AUTH_ERROR);
    createNetworkOrBackendErrorMock.mockReturnValue(appError);
    vi.useFakeTimers();

    const pending = fetchWrapper("things/");
    const settled = expect(pending).rejects.toBe(appError);
    await vi.runAllTimersAsync();
    await settled;
    vi.useRealTimers();
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(3);
  });

  it("retries a GET once the network recovers", async () => {
    vi.useFakeTimers();
    vi.mocked(fetch)
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValue({ ok: true, json: async () => ({ id: 1 }) } as unknown as Response);

    const pending = fetchWrapper("things/");
    await vi.runAllTimersAsync();
    const result = await pending;
    vi.useRealTimers();

    expect(result).toEqual({ id: 1 });
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2);
  });

  it("throws a ClientError without calling fetch when the request is malformed", async () => {
    const pending = fetchWrapper("things/", { headers: { "X-Custom": "a\nb" } });

    await expect(pending).rejects.toBeInstanceOf(ClientError);
    await expect(pending).rejects.toMatchObject({
      code: ErrorCode.CLIENT_INTERNAL_ERROR,
      cause: expect.any(TypeError),
    });
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it("rejects a body on a lowercase get without encoding the body", async () => {
    const body = { toString: vi.fn(() => "x") } as unknown as BodyInit;

    await expect(fetchWrapper("things/", { method: "get", body })).rejects.toBeInstanceOf(ClientError);
    expect(body.toString).not.toHaveBeenCalled();
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it("skips validation when the Request global is missing", async () => {
    vi.stubGlobal("Request", undefined);
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ id: 1 }) } as unknown as Response);

    const result = await fetchWrapper("things/", { headers: { "X-Custom": "a\nb" } });

    expect(result).toEqual({ id: 1 });
  });

  it("does not turn a non-TypeError from Request into a ClientError", async () => {
    vi.stubGlobal(
      "Request",
      vi.fn(function () {
        throw new ReferenceError("boom");
      }),
    );
    createNetworkOrBackendErrorMock.mockReturnValue(new AppError(ErrorCode.NETWORK_FAILED_TO_FETCH));

    await expect(fetchWrapper("things/")).rejects.toMatchObject({ code: ErrorCode.NETWORK_FAILED_TO_FETCH });
    expect(createNetworkOrBackendErrorMock).toHaveBeenCalledWith(expect.any(ReferenceError), "things/", undefined);
  });

  it("rejects a body on a GET without calling fetch", async () => {

    await expect(
      fetchWrapper("things/", { body: "x" }),
    ).rejects.toMatchObject({ code: ErrorCode.CLIENT_INTERNAL_ERROR });
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it("does not retry a POST network failure", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("Failed to fetch"));
    createNetworkOrBackendErrorMock.mockReturnValue(new AppError(ErrorCode.BACKEND_AUTH_ERROR));

    await expect(
      fetchWrapper("things/", { method: "POST" }),
    ).rejects.toBeInstanceOf(AppError);

    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
  });

  it("does not retry a GET aborted by its signal", async () => {
    const controller = new AbortController();
    controller.abort();
    const aborted = new DOMException("Aborted", "AbortError");
    vi.mocked(fetch).mockRejectedValue(aborted);

    await expect(fetchWrapper("things/", { signal: controller.signal })).rejects.toBe(aborted);

    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
  });

  it("rethrows a caller abort without classifying it as a failure", async () => {
    const controller = new AbortController();
    controller.abort();
    const abortError = new DOMException("Aborted", "AbortError");
    vi.mocked(fetch).mockRejectedValue(abortError);

    await expect(
      fetchWrapper("things/", { signal: controller.signal }),
    ).rejects.toBe(abortError);
    expect(createNetworkOrBackendErrorMock).not.toHaveBeenCalled();
  });

  it("rethrows a caller abort with a custom reason without reporting it", async () => {
    const controller = new AbortController();
    const reason = new Error("superseded");
    controller.abort(reason);
    vi.mocked(fetch).mockRejectedValue(reason);

    await expect(
      fetchWrapper("things/", { signal: controller.signal }),
    ).rejects.toBe(reason);
  });

  it("reports a timeout signal as a failure", async () => {
    const controller = new AbortController();
    controller.abort(new DOMException("Timed out", "TimeoutError"));
    vi.mocked(fetch).mockRejectedValue(new DOMException("Timed out", "TimeoutError"));
    createNetworkOrBackendErrorMock.mockReturnValue(new AppError(ErrorCode.NETWORK_TIMEOUT));

    await expect(
      fetchWrapper("things/", { signal: controller.signal }),
    ).rejects.toBeInstanceOf(AppError);
  });

  it("still reports an AbortError when the caller's signal was not aborted", async () => {
    vi.mocked(fetch).mockRejectedValue(new DOMException("Aborted", "AbortError"));
    createNetworkOrBackendErrorMock.mockReturnValue(new AppError(ErrorCode.NETWORK_ABORT_ERROR));

    await expect(
      fetchWrapper("things/", { method: "POST", signal: new AbortController().signal }),
    ).rejects.toBeInstanceOf(AppError);
  });

  it("does not retry a GET that gets an error response", async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false, status: 500 } as unknown as Response);
    createAppErrorFromResultMock.mockResolvedValue(new AppError(ErrorCode.BACKEND_AUTH_ERROR));

    await expect(fetchWrapper("things/")).rejects.toBeInstanceOf(AppError);

    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
  });

  it("passes backendBaseUrl through to the error factories", async () => {
    const response = { ok: false } as unknown as Response;
    vi.mocked(fetch).mockResolvedValue(response);
    createAppErrorFromResultMock.mockResolvedValue(new AppError(ErrorCode.BACKEND_AUTH_ERROR));

    await expect(fetchWrapper("things/", {}, undefined, false, "https://backend.example.com")).rejects.toBeInstanceOf(AppError);

    expect(createAppErrorFromResultMock).toHaveBeenCalledWith(response, "https://backend.example.com");
  });
});
