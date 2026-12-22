import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { z } from "zod";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SessionProvider } from "@behindthemusictree/grow-core/auth";
import { TrackListProvider, TrackListSidebarVisibilityProvider, type TrackBase } from "@behindthemusictree/grow-core/genre-tree";
import { PlayerProvider } from "@behindthemusictree/grow-core/player";
import { PopupProvider } from "@behindthemusictree/grow-core/popup";
import { ConnectivityErrorProvider, createQueryClient, setBackendFailureReporter } from "@behindthemusictree/grow-core/transport";
import { useGenreSelectionPlayback } from "./useGenreSelectionPlayback";

const BACKEND = "https://backend.test";

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = createQueryClient({ onFallbackError: vi.fn() });
  return (
    <PopupProvider>
      <QueryClientProvider client={queryClient}>
        <SessionProvider>
          <ConnectivityErrorProvider>
            <PlayerProvider loadTrack={vi.fn()}>
              <TrackListSidebarVisibilityProvider>
                <TrackListProvider getBackendBaseUrl={() => BACKEND} schema={z.custom<TrackBase>()}>
                  {children}
                </TrackListProvider>
              </TrackListSidebarVisibilityProvider>
            </PlayerProvider>
          </ConnectivityErrorProvider>
        </SessionProvider>
      </QueryClientProvider>
    </PopupProvider>
  );
}

describe("useGenreSelectionPlayback failure reporting", () => {
  afterEach(() => {
    setBackendFailureReporter(undefined);
    vi.unstubAllGlobals();
  });

  it("reports a failed genre Play once", async () => {
    const report = vi.fn();
    setBackendFailureReporter(report);
    const response = new Response("{}", { status: 503, headers: { "content-type": "application/json" } });
    // The route is only recorded for a response whose URL is under the backend base URL.
    Object.defineProperty(response, "url", { value: `${BACKEND}/library/songs/selection/` });
    const fetchMock = vi.fn().mockResolvedValue(response);
    vi.stubGlobal("fetch", fetchMock);
    // Node's own localStorage global shadows jsdom's and is undefined without a storage file.
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
    const { result } = renderHook(() => useGenreSelectionPlayback({ scope: "reference" }), { wrapper });

    await act(async () => result.current.play({ uuid: "11111111-1111-4111-8111-111111111111", name: "Ska" }));

    await waitFor(() => expect(report).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(report.mock.calls.map(([failure]) => failure)).toEqual([
      { kind: "server", code: "BAC2000", route: "library/songs/selection/", status: 503 },
    ]);
  });
});
