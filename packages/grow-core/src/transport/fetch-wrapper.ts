import {
  createAppErrorFromErrorCode,
  createAppErrorFromResult,
  createNetworkOrBackendError,
} from "./app-errors/app-error-factory";
import { AppError } from "./app-errors/app-error";
import { ErrorCode } from "./app-errors/app-error-codes";
import { isReportedByServer, recordBackendFailureContext, toRouteModel } from "./backend-failure";

// Stale keep-alive connections (e.g. browser↔Cloudflare) can drop a request before it reaches the server.
const NETWORK_RETRY_DELAYS_MS = [300, 900];

const fetchWithNetworkRetry = async (url: string, options: RequestInit): Promise<Response> => {
  const method = (options.method ?? "GET").toUpperCase();
  const retryable = method === "GET" || method === "HEAD";
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetch(url, options);
    } catch (error) {
      if (!retryable || options.signal?.aborted || attempt >= NETWORK_RETRY_DELAYS_MS.length) throw error;
      await new Promise((resolve) => setTimeout(resolve, NETWORK_RETRY_DELAYS_MS[attempt]));
    }
  }
};

// fetch rejects a malformed request (bad URL, header value, method) with the same TypeError as a
// dropped connection; building the Request first tells our bug apart. The body is left out so it
// isn't encoded twice, hence the manual body-on-GET/HEAD check.
// ponytail: only catches what the Request constructor validates, not errors raised mid-fetch.
// React Native's URL polyfill doesn't reject bad URLs, so the check is weaker there.
const assertWellFormedRequest = (url: string, options: RequestInit) => {
  if (typeof Request !== "function" || typeof URL !== "function") return;
  try {
    const base = globalThis.document?.baseURI ?? globalThis.location?.href;
    const { method } = new Request(new URL(url, base), { ...options, body: undefined });
    if (options.body != null && (method === "GET" || method === "HEAD")) {
      throw new TypeError(`${method} request cannot have a body`);
    }
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    throw Object.assign(createAppErrorFromErrorCode(ErrorCode.CLIENT_INTERNAL_ERROR), { cause: error });
  }
};

// fetch rejects with the signal's reason, so a custom reason is still the caller's abort;
// AbortSignal.timeout() is the exception: it is a real failure to report.
const isCallerAbort = (error: unknown, signal: RequestInit["signal"]) =>
  !!signal?.aborted && (error as { name?: unknown } | null)?.name !== "TimeoutError";

export const fetchWrapper = async <T>(
  url: string,
  requiresAuth: boolean,
  options: RequestInit = {},
  accessToken?: string,
  queryParams?: Record<string, string | number | boolean>,
  handleMissingRequiredSession?: () => void,
  handleError?: (error: Error) => void,
  expectBinary: boolean = false,
  backendBaseUrl?: string,
  onResponse?: (response: Response) => void | Promise<void>,
): Promise<T | null> => {
  const urlWithParams = queryParams
    ? `${url}${url.includes("?") ? "&" : "?"}${new URLSearchParams(
        Object.entries(queryParams).map(([key, value]) => [key, String(value)]),
      ).toString()}`
    : url;

  const finalUrl = urlWithParams;

  // Don't set Content-Type for FormData - let browser set it with boundary
  const isFormData = options.body instanceof FormData;
  const finalOptions: RequestInit = {
    ...options,
    headers: {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
      ...(options.headers || {}),
    },
  };

  if (requiresAuth && !accessToken) {
    handleMissingRequiredSession?.();
    return null;
  }

  let responseHookFailed = false;
  let response: Response | undefined;
  try {
    assertWellFormedRequest(finalUrl, finalOptions);
    const result = await fetchWithNetworkRetry(finalUrl, finalOptions);
    response = result;
    try {
      await onResponse?.(result);
    } catch (error) {
      responseHookFailed = true;
      throw error;
    }

    if (!result.ok) {
      const appError = await createAppErrorFromResult(result, backendBaseUrl);
      throw appError;
    }

    if (result.status === 204) {
      return null;
    }

    if (expectBinary) {
      return (await result.arrayBuffer()) as T;
    } else {
      return result.json();
    }
  } catch (caughtError: unknown) {
    if (responseHookFailed || isCallerAbort(caughtError, finalOptions.signal)) throw caughtError;
    let appError: AppError | null = null;
    if (caughtError instanceof AppError) {
      appError = caughtError;
    } else {
      appError = createNetworkOrBackendError(caughtError, finalUrl, backendBaseUrl);
    }
    recordBackendFailureContext(appError, {
      status: response?.status,
      reportedByServer: response && isReportedByServer(response),
      route: backendBaseUrl ? toRouteModel(finalUrl, backendBaseUrl) : undefined,
    });

    // Report it, then still reject: callers (React Query's retry policy) need the typed error.
    handleError?.(appError);
    throw appError;
  }
};
