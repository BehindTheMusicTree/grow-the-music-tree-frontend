"use client";

import { useEffect } from "react";
import { usePlayer } from "@behindthemusictree/app-kit/player";
import { PlayerPanel, type MobilePresentation } from "@behindthemusictree/app-kit-ui/genre-tree";
import { usePlayerPanel } from "@contexts/PlayerPanelProvider";
import { cn } from "@lib/utils";
import { trackEvent } from "@lib/analytics";
import { renderArtistLink } from "@components/features/artist/renderArtistLink";
import { useMobilePlayer } from "@hooks/useMobilePlayer";

// DOM id of the PlayerPanel root (also its aria-controls target).
const PLAYER_PANEL_ID = "player-panel";
const MOBILE_PLAYER_HEIGHT_VAR = "--mobile-player-h";

interface PlayerProps {
  className?: string;
}

/** Uses `useSearchParams` (through `useMobilePlayer`): render it inside a local `<Suspense>`. */
export default function Player({ className }: PlayerProps) {
  const { playerTrackObject } = usePlayer();
  const { isVisible, isExpanded, setExpanded } = usePlayerPanel();
  const { isMobile, presentation, expand, collapse } = useMobilePlayer();
  const trackId = playerTrackObject?.track?.id;

  useEffect(() => {
    if (trackId) trackEvent("track_play");
  }, [trackId]);

  const isMini = isMobile && presentation === "mini";
  const isCompact = isMobile && presentation === "compact";
  const isExpandedMobile = isMobile && presentation === "expanded";
  const reservesSpace = isMini || isCompact;

  // The mini and compact bars sit above the mobile nav: publish their measured height so the
  // content area ends above them. The expanded player covers the page, so it reserves nothing.
  useEffect(() => {
    const root = document.documentElement;
    const panel = document.getElementById(PLAYER_PANEL_ID);
    if (!reservesSpace || !panel) {
      root.style.removeProperty(MOBILE_PLAYER_HEIGHT_VAR);
      return;
    }
    const publish = () => root.style.setProperty(MOBILE_PLAYER_HEIGHT_VAR, `${panel.offsetHeight}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(panel);
    return () => {
      observer.disconnect();
      root.style.removeProperty(MOBILE_PLAYER_HEIGHT_VAR);
    };
  }, [reservesSpace]);

  const panelPresentation: MobilePresentation = isMobile && presentation !== "hidden" ? presentation : "panel";
  const panelIsVisible = isMobile ? presentation !== "hidden" : isVisible;

  return (
    <PlayerPanel
      className={cn(
        isMini &&
          "inset-x-0 top-auto bottom-[calc(env(safe-area-inset-bottom)+var(--mobile-nav-h))] z-40 h-14 max-h-none",
        isCompact &&
          "inset-x-0 top-auto bottom-[calc(env(safe-area-inset-bottom)+var(--mobile-nav-h))] z-40 h-auto max-h-none",
        // Above the tree, search, detail panel and user menu (z-50 siblings rendered earlier).
        isExpandedMobile &&
          "inset-x-0 top-0 bottom-[calc(env(safe-area-inset-bottom)+var(--mobile-nav-h))] z-50 h-auto max-h-none w-full rounded-none pt-[env(safe-area-inset-top)]",
        !isMobile &&
          "z-40 phone-landscape:max-h-[calc(100dvh-var(--layout-band-top)-var(--mobile-nav-h)-env(safe-area-inset-bottom)-var(--layout-gutter))] phone-landscape:[&>div:last-child]:overflow-y-auto max-md:max-h-[calc(100dvh-var(--layout-band-top)-var(--mobile-nav-h)-env(safe-area-inset-bottom)-var(--layout-gutter))] max-md:[&>div:last-child]:overflow-y-auto",
        className,
      )}
      isVisible={panelIsVisible}
      expanded={isExpanded}
      onExpandedChange={setExpanded}
      presentation={panelPresentation}
      onExpand={expand}
      onCollapse={collapse}
      renderArtistLink={renderArtistLink}
    />
  );
}
