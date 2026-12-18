"use client";

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { usePlayer, PlayStates } from "@behindthemusictree/grow-core/player";
import { useTrackList } from "@behindthemusictree/grow-core/genre-tree";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { MOBILE_LAYOUT_QUERY } from "@lib/constants/media";
import { PLAYER_EXPANDED_PARAM } from "@lib/constants/routes";

export type MobilePresentation = "hidden" | "mini" | "compact" | "expanded";

function subscribeToMobileLayout(callback: () => void): () => void {
  const mediaQueryList = window.matchMedia(MOBILE_LAYOUT_QUERY);
  mediaQueryList.addEventListener("change", callback);
  return () => mediaQueryList.removeEventListener("change", callback);
}

export function useIsMobileLayout(): boolean {
  return useSyncExternalStore(
    subscribeToMobileLayout,
    () => window.matchMedia(MOBILE_LAYOUT_QUERY).matches,
    () => false,
  );
}

export function deriveMobilePresentation({
  hasTrack,
  playState,
  hasNextTrack,
  expandedParam,
}: {
  hasTrack: boolean;
  playState: PlayStates;
  hasNextTrack: boolean;
  expandedParam: boolean;
}): MobilePresentation {
  const active = playState === PlayStates.PLAYING || playState === PlayStates.LOADING;
  if (!hasTrack && !active) return "hidden";
  if (expandedParam) return "expanded";
  const idle = playState === PlayStates.PAUSED || (playState === PlayStates.STOPPED && !hasNextTrack);
  return idle ? "mini" : "compact";
}

/** Builds `pathname[?query][#hash]` with the expanded-player param set or removed. */
export function playerExpandedHref(pathname: string, search: string, hash: string, expanded: boolean): string {
  const params = new URLSearchParams(search);
  if (expanded) params.set(PLAYER_EXPANDED_PARAM, "true");
  else params.delete(PLAYER_EXPANDED_PARAM);
  const query = params.toString();
  return `${pathname}${query ? `?${query}` : ""}${hash}`;
}

/**
 * Mobile player presentation. Reads the URL (`useSearchParams`), so the calling component must sit
 * inside a local `<Suspense>`; keep it out of layout-level components.
 */
export function useMobilePlayer(): {
  isMobile: boolean;
  presentation: MobilePresentation;
  expand: () => void;
  collapse: () => void;
} {
  const isMobile = useIsMobileLayout();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { playState, playerTrackObject } = usePlayer();
  const { hasNextTrack } = useTrackList();

  const search = searchParams.toString();
  const expandedParam = searchParams.get(PLAYER_EXPANDED_PARAM) === "true";

  const presentation = useMemo(
    () => deriveMobilePresentation({ hasTrack: !!playerTrackObject, playState, hasNextTrack, expandedParam }),
    [playerTrackObject, playState, hasNextTrack, expandedParam],
  );

  // Back from the expanded player collapses it, so expanding pushes a history entry.
  const expand = useCallback(() => {
    router.push(playerExpandedHref(pathname, search, window.location.hash, true));
  }, [router, pathname, search]);

  const collapse = useCallback(() => {
    router.replace(playerExpandedHref(pathname, search, window.location.hash, false));
  }, [router, pathname, search]);

  // Closing the player from the expanded view must not reopen it expanded on the next play.
  useEffect(() => {
    if (presentation === "hidden" && expandedParam) collapse();
  }, [presentation, expandedParam, collapse]);

  return { isMobile, presentation, expand, collapse };
}
