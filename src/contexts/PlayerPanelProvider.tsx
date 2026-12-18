"use client";

import { createContext, useContext, useMemo, useState, ReactNode } from "react";
import { usePlayer } from "@behindthemusictree/grow-core/player";

interface PlayerPanelContextValue {
  /** Whether the player panel is on screen (desktop: track loaded; mobile: derived from presentation). */
  isVisible: boolean;
  /** Whether the song list spans the center and right columns (desktop only). */
  isExpanded: boolean;
  setExpanded: (expanded: boolean) => void;
}

const PlayerPanelContext = createContext<PlayerPanelContextValue | null>(null);

export function PlayerPanelProvider({ children }: { children: ReactNode }) {
  const { playerTrackObject } = usePlayer();
  const [isExpanded, setExpanded] = useState(false);

  const value = useMemo(
    () => ({
      isVisible: !!playerTrackObject,
      isExpanded,
      setExpanded,
    }),
    [playerTrackObject, isExpanded],
  );

  return <PlayerPanelContext.Provider value={value}>{children}</PlayerPanelContext.Provider>;
}

export function usePlayerPanel() {
  const context = useContext(PlayerPanelContext);
  if (!context) {
    throw new Error("usePlayerPanel must be used within a PlayerPanelProvider");
  }
  return context;
}
