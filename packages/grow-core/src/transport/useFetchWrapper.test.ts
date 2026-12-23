import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { markBackendReachable, markBackendUnreachable, useBackendReachable } from "./backend-reachability";

const { rawFetchMock } = vi.hoisted(() => ({ rawFetchMock: vi.fn() }));

const playbackState = vi.hoisted(() => ({
  key: null as string | null,
  country: null as string | null,
  snapshot: () => ({ key: playbackState.key, country: playbackState.country }),
  refresh: vi.fn(async (_force?: boolean) => null as string | null),
  isCurrent: vi.fn(() => true),
}));
vi.mock("./PlaybackContext", () => ({ usePlaybackContext: () => playbackState }));
vi.mock("./fetch-wrapper", () => ({
  fetchWrapper: (...args: unknown[]) => rawFetchMock(...args),
}));

import { useFetchWrapper } from "./useFetchWrapper";

describe("useFetchWrapper", () => {
  afterEach(() => markBackendReachable());
  beforeEach(() => {
    vi.clearAllMocks();
    playbackState.key = null;
    playbackState.country = null;
    playbackState.isCurrent.mockReturnValue(true);
  });

  it("never touches the playback context, whatever the endpoint", async () => {
    playbackState.key = "FR:1";
    playbackState.isCurrent.mockReturnValue(false);
    rawFetchMock.mockResolvedValueOnce({ results: [] });
    const { result } = renderHook(() => useFetchWrapper(() => "https://api.example.com"));
    await expect(result.current.fetch("genre-playlists/tree/", true)).resolves.toEqual({ results: [] });
    expect(playbackState.refresh).not.toHaveBeenCalled();
  });

  describe("playback drift guard", () => {
    const run = async (options: RequestInit, headers: Record<string, string>) => {
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      rawFetchMock.mockImplementationOnce(async (...args: unknown[]) => {
        await (args[5] as ((response: Response) => Promise<void>) | undefined)?.(new Response(null, { headers }));
        return {};
      });
      const { result } = renderHook(() => useFetchWrapper(() => "https://api.example.com"));
      await result.current.fetch("library/songs/", true, options);
      return spy;
    };

    it("logs an error for a GET stamped with X-Playback-Country", async () => {
      const spy = await run({}, { "X-Playback-Country": "FR" });
      expect(spy).toHaveBeenCalledWith(expect.stringContaining("library/songs/"));
      spy.mockRestore();
    });

    it("stays silent for a stamped PATCH", async () => {
      const spy = await run({ method: "PATCH" }, { "X-Playback-Country": "FR" });
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    });

    it("stays silent for an unstamped GET", async () => {
      const spy = await run({}, {});
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    });
  });

  it("builds the backend url from a relative endpoint and calls rawFetch", () => {
    const { result } = renderHook(() => useFetchWrapper(() => "https://api.example.com/"));

    result.current.fetch("me/profile/", true, { method: "GET" }, { page: 1 });

    const [url, options, queryParams] = rawFetchMock.mock.calls[0];
    expect(url).toBe("https://api.example.com/me/profile/");
    expect(options).toEqual({ method: "GET" });
    expect(queryParams).toEqual({ page: 1 });
  });

  it("uses the bare base url when the endpoint path is empty", () => {
    const { result } = renderHook(() => useFetchWrapper(() => "https://api.example.com"));

    result.current.fetch("", true);

    expect(rawFetchMock.mock.calls[0][0]).toBe("https://api.example.com");
  });

  it("uses the given url as-is when fromBackend is false", () => {
    const { result } = renderHook(() => useFetchWrapper(() => "https://api.example.com"));

    result.current.fetch("https://external.example.com/thing", false);

    expect(rawFetchMock.mock.calls[0][0]).toBe("https://external.example.com/thing");
  });

  it("throws when fromBackend is true and the endpoint starts with a slash", () => {
    const { result } = renderHook(() => useFetchWrapper(() => "https://api.example.com"));

    expect(() => result.current.fetch("/me/profile/", true)).toThrow(
      'Endpoint path must be relative (no leading slash). Got: "/me/profile/".',
    );
  });

  it("marks the backend reachable when a backend response arrives", () => {
    markBackendUnreachable();
    const { result } = renderHook(() => ({
      ...useFetchWrapper(() => "https://api.example.com"),
      reachable: useBackendReachable(),
    }));

    result.current.fetch("me/profile/", true);
    const onResponse = rawFetchMock.mock.calls[0][5] as (response: Response) => void;
    act(() => onResponse(new Response(null, { status: 200 })));

    expect(result.current.reachable).toBe(true);
  });

  it("leaves the offline state alone for a third-party response", () => {
    markBackendUnreachable();
    const { result } = renderHook(() => ({
      ...useFetchWrapper(() => "https://api.example.com"),
      reachable: useBackendReachable(),
    }));

    result.current.fetch("https://cdn.example.org/file.json", false);
    const onResponse = rawFetchMock.mock.calls[0][5] as (response: Response) => void;
    act(() => onResponse(new Response(null, { status: 200 })));

    expect(result.current.reachable).toBe(false);
  });
});
