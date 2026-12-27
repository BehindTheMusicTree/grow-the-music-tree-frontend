import { ErrorCode } from "./app-error-codes";
import { getSpotifyAllowlistMessage } from "./app-error-messages";
import {
  AppError,
  NetworkError,
  BackendError,
  AuthRequired,
  ClientError,
  ServiceError,
  InvalidInputError,
} from "./app-error";

export function createAppErrorFromErrorCode(code: ErrorCode, json?: object): AppError {
  if ([ErrorCode.BACKEND_UNAUTHORIZED, ErrorCode.SESSION_EXPIRED].includes(code)) {
    return new AuthRequired(code);
  } else if (code.startsWith("NET")) {
    return new NetworkError(code);
  } else if (code.startsWith("BAC")) {
    return new BackendError(code);
  } else if (code.startsWith("CLI")) {
    return new ClientError(code);
  } else if (code.startsWith("SER")) {
    return new ServiceError(code);
  } else if (code.startsWith("INP")) {
    return new InvalidInputError(code, json || {});
  }
  return new AppError(code);
}

export const backendServerErrorCode = (status: number): ErrorCode =>
  status === 502 || status === 503 || status === 504 ? ErrorCode.BACKEND_UNAVAILABLE : ErrorCode.BACKEND_INTERNAL_ERROR;

/**
 * `backendBaseUrl` is passed in by the caller (rather than read from a hardcoded app-specific
 * env var / site-urls helper) so this transport layer stays app-agnostic. Pass the same base URL
 * your `useFetchWrapper` was configured with; omit it and backend-vs-service error classification
 * degrades to always treating responses as "service" (non-backend) errors.
 */
export async function createAppErrorFromResult(result: Response, backendBaseUrl?: string): Promise<AppError> {
  const isBackendError = !!backendBaseUrl && result.url.includes(backendBaseUrl);
  if (result.status === 400) {
    if (isBackendError) {
      try {
        const json = await result.json();
        return createAppErrorFromErrorCode(ErrorCode.BACKEND_INVALID_INPUT, json);
      } catch {
        return createAppErrorFromErrorCode(ErrorCode.BACKEND_INVALID_INPUT);
      }
    } else {
      return createAppErrorFromErrorCode(ErrorCode.SERVICE_BAD_REQUEST);
    }
  } else if (result.status === 401) {
    if (isBackendError) {
      try {
        const body = (await result.json()) as {
          code?: number;
          details?: { code?: string; message?: string };
        };
        const apiCode = body?.code;
        const detailsCode = body?.details?.code;
        if (detailsCode === "google_oauth_code_invalid_or_expired") {
          return new BackendError(
            ErrorCode.BACKEND_GOOGLE_OAUTH_CODE_INVALID_OR_EXPIRED,
            body.details?.message,
          );
        }
        if (detailsCode === "spotify_oauth_code_invalid_or_expired") {
          return new BackendError(
            ErrorCode.BACKEND_SPOTIFY_OAUTH_CODE_INVALID_OR_EXPIRED,
            body.details?.message,
          );
        }
        if (detailsCode === "spotify_user_not_in_allowlist") {
          return new BackendError(
            ErrorCode.BACKEND_SPOTIFY_USER_NOT_IN_ALLOWLIST,
            getSpotifyAllowlistMessage(),
          );
        }
        if (detailsCode === "spotify_authentication_error") {
          return new BackendError(
            ErrorCode.BACKEND_SPOTIFY_AUTHENTICATION_ERROR,
            body.details?.message,
          );
        }
        if (detailsCode === "google_authentication_error") {
          return new BackendError(
            ErrorCode.BACKEND_GOOGLE_AUTHENTICATION_ERROR,
            body.details?.message,
          );
        }
        if (
          detailsCode === "google_oauth_redirect_uri_mismatch" ||
          detailsCode === "google_oauth_invalid_client"
        ) {
          return new BackendError(
            ErrorCode.BACKEND_GOOGLE_OAUTH_MISCONFIGURED,
            body.details?.message,
          );
        }
        if (detailsCode === "google_oauth_unauthorized_client") {
          return new BackendError(
            ErrorCode.BACKEND_GOOGLE_OAUTH_UNAUTHORIZED_CLIENT,
            body.details?.message,
          );
        }
        if (
          apiCode === 1006 ||
          detailsCode === "authentication_required" ||
          apiCode === 1001
        ) {
          return createAppErrorFromErrorCode(ErrorCode.BACKEND_UNAUTHORIZED);
        }
      } catch {
        // ignore parse failure, fallback below
      }
      return createAppErrorFromErrorCode(ErrorCode.BACKEND_UNAUTHORIZED);
    } else {
      return createAppErrorFromErrorCode(ErrorCode.SERVICE_UNAUTHORIZED);
    }
  } else if (result.status === 403) {
    if (isBackendError) {
      try {
        const body = (await result.json()) as { code?: number; details?: { code?: string } };
        const apiCode = body?.code;
        const detailsCode = body?.details?.code;
        if (apiCode === 1005 || detailsCode === "spotify_authorization_required") {
          return createAppErrorFromErrorCode(ErrorCode.BACKEND_SPOTIFY_AUTHORIZATION_REQUIRED);
        }
      } catch {
        // ignore parse failure, fallback below
      }
      return createAppErrorFromErrorCode(ErrorCode.BACKEND_FORBIDDEN);
    } else {
      return createAppErrorFromErrorCode(ErrorCode.SERVICE_FORBIDDEN);
    }
  } else if (result.status === 404) {
    if (isBackendError) {
      return createAppErrorFromErrorCode(ErrorCode.BACKEND_NOT_FOUND);
    } else {
      return createAppErrorFromErrorCode(ErrorCode.SERVICE_NOT_FOUND);
    }
  } else if (result.status === 405) {
    if (isBackendError) {
      return createAppErrorFromErrorCode(ErrorCode.BACKEND_METHOD_NOT_ALLOWED);
    } else {
      return createAppErrorFromErrorCode(ErrorCode.SERVICE_METHOD_NOT_ALLOWED);
    }
  } else if (result.status === 408) {
    if (isBackendError) {
      return createAppErrorFromErrorCode(ErrorCode.BACKEND_REQUEST_TIMEOUT);
    } else {
      return createAppErrorFromErrorCode(ErrorCode.SERVICE_REQUEST_TIMEOUT);
    }
  } else if (result.status === 409) {
    if (isBackendError) {
      try {
        const body = (await result.json()) as { detail?: unknown };
        if (typeof body?.detail === "string") return new ClientError(ErrorCode.CLIENT_CONFLICT, body.detail);
      } catch {
        // ignore parse failure
      }
    }
    return createAppErrorFromErrorCode(ErrorCode.CLIENT_CONFLICT);
  } else if (result.status === 429) {
    return createAppErrorFromErrorCode(ErrorCode.CLIENT_RATE_LIMITED);
  } else if (result.status === 500) {
    if (isBackendError) {
      try {
        const body = (await result.json()) as { details?: { code?: string; message?: string } };
        const detailsCode = body?.details?.code;
        if (detailsCode === "spotify_invalid_client") {
          return new BackendError(
            ErrorCode.BACKEND_SPOTIFY_OAUTH_INVALID_CLIENT,
            body.details?.message,
          );
        }
      } catch {
        // ignore parse failure
      }
      return createAppErrorFromErrorCode(ErrorCode.BACKEND_INTERNAL_ERROR);
    } else {
      return createAppErrorFromErrorCode(ErrorCode.SERVICE_INTERNAL_ERROR);
    }
  } else if (result.status >= 500 && result.status <= 599) {
    // Gateway and overload statuses (incl. the API's 503 query_timeout) mean the backend could not answer, not that the client misbehaved.
    if (isBackendError) {
      return createAppErrorFromErrorCode(backendServerErrorCode(result.status));
    } else {
      return createAppErrorFromErrorCode(ErrorCode.SERVICE_INTERNAL_ERROR);
    }
  }
  return createAppErrorFromErrorCode(ErrorCode.CLIENT_UNKNOWN);
}

