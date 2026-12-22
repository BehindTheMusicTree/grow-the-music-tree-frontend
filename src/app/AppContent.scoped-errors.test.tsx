"use client";

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, act, cleanup, waitFor } from "@testing-library/react";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import AppContent from "./AppContent";
import { PopupProvider } from "@behindthemusictree/grow-core/popup";
import { SessionProvider } from "@behindthemusictree/grow-core/auth";
import { ConnectivityErrorProvider, createQueryClient, useFetchWrapper } from "@behindthemusictree/grow-core/transport";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@behindthemusictree/grow-core/player", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@behindthemusictree/grow-core/player")>();
  return { ...actual, usePlayer: () => ({ playerTrackObject: null }) };
});

vi.mock("@lib/sentry", () => ({ initSentry: vi.fn() }));

vi.mock("@components/features/menu/NavButtons", () => ({ default: () => null }));
vi.mock("@components/features/menu/UserMenu", () => ({ UserMenu: () => null }));
vi.mock("@components/features/player/Player", () => ({ default: () => null }));
vi.mock("@components/features/player/AutoAdvance", () => ({ default: () => null }));

const BACKEND = "https://backend.test";

// A read through the real fetch chain, as a feature query would issue it. Retries run without delay.
function TreeProbe() {
  const { fetch } = useFetchWrapper(() => BACKEND);
  const tree = useQuery({
    queryKey: ["probe", "genres-tree"],
    queryFn: () => fetch<{ name: string }>("genres/tree/", true, false),
    retryDelay: 0,
  });
  return tree.data ? <p>Tree {tree.data.name}</p> : null;
}

function renderAppContent() {
  const queryClient = createQueryClient({ onFallbackError: vi.fn() });
  act(() => {
    render(
      <PopupProvider>
        <QueryClientProvider client={queryClient}>
          <SessionProvider>
            <ConnectivityErrorProvider>
              <AppContent>
                <TreeProbe />
              </AppContent>
            </ConnectivityErrorProvider>
          </SessionProvider>
        </QueryClientProvider>
      </PopupProvider>,
    );
  });
}

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("AppContent with a read that recovers on retry", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("renders the data after a 503 retry and shows no dialog or error popup", async () => {
    fetchMock
      .mockResolvedValueOnce(json({ detail: "Service Unavailable" }, 503))
      .mockResolvedValueOnce(json({ name: "root" }, 200));

    renderAppContent();

    expect(await screen.findByText("Tree root")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText(/BAC2000/)).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Network Error")).not.toBeInTheDocument());
  });
});
