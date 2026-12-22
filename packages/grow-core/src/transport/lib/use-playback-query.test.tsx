import { describe, it, expect, beforeEach, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, keepPreviousData } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { z } from "zod";

const playbackState = vi.hoisted(() => ({
  key: "FR:1" as string | null,
  ready: true,
  fetchBound: vi.fn(),
}));
vi.mock("../PlaybackContext", () => ({ usePlaybackContext: () => playbackState }));
vi.mock("../usePlaybackFetch", () => ({ usePlaybackFetch: () => ({ fetchBound: playbackState.fetchBound }) }));

import { usePlaybackQuery } from "./use-playback-query";
import { PlaybackCountryMismatch } from "../playback-stale";

const wrapper = ({ children }: { children: ReactNode }) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
};
const abort = () => new DOMException("Playback context changed", "AbortError");
const useIt = (enabled = true) =>
  usePlaybackQuery({
    getBackendBaseUrl: () => "https://api.example.com",
    queryKey: ["thing"],
    queryFn: (fetchBound) => fetchBound("thing/"),
    schema: z.object({ ok: z.boolean() }),
    enabled,
  });

describe("usePlaybackQuery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    playbackState.key = "FR:1";
    playbackState.ready = true;
  });

  it("runs the query through fetchBound", async () => {
    playbackState.fetchBound.mockResolvedValue({ ok: true });
    const { result } = renderHook(() => useIt(), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual({ ok: true }));
    expect(playbackState.fetchBound).toHaveBeenCalledWith("thing/");
  });

  it("stays disabled until the playback context is ready", () => {
    playbackState.ready = false;
    const { result } = renderHook(() => useIt(), { wrapper });
    expect(result.current.fetchStatus).toBe("idle");
    expect(playbackState.fetchBound).not.toHaveBeenCalled();
  });

  it("appends the playback key and re-runs when it changes", async () => {
    playbackState.fetchBound.mockResolvedValue({ ok: true });
    const { result, rerender } = renderHook(() => useIt(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    playbackState.key = "AL:2";
    rerender();
    await waitFor(() => expect(playbackState.fetchBound).toHaveBeenCalledTimes(2));
  });

  it("keeps previous data for the same playback key while a new query loads", async () => {
    let resolveSecond: (value: unknown) => void = () => {};
    playbackState.fetchBound
      .mockResolvedValueOnce({ ok: true })
      .mockReturnValueOnce(new Promise((resolve) => { resolveSecond = resolve; }));
    const { result, rerender } = renderHook(
      ({ id }: { id: string }) => usePlaybackQuery({
        getBackendBaseUrl: () => "https://api.example.com",
        queryKey: ["thing", id],
        queryFn: (fetchBound) => fetchBound(`thing/${id}`),
        schema: z.object({ ok: z.boolean() }),
        placeholderData: keepPreviousData,
      }),
      { wrapper, initialProps: { id: "a" } },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    rerender({ id: "b" });
    expect(result.current.isPlaceholderData).toBe(true);
    expect(result.current.data).toEqual({ ok: true });
    resolveSecond({ ok: false });
    await waitFor(() => expect(result.current.data).toEqual({ ok: false }));
  });

  it("drops previous data once the playback key changes", async () => {
    let resolveSecond: (value: unknown) => void = () => {};
    playbackState.fetchBound
      .mockResolvedValueOnce({ ok: true })
      .mockReturnValueOnce(new Promise((resolve) => { resolveSecond = resolve; }));
    const { result, rerender } = renderHook(
      () => usePlaybackQuery({
        getBackendBaseUrl: () => "https://api.example.com",
        queryKey: ["thing"],
        queryFn: (fetchBound) => fetchBound("thing/"),
        schema: z.object({ ok: z.boolean() }),
        placeholderData: keepPreviousData,
      }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    playbackState.key = "AL:2";
    rerender();
    expect(result.current.data).toBeUndefined();
    expect(result.current.isPending).toBe(true);
    resolveSecond({ ok: false });
    await waitFor(() => expect(result.current.data).toEqual({ ok: false }));
  });

  it("never keeps data across a null playback key, even when the old query key ends in null", async () => {
    playbackState.key = null;
    playbackState.fetchBound
      .mockResolvedValueOnce({ ok: true })
      .mockReturnValueOnce(new Promise(() => {}));
    const { result, rerender } = renderHook(
      ({ id }: { id: string | null }) => usePlaybackQuery({
        getBackendBaseUrl: () => "https://api.example.com",
        queryKey: ["thing", id],
        queryFn: (fetchBound) => fetchBound(`thing/${id}`),
        schema: z.object({ ok: z.boolean() }),
        placeholderData: keepPreviousData,
      }),
      { wrapper, initialProps: { id: null as string | null } },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    rerender({ id: "b" });
    expect(result.current.isPlaceholderData).toBe(false);
    expect(result.current.data).toBeUndefined();
  });

  it("retries once, with no delay, after a stale-context abort", async () => {
    playbackState.fetchBound.mockRejectedValueOnce(abort()).mockResolvedValueOnce({ ok: true });
    const { result } = renderHook(() => useIt(), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual({ ok: true }));
    expect(playbackState.fetchBound).toHaveBeenCalledTimes(2);
  });

  it("retries once, with no delay, after a country mismatch that did not settle", async () => {
    playbackState.fetchBound.mockRejectedValueOnce(new PlaybackCountryMismatch()).mockResolvedValueOnce({ ok: true });
    const { result } = renderHook(() => useIt(), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual({ ok: true }));
    expect(playbackState.fetchBound).toHaveBeenCalledTimes(2);
  });

  it("gives up after the second stale abort and does not retry other errors", async () => {
    playbackState.fetchBound.mockRejectedValue(abort());
    const first = renderHook(() => useIt(), { wrapper });
    await waitFor(() => expect(first.result.current.isError).toBe(true));
    expect(playbackState.fetchBound).toHaveBeenCalledTimes(2);

    playbackState.fetchBound.mockReset();
    playbackState.fetchBound.mockRejectedValue(new Error("boom"));
    const second = renderHook(() => useIt(), { wrapper });
    await waitFor(() => expect(second.result.current.isError).toBe(true));
    expect(playbackState.fetchBound).toHaveBeenCalledTimes(1);
  });
});