export function createNetworkOrBackendError(error: unknown, url: string, backendBaseUrl?: string): AppError {
  const isBackendError = !!backendBaseUrl && url.includes(backendBaseUrl);

  // Only reading a received response body throws this, so it is checked before the connection state.
  if (error instanceof SyntaxError) {
    return createAppErrorFromErrorCode(isBackendError ? ErrorCode.BACKEND_INVALID_RESPONSE : ErrorCode.SERVICE_UNKNOWN);
  }

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return createAppErrorFromErrorCode(ErrorCode.NETWORK_OFFLINE);
  }

  // Handle non-Error objects
  if (!(error instanceof Error)) {
    if (typeof error === "string") {
      return isBackendError
        ? createAppErrorFromErrorCode(ErrorCode.BACKEND_INTERNAL_ERROR)
        : createAppErrorFromErrorCode(ErrorCode.NETWORK_UNKNOWN);
    }
    return createAppErrorFromErrorCode(ErrorCode.NETWORK_UNKNOWN);
  }

  if (error instanceof TypeError) {
    if (error.message.includes("timeout")) {
      return isBackendError
        ? createAppErrorFromErrorCode(ErrorCode.BACKEND_REQUEST_TIMEOUT)
        : createAppErrorFromErrorCode(ErrorCode.NETWORK_TIMEOUT);
    }
    // fetch rejects with a browser-specific TypeError ("Failed to fetch", "Load failed",
    // "NetworkError when attempting to fetch resource.") that can't tell a dropped client
    // connection from a down backend, so it must not be blamed on the backend.
    return createAppErrorFromErrorCode(ErrorCode.NETWORK_FAILED_TO_FETCH);
  }

  if (error.name === "AbortError") {
    return createAppErrorFromErrorCode(ErrorCode.NETWORK_ABORT_ERROR);
  }

  if (error.message?.includes("Failed to fetch")) {
    return createAppErrorFromErrorCode(ErrorCode.NETWORK_FAILED_TO_FETCH);
  }

  if (error.message?.includes("not found")) {
    return isBackendError
      ? createAppErrorFromErrorCode(ErrorCode.BACKEND_NOT_FOUND)
      : createAppErrorFromErrorCode(ErrorCode.NETWORK_NOT_FOUND);
  }

  return isBackendError
    ? createAppErrorFromErrorCode(ErrorCode.BACKEND_INTERNAL_ERROR)
    : createAppErrorFromErrorCode(ErrorCode.NETWORK_UNKNOWN);
}
