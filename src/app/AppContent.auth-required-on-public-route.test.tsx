"use client";

import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { useEffect } from "react";
import AppContent from "./AppContent";
import { PopupProvider } from "@behindthemusictree/grow-core/popup";
import { ConnectivityErrorProvider, useConnectivityError, AuthRequired, ErrorCode } from "@behindthemusictree/grow-core/transport";

const pathnameRef = { current: "/" };
const authRequiredError = new AuthRequired(ErrorCode.BACKEND_UNAUTHORIZED);

vi.mock("next/navigation", () => ({
  usePathname: () => pathnameRef.current,
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@behindthemusictree/grow-core/player", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@behindthemusictree/grow-core/player")>();
  return { ...actual, usePlayer: () => ({ playerTrackObject: null }) };
});

vi.mock("@behindthemusictree/grow-core/genre-tree", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@behindthemusictree/grow-core/genre-tree")>();
  return {
    ...actual,
    useTrackListSidebarVisibility: () => ({ isTrackListSidebarVisible: false }),
    TrackListSidebar: () => null,
  };
});

vi.mock("@lib/sentry", () => ({ initSentry: vi.fn() }));

vi.mock("@components/features/menu/NavButtons", () => ({ default: () => null }));
vi.mock("@components/features/menu/UserMenu", () => ({ UserMenu: () => null }));
vi.mock("@components/features/player/Player", () => ({ default: () => null }));
vi.mock("@components/features/player/AutoAdvance", () => ({ default: () => null }));

function SetConnectivityError() {
  const { setConnectivityError } = useConnectivityError();
  useEffect(() => {
    setConnectivityError(authRequiredError);
  }, [setConnectivityError]);
  return null;
}

describe("AppContent on a route that doesn't require auth", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("opens no popup for an AuthRequired error", () => {
    pathnameRef.current = "/";

    act(() => {
      render(
        <PopupProvider>
          <ConnectivityErrorProvider>
            <SetConnectivityError />
            <AppContent>
              <div>main</div>
            </AppContent>
          </ConnectivityErrorProvider>
        </PopupProvider>,
      );
    });

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
