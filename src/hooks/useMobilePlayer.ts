"use client";

import { useMemo, useSyncExternalStore } from "react";
import { usePlayer, PlayStates } from "@behindthemusictree/app-kit/player";
import { useTrackList } from "@behindthemusictree/app-kit/genre-tree";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { MOBILE_LAYOUT_QUERY } from "@lib/constants/media";
import { PLAYER_EXPANDED_PARAM } from "@lib/constants/routes";

export type MobilePresentation = "hidden" | "mini" | "compact" | "expanded";

function useMediaQuery(query: string): boolean {
  const subscribe = useMemo(() => {
    const mediaQueryList = typeof window !== "undefined" ? window.matchMedia(query) : null;
    return (callback: () => void): (() => void) => {
      if (!mediaQueryList) return () => {};
      mediaQueryList.addEventListener("change", callback);
      return () => mediaQueryList.removeEventListener("change", callback);
    };
  }, [query]);

  const getSnapshot = useMemo(
    () => (): boolean => (typeof window === "undefined" ? false : window.matchMedia(query).matches),
    [query],
  );

  const getServerSnapshot = () => false;

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function useMobilePlayer(): {
  isMobile: boolean;
  presentation: MobilePresentation;
  expand: () => void;
  collapse: () => void;
} {
  const isMobile = useMediaQuery(MOBILE_LAYOUT_QUERY);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const { playState, playerTrackObject } = usePlayer();
  const { hasNextTrack } = useTrackList();

  const expandedParam = searchParams.get(PLAYER_EXPANDED_PARAM) === "true";
  const active = playState === PlayStates.PLAYING || playState === PlayStates.LOADING;
  const idle = playState === PlayStates.PAUSED || (playState === PlayStates.STOPPED && !hasNextTrack);

  const presentation = useMemo<MobilePresentation>(() => {
    if (!playerTrackObject && !active) return "hidden";
    if (expandedParam) return "expanded";
    if (idle && !active) return "mini";
    return "compact";
  }, [playerTrackObject, active, expandedParam, idle]);

  const expand = () => {
    const params = new URLSearchParams(searchParams.toString());
    params.set(PLAYER_EXPANDED_PARAM, "true");
    router.push(`${pathname}?${params.toString()}`);
  };

  const collapse = () => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete(PLAYER_EXPANDED_PARAM);
    router.replace(`${pathname}?${params.toString()}`);
  };

  return {
    isMobile,
    presentation,
    expand,
    collapse,
  };
}