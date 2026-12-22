import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { AuthRequired, BackendError, NetworkError } from "../app-errors/app-error";
import { ErrorCode } from "../app-errors/app-error-codes";
import { markBackendReachable, markBackendUnreachable, useBackendReachable } from "../backend-reachability";

const { setConnectivityErrorMock, clearConnectivityErrorMock, clearSessionMock, rawFetchMock } = vi.hoisted(() => ({
  setConnectivityErrorMock: vi.fn(),
  clearConnectivityErrorMock: vi.fn(),
  clearSessionMock: vi.fn(),
  rawFetchMock: vi.fn(),
}));

vi.mock("../connectivity-error-context", () => ({
  useConnectivityError: () => ({
    setConnectivityError: setConnectivityErrorMock,
    clearConnectivityError: clearConnectivityErrorMock,
  }),
}));
vi.mock("../../auth/SessionContext", () => ({
  useSession: () => ({ clearSession: clearSessionMock, session: null, sessionRestored: true }),
}));
vi.mock("../fetch-wrapper", () => ({
  fetchWrapper: (...args: unknown[]) => rawFetchMock(...args),
}));

import { useBackendRequest, type ResponseHook } from "./use-backend-request";

// The seventh argument of fetchWrapper: the error handler `request` passes through.
const errorHandlerOfLastCall = (): ((error: Error) => void) => rawFetchMock.mock.calls[0][6];

const runRequest = () => {
  const { result } = renderHook(() => useBackendRequest(() => "https://api.example.com"));
  result.current.request("genres/tree/", true, false);
  return errorHandlerOfLastCall();
};

describe("useBackendRequest error handling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rawFetchMock.mockResolvedValue(undefined);
  });

  it("leaves a failed read to its caller: a 503 sets no global state", () => {
    const handleError = runRequest();

    handleError(new BackendError(ErrorCode.BACKEND_UNAVAILABLE));

    expect(setConnectivityErrorMock).not.toHaveBeenCalled();
  });

  it("leaves a 404 to its caller", () => {
    const handleError = runRequest();

    handleError(new BackendError(ErrorCode.BACKEND_NOT_FOUND));

    expect(setConnectivityErrorMock).not.toHaveBeenCalled();
  });

  it("does not set the auth state for a network failure", () => {
    const handleError = runRequest();

    handleError(new NetworkError(ErrorCode.NETWORK_NOT_FOUND));

    expect(setConnectivityErrorMock).not.toHaveBeenCalled();
  });

  it("clears the session and sets the global state on AuthRequired", () => {
    const handleError = runRequest();
    const error = new AuthRequired(ErrorCode.SESSION_REQUIRED);

    handleError(error);

    expect(clearSessionMock).toHaveBeenCalledOnce();
    expect(setConnectivityErrorMock).toHaveBeenCalledWith(error);
  });

  it("sets the global state on a Spotify authorization error", () => {
    const handleError = runRequest();
    const error = new BackendError(ErrorCode.BACKEND_SPOTIFY_AUTHORIZATION_REQUIRED);

    handleError(error);

    expect(setConnectivityErrorMock).toHaveBeenCalledWith(error);
  });

  it("keeps auth-detail errors out of the global state, as before", () => {
    const handleError = runRequest();

    handleError(new BackendError(ErrorCode.BACKEND_GOOGLE_OAUTH_CODE_INVALID_OR_EXPIRED));

    expect(setConnectivityErrorMock).not.toHaveBeenCalled();
  });
});

describe("useBackendRequest backend reachability", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rawFetchMock.mockResolvedValue(undefined);
  });
  afterEach(() => markBackendReachable());

  // The tenth argument of fetchWrapper: the response hook `request` passes through.
  const responseHandlerOfLastCall = (): ResponseHook => rawFetchMock.mock.calls[0][9];

  const renderRequest = () =>
    renderHook(() => ({
      ...useBackendRequest(() => "https://api.example.com"),
      reachable: useBackendReachable(),
    }));

  it("marks the backend reachable on a backend response", () => {
    markBackendUnreachable();
    const { result } = renderRequest();
    result.current.request("genres/tree/", true, false);

    act(() => {
      void responseHandlerOfLastCall()(new Response(null));
    });

    expect(result.current.reachable).toBe(true);
  });

  it("leaves the offline state alone on a third-party response", () => {
    markBackendUnreachable();
    const { result } = renderRequest();
    result.current.request("https://third-party.example/asset.png", false, false);

    act(() => {
      void responseHandlerOfLastCall()(new Response(null));
    });

    expect(result.current.reachable).toBe(false);
  });
});
