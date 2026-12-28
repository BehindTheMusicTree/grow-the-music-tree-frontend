import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { z } from "zod";

type Deferred = { resolve: (value: unknown) => void; reject: (error: Error) => void };
const { fetchMock, pending } = vi.hoisted(() => ({
  fetchMock: vi.fn(),
  pending: new Map<string, Deferred>(),
}));

vi.mock("../transport/useFetchWrapper", () => ({
  useFetchWrapper: () => ({ fetch: fetchMock }),
}));

import { useRemoteSearch } from "./useRemoteSearch";

type Props = { text: string; scope?: string; enabled?: boolean; gateFailed?: boolean };

const wrapper = ({ children }: { children: ReactNode }) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
};

const renderSearch = (initialProps: Props) =>
  renderHook(
    (props: Props) =>
      useRemoteSearch(() => "https://backend.example.com", {
        queryKey: (q) => ["search", q, props.scope ?? ""],
        endpoint: "search/",
        params: (q) => ({ q }),
        schema: z.array(z.string()),
        context: "test",
        text: props.text,
        enabled: props.enabled,
        gateFailed: props.gateFailed,
      }),
    { wrapper, initialProps },
  );

/** Resolves the in-flight request for `q` with one result per query, e.g. `ab` → `["ab-1"]`. */
const respond = (q: string) => {
  const request = pending.get(q);
  if (!request) throw new Error(`no pending request for ${q}`);
  pending.delete(q);
  request.resolve([`${q}-1`]);
};
const fail = (q: string) => {
  const request = pending.get(q);
  if (!request) throw new Error(`no pending request for ${q}`);
  pending.delete(q);
  request.reject(new Error("boom"));
};
const requested = (q: string) => waitFor(() => expect(pending.has(q)).toBe(true));

describe("useRemoteSearch lifecycle", () => {
  beforeEach(() => {
    pending.clear();
    fetchMock.mockReset();
    fetchMock.mockImplementation((_endpoint, _fromBackend, _options, params: { q: string }) =>
      new Promise((resolve, reject) => pending.set(params.q, { resolve, reject })),
    );
  });

  it("is pending on first load, with no results and no settled state", async () => {
    const { result } = renderSearch({ text: "ab" });
    await requested("ab");

    expect(result.current).toMatchObject({ results: [], settled: false, pending: true, isError: false });
    act(() => respond("ab"));
    await waitFor(() => expect(result.current.settled).toBe(true));
    expect(result.current).toMatchObject({ results: ["ab-1"], pending: false });
  });

  it("hides results from the previous query during debounce and network loading", async () => {
    const { result, rerender } = renderSearch({ text: "ab" });
    await requested("ab");
    act(() => respond("ab"));
    await waitFor(() => expect(result.current.settled).toBe(true));

    rerender({ text: "abc" });
    expect(result.current).toMatchObject({ results: [], pending: true, settled: false });
    await requested("abc");
    expect(result.current).toMatchObject({ results: [], pending: true, settled: false });

    act(() => respond("abc"));
    await waitFor(() => expect(result.current.results).toEqual(["abc-1"]));
    expect(result.current.pending).toBe(false);
  });

  it("sends only the last of rapid changes and never shows a settled empty in between", async () => {
    const { result, rerender } = renderSearch({ text: "ab" });
    await requested("ab");
    act(() => respond("ab"));
    await waitFor(() => expect(result.current.settled).toBe(true));

    rerender({ text: "abc" });
    rerender({ text: "abcd" });
    await requested("abcd");
    expect(fetchMock.mock.calls.map(([, , , params]) => params.q)).not.toContain("abc");
    expect(result.current).toMatchObject({ results: [], pending: true, settled: false });

    act(() => respond("abcd"));
    await waitFor(() => expect(result.current.results).toEqual(["abcd-1"]));
  });

  it("does not replace the current results with a late response from the previous query", async () => {
    const { result, rerender } = renderSearch({ text: "ab" });
    await requested("ab");

    rerender({ text: "abc" });
    await requested("abc");
    act(() => respond("abc"));
    await waitFor(() => expect(result.current.results).toEqual(["abc-1"]));

    await act(async () => respond("ab"));
    expect(result.current).toMatchObject({ results: ["abc-1"], pending: false, settled: true });
  });

  it("drops previous results when the scope changes, until the new scope resolves", async () => {
    const { result, rerender } = renderSearch({ text: "ab", scope: "x" });
    await requested("ab");
    act(() => respond("ab"));
    await waitFor(() => expect(result.current.settled).toBe(true));

    rerender({ text: "ab", scope: "y" });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(result.current).toMatchObject({ results: [], pending: true, settled: false });

    act(() => respond("ab"));
    await waitFor(() => expect(result.current.settled).toBe(true));
  });

  it("reports a failed update as an error with no stale results", async () => {
    const { result, rerender } = renderSearch({ text: "ab" });
    await requested("ab");
    act(() => respond("ab"));
    await waitFor(() => expect(result.current.settled).toBe(true));

    rerender({ text: "abc" });
    await requested("abc");
    act(() => fail("abc"));
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current).toMatchObject({ results: [], pending: false });
  });

  it("does not fetch while the gate is closed, and stays pending rather than failed", async () => {
    const { result } = renderSearch({ text: "abc", enabled: false });
    await waitFor(() => expect(result.current.pending).toBe(true));

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.isError).toBe(false);
  });

  it("reports a closed gate that cannot open as an error, then recovers when it opens", async () => {
    const { result, rerender } = renderSearch({ text: "abc", enabled: false, gateFailed: true });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.pending).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();

    rerender({ text: "abc", enabled: true, gateFailed: false });
    await requested("abc");
    act(() => respond("abc"));
    await waitFor(() => expect(result.current.settled).toBe(true));
    expect(result.current.isError).toBe(false);
  });
});
