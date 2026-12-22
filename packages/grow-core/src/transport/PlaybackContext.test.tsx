import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { PlaybackContextProvider, usePlaybackContext } from "./PlaybackContext";
import { createQueryClient } from "./query-client";
import { setBackendFailureReporter } from "./backend-failure-reporter";
import { recordBackendFailureContext } from "./backend-failure";
import { BackendError, NetworkError } from "./app-errors/app-error";
import { ErrorCode } from "./app-errors/app-error-codes";

describe("PlaybackContextProvider", () => {
  it("refreshes on focus and invalidates old contexts", async () => {
    const load = vi.fn().mockResolvedValueOnce({ country: "FR" }).mockResolvedValue({ country: "AL" });
    const wrapper = ({ children }: { children: ReactNode }) => <PlaybackContextProvider loadContext={load}>{children}</PlaybackContextProvider>;
    const { result } = renderHook(() => usePlaybackContext(), { wrapper });
    await waitFor(() => expect(result.current.country).toBe("FR"));
    const old = result.current;
    await act(async () => { await result.current.refresh(); });
    expect(load).toHaveBeenCalledTimes(1);
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    await waitFor(() => expect(result.current.country).toBe("AL"));
    expect(old.isCurrent(old.key)).toBe(false);
  });
  it("exposes an initial failure and retries without inventing a country", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ country: null });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <PlaybackContextProvider loadContext={load}>{children}</PlaybackContextProvider>
    );
    const { result } = renderHook(() => usePlaybackContext(), { wrapper });
    await waitFor(() => expect(result.current.error).toBe("offline"));
    expect(result.current.ready).toBe(false);
    expect(result.current.country).toBeNull();
    await act(async () => { await result.current.refresh(true); });
    expect(result.current.ready).toBe(true);
    expect(result.current.error).toBeNull();
    expect(result.current.country).toBeNull();
  });
});

describe("PlaybackContextProvider failure reporting", () => {
  afterEach(() => setBackendFailureReporter(undefined));

  const unavailable = () => {
    const error = new BackendError(ErrorCode.BACKEND_UNAVAILABLE);
    recordBackendFailureContext(error, { status: 503, route: "playback/context/" });
    return error;
  };

  const setup = (load: () => Promise<unknown>) => {
    const report = vi.fn();
    setBackendFailureReporter(report);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <PlaybackContextProvider loadContext={load}>{children}</PlaybackContextProvider>
    );
    return { report, ...renderHook(() => usePlaybackContext(), { wrapper }) };
  };

  const refresh = (result: { current: ReturnType<typeof usePlaybackContext> }) =>
    act(async () => { await result.current.refresh(true).catch(() => {}); });

  it("reports one failure per outage, however many refreshes fail", async () => {
    const load = vi.fn().mockImplementation(async () => { throw unavailable(); });
    const { report, result } = setup(load);
    await waitFor(() => expect(result.current.error).not.toBeNull());

    await refresh(result);

    expect(load).toHaveBeenCalledTimes(2);
    expect(report).toHaveBeenCalledExactlyOnceWith(
      { kind: "server", code: ErrorCode.BACKEND_UNAVAILABLE, route: "playback/context/", status: 503 },
    );
  });

  it("reports again after a recovery", async () => {
    const load = vi.fn()
      .mockRejectedValueOnce(unavailable())
      .mockResolvedValueOnce({ country: "FR" })
      .mockRejectedValueOnce(unavailable());
    const { report, result } = setup(load);
    await waitFor(() => expect(result.current.error).not.toBeNull());

    await refresh(result);
    await refresh(result);

    expect(report).toHaveBeenCalledTimes(2);
  });

  it("does not let an unreportable failure use up the outage's report", async () => {
    const load = vi.fn()
      .mockRejectedValueOnce(new NetworkError(ErrorCode.NETWORK_CONNECTION_REFUSED))
      .mockRejectedValueOnce(unavailable());
    const { report, result } = setup(load);
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(report).not.toHaveBeenCalled();

    await refresh(result);

    expect(report).toHaveBeenCalledTimes(1);
  });

  it("is not reported again by a query that waited on the refresh", async () => {
    const load = vi.fn().mockImplementation(async () => { throw unavailable(); });
    const { report, result } = setup(load);
    await waitFor(() => expect(result.current.error).not.toBeNull());
    const client = createQueryClient({ onFallbackError: vi.fn() });

    await act(async () => {
      await client.fetchQuery({ queryKey: ["gated"], queryFn: () => result.current.refresh(true), retry: false })
        .catch(() => {});
    });

    expect(report).toHaveBeenCalledTimes(1);
  });

  it("reports a response that breaks the contract with its route", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { report, result } = setup(vi.fn().mockResolvedValue({ country: "France" }));
    await waitFor(() => expect(result.current.error).not.toBeNull());

    expect(report).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ kind: "contract", route: "playbackContext" }));
  });
});
