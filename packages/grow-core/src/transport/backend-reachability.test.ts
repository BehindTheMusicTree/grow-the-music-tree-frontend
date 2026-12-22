import { describe, it, expect, afterEach, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { createQueryClient } from "./query-client";
import { markBackendReachable, markBackendUnreachable, useBackendReachable } from "./backend-reachability";
import { NetworkError } from "./app-errors/app-error";
import { ErrorCode } from "./app-errors/app-error-codes";

afterEach(() => markBackendReachable());

const failReadWith = async (error: Error) => {
  const client = createQueryClient({ onFallbackError: vi.fn() });
  await act(async () => {
    await client
      .fetchQuery({ queryKey: ["tree"], queryFn: () => Promise.reject(error), retry: false })
      .catch(() => undefined);
  });
};

describe("useBackendReachable", () => {
  it("starts reachable", () => {
    const { result } = renderHook(() => useBackendReachable());

    expect(result.current).toBe(true);
  });

  it("becomes unreachable when a read fails with a terminal network error", async () => {
    const { result } = renderHook(() => useBackendReachable());

    await failReadWith(new NetworkError(ErrorCode.NETWORK_FAILED_TO_FETCH));

    expect(result.current).toBe(false);
  });

  it("does not treat an aborted call as an unreachable backend", async () => {
    const { result } = renderHook(() => useBackendReachable());

    await failReadWith(new NetworkError(ErrorCode.NETWORK_ABORT_ERROR));

    expect(result.current).toBe(true);
  });

  it("becomes reachable again when the browser reports online", () => {
    markBackendUnreachable();
    const { result } = renderHook(() => useBackendReachable());

    act(() => {
      window.dispatchEvent(new Event("online"));
    });

    expect(result.current).toBe(true);
  });
});
