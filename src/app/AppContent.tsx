"use client";

import { Suspense, useEffect, ReactNode } from "react";
import { usePopup, useConnectivityErrorPopup } from "@behindthemusictree/grow-core/popup";
import { usePlayer } from "@behindthemusictree/grow-core/player";
import { cn } from "@lib/utils";
import { PHONE_LANDSCAPE_QUERY, useMediaQuery } from "@hooks/useMediaQuery";
import { AccountHost, DefaultAccountSlot } from "@components/features/menu/AccountHost";

import NavButtons from "@components/features/menu/NavButtons";
import Player from "@components/features/player/Player";
import OfflineBanner from "@components/ui/OfflineBanner";

import { PlayerPanelProvider } from "@contexts/PlayerPanelProvider";
import { NightModeProvider } from "@contexts/NightModeProvider";
import { ViewStateProvider } from "@contexts/ViewStateProvider";

export default function AppContent({ children }: { children: ReactNode }) {
  const { playerTrackObject } = usePlayer();
  const { activePopup } = usePopup();
  // Phone landscape keeps the detail panel as a left-half sheet above `md`: the ui host contract applies there.
  const phoneLandscape = useMediaQuery(PHONE_LANDSCAPE_QUERY);

  useEffect(() => {}, [playerTrackObject]);

  useConnectivityErrorPopup({
    isAccountPage: false,
    routeRequiresAuth: false,
    routeRequiresSpotify: false,
    renderers: {
      renderAuthPopup: () => null,
      renderSpotifyOnlyAuthPopup: () => null,
      renderSpotifyAuthErrorPopup: () => null,
      renderGoogleAuthErrorPopup: () => null,
    },
  });

  return (
    <PlayerPanelProvider>
    <NightModeProvider>
    <ViewStateProvider>
      <AccountHost>
      <div className="h-screen [--mobile-nav-h:4rem] [--mobile-player-overlap:min(var(--mobile-player-h,0px),var(--radius-panel,1rem))] md:[--mobile-nav-h:0rem] phone-landscape:![--mobile-nav-h:4rem] phone-landscape:[--detail-panel-obscured-edge:var(--phone-sheet-edge,left)]">
        {/* Runs under the docked player by its corner radius, so the corners show the content instead of the page background. */}
        <div className="fixed left-0 right-[var(--mobile-player-w,0px)] bottom-[calc(env(safe-area-inset-bottom)+var(--mobile-nav-h)+var(--mobile-player-h,0px)-var(--mobile-player-overlap))] top-0 flex">
          <div
            data-sheet-viewport={phoneLandscape ? "" : undefined}
            className={cn(
              "group relative flex min-h-0 w-full flex-grow",
              "max-md:[&_[data-detail-panel]]:!pb-0",
              // Whatever the extended area anchors or scrolls to its bottom must still clear the player.
              "[&_[data-detail-panel][data-sheet-position=title]>aside]:pb-[var(--mobile-player-overlap,0px)]",
              "[&_.gtv-wheel-floating-controls]:!bottom-[calc(0.75rem+var(--mobile-player-overlap,0px))]",
              "[&_[data-page^=admin]]:!pb-[calc(var(--layout-gutter)+var(--mobile-player-overlap,0px))]",
              "phone-landscape:[--layout-sheet-peek:50%] phone-landscape:[&_[data-detail-panel]]:!left-0 phone-landscape:[&_[data-detail-panel][data-expanded=false]]:!right-auto phone-landscape:[&_[data-detail-panel][data-expanded=false]]:!w-[50vw] phone-landscape:[&_[data-detail-panel]]:!pb-0",
              // The search keeps to a content area the side player halves; from `md` it also clears the account button.
              "phone-landscape:[&_[data-panel-search]]:max-w-[calc(100%-2rem)] phone-landscape:md:[&_[data-panel-search]]:max-w-[calc(100%-4.75rem)]",

              activePopup && "pointer-events-none blur-sm",
            )}
          >
            <NavButtons />
            <DefaultAccountSlot className="absolute top-[max(0.25rem,env(safe-area-inset-top))] right-1 z-50" />
            <div className="flex min-h-0 w-full flex-grow">
              <div className="flex min-h-0 w-full flex-grow flex-col">{children}</div>
            </div>
            {activePopup && (
              <div className="absolute top-0 right-0 bottom-0 left-0 z-40 pointer-events-none bg-black/10" aria-hidden />
            )}
          </div>
        </div>

        <OfflineBanner />
        {/* Player reads the URL; this boundary keeps the rest of the app prerendered. */}
        <Suspense fallback={null}>
          <Player className={activePopup ? "blur-sm pointer-events-none" : undefined} />
        </Suspense>
        {activePopup}
      </div>
      </AccountHost>
    </ViewStateProvider>
    </NightModeProvider>
    </PlayerPanelProvider>
  );
}
