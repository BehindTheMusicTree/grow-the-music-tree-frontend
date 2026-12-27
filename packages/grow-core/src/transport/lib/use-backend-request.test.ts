import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { markBackendReachable, markBackendUnreachable, useBackendReachable } from "../backend-reachability";

const { rawFetchMock } = vi.hoisted(() => ({ rawFetchMock: vi.fn() }));

vi.mock("../fetch-wrapper", () => ({
  fetchWrapper: (...args: unknown[]) => rawFetchMock(...args),
}));

import { useBackendRequest, type ResponseHook } from "./use-backend-request";

describe("useBackendRequest backend reachability", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rawFetchMock.mockResolvedValue(undefined);
  });
  afterEach(() => markBackendReachable());

  // The sixth argument of fetchWrapper: the response hook `request` passes through.
  const responseHandlerOfLastCall = (): ResponseHook => rawFetchMock.mock.calls[0][5];

  const renderRequest = () =>
    renderHook(() => ({
      ...useBackendRequest(() => "https://api.example.com"),
      reachable: useBackendReachable(),
    }));

  it("marks the backend reachable on a backend response", () => {
    markBackendUnreachable();
    const { result } = renderRequest();
    result.current.request("genres/tree/", true);

    act(() => {
      void responseHandlerOfLastCall()(new Response(null));
    });

    expect(result.current.reachable).toBe(true);
  });

  it("leaves the offline state alone on a third-party response", () => {
    markBackendUnreachable();
    const { result } = renderRequest();
    result.current.request("https://third-party.example/asset.png", false);

    act(() => {
      void responseHandlerOfLastCall()(new Response(null));
    });

    expect(result.current.reachable).toBe(false);
  });
});
