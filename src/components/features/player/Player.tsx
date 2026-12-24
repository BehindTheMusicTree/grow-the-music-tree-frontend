"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { usePlayer } from "@behindthemusictree/grow-core/player";
import { PlayerPanel, type MobilePresentation } from "@behindthemusictree/grow-ui/genre-tree";
import { usePlayerPanel } from "@contexts/PlayerPanelProvider";
import { cn } from "@lib/utils";
import { trackEvent } from "@lib/analytics";
import { renderArtistLink } from "@components/features/artist/renderArtistLink";
import { useMobilePlayer } from "@hooks/useMobilePlayer";

// DOM id of the PlayerPanel root (also its aria-controls target).
const PLAYER_PANEL_ID = "player-panel";
const MOBILE_PLAYER_HEIGHT_VAR = "--mobile-player-h";
const MOBILE_PLAYER_WIDTH_VAR = "--mobile-player-w";
// The player takes the sheet's right side, so the sheet now covers the bottom of the content area.
const PHONE_SHEET_EDGE_VAR = "--phone-sheet-edge";

interface PlayerProps {
  className?: string;
}

/** Uses `useSearchParams` (through `useMobilePlayer`): render it inside a local `<Suspense>`. */
export default function Player({ className }: PlayerProps) {
  const { playerTrackObject } = usePlayer();
  const { isVisible, isExpanded, setExpanded } = usePlayerPanel();
  const { isMobile, phoneLandscape, presentation, expand, collapse } = useMobilePlayer();
  const trackId = playerTrackObject?.track?.id;
  const onRegionMap = usePathname() === "/map";

  useEffect(() => {
    if (trackId) trackEvent("track_play");
  }, [trackId]);

  const isMini = isMobile && presentation === "mini";
  const isCompact = isMobile && presentation === "compact";
  const isSide = isMobile && presentation === "side";
  const isExpandedMobile = isMobile && presentation === "expanded";
  // Phone landscape has half-width tabs: the banner fills the free half of the footer.
  const isInFooter = isMobile && (presentation === "idle" || (isMini && phoneLandscape));
  const reservedEdge = isSide ? "right" : isCompact || (isMini && !phoneLandscape) ? "bottom" : null;

  // A player above the mobile nav or beside the content publishes its measured size so the content area ends there.
  // The footer banner and the expanded player reserve nothing.
  useEffect(() => {
    const root = document.documentElement;
    const panel = document.getElementById(PLAYER_PANEL_ID);
    if (!reservedEdge || !panel) return;
    const publish = () => {
      if (reservedEdge === "bottom") {
        root.style.setProperty(MOBILE_PLAYER_HEIGHT_VAR, `${panel.offsetHeight}px`);
      } else {
        root.style.setProperty(MOBILE_PLAYER_WIDTH_VAR, `${panel.offsetWidth}px`);
        root.style.setProperty(PHONE_SHEET_EDGE_VAR, "bottom");
      }
    };
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(panel);
    return () => {
      observer.disconnect();
      root.style.removeProperty(MOBILE_PLAYER_HEIGHT_VAR);
      root.style.removeProperty(MOBILE_PLAYER_WIDTH_VAR);
      root.style.removeProperty(PHONE_SHEET_EDGE_VAR);
    };
  }, [reservedEdge]);

  const panelPresentation: MobilePresentation = isMobile && presentation !== "hidden" ? presentation : "panel";
  const panelIsVisible = isMobile ? presentation !== "hidden" : isVisible;

  return (
    <PlayerPanel
      className={cn(
        isMini &&
          !phoneLandscape &&
          "inset-x-0 top-auto bottom-[calc(env(safe-area-inset-bottom)+var(--mobile-nav-h))] z-40 h-14 max-h-none",
        isCompact &&
          "inset-x-0 top-auto bottom-[calc(env(safe-area-inset-bottom)+var(--mobile-nav-h))] z-40 h-auto max-h-none",
        isSide && "inset-y-0 left-1/2 right-0 z-40 h-auto max-h-none w-auto bg-zinc-950 pr-[env(safe-area-inset-right)]",
        isInFooter &&
          "bottom-0 left-1/2 right-0 top-auto z-40 h-[calc(var(--mobile-nav-h)+env(safe-area-inset-bottom))] max-h-none bg-zinc-950 pb-[env(safe-area-inset-bottom)] pr-[env(safe-area-inset-right)] [&>div]:h-full [&>div]:rounded-none",
        // Above the tree, search, detail panel and user menu (z-50 siblings rendered earlier).
        isExpandedMobile &&
          "inset-x-0 top-0 bottom-[calc(env(safe-area-inset-bottom)+var(--mobile-nav-h))] z-50 h-auto max-h-none w-full rounded-none pt-[env(safe-area-inset-top)]",
        !isMobile &&
          "z-40 phone-landscape:max-h-[calc(100dvh-var(--layout-band-top)-var(--mobile-nav-h)-env(safe-area-inset-bottom)-var(--layout-gutter))] phone-landscape:[&>div:last-child]:overflow-y-auto max-md:max-h-[calc(100dvh-var(--layout-band-top)-var(--mobile-nav-h)-env(safe-area-inset-bottom)-var(--layout-gutter))] max-md:[&>div:last-child]:overflow-y-auto",
        // Leaves two rows above the zoom controls and nav pill for the map's geography credits, which wrap when narrow.
        !isMobile && onRegionMap && "max-h-[calc(100vh-var(--layout-band-top)-8rem)] [&>div:last-child]:overflow-y-auto",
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
