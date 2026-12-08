"use client";

import { useEffect } from "react";
import { usePlayer } from "@behindthemusictree/app-kit/player";
import { PlayerPanel, type MobilePresentation } from "@behindthemusictree/app-kit-ui/genre-tree";
import { usePlayerPanel } from "@contexts/PlayerPanelProvider";
import { cn } from "@lib/utils";
import { trackEvent } from "@lib/analytics";
import { renderArtistLink } from "@components/features/artist/renderArtistLink";
import { useMobilePlayer } from "@hooks/useMobilePlayer";

interface PlayerProps {
  className?: string;
}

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
  
  // Desktop: use panel presentation, isVisible from context
  // Mobile: use derived presentation, isVisible = presentation !== "hidden"
  const panelPresentation: MobilePresentation = isMobile && presentation !== "hidden" ? presentation : "panel";
  const panelIsVisible = isMobile ? presentation !== "hidden" : isVisible;

  // Positioning classes
  const positionClasses = cn(
    isMini &&
      "inset-x-0 top-auto bottom-[calc(env(safe-area-inset-bottom)+var(--mobile-nav-h))] h-14 max-h-none",
    isCompact &&
      "inset-x-0 top-auto bottom-[calc(env(safe-area-inset-bottom)+var(--mobile-nav-h))] h-auto max-h-none",
    isExpandedMobile &&
      "inset-x-0 top-0 bottom-[calc(env(safe-area-inset-bottom)+var(--mobile-nav-h))] pt-[env(safe-area-inset-top)] w-full h-auto max-h-none rounded-none",
    !isMobile &&
      "phone-landscape:max-h-[calc(100dvh-var(--layout-band-top)-var(--mobile-nav-h)-env(safe-area-inset-bottom)-var(--layout-gutter))] phone-landscape:[&>div:last-child]:overflow-y-auto max-md:max-h-[calc(100dvh-var(--layout-band-top)-var(--mobile-nav-h)-env(safe-area-inset-bottom)-var(--layout-gutter))] max-md:[&>div:last-child]:overflow-y-auto",
    className,
  );

  // z-index: expanded should be above tree, search, detail panel, UserMenu (z-50)
  const zIndexClasses = cn(
    isExpandedMobile && "z-50",
    (isMini || isCompact) && "z-40",
    !isMobile && "z-40",
  );

  return (
    <PlayerPanel
      className={cn(positionClasses, zIndexClasses)}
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