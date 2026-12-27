"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

/** Raw `view`, `zoom`, `layout` and `path` values of the last Tree URL that was valid, as they appeared in the URL. */
export interface TreeFraming {
  view: string | null;
  zoom: string | null;
  layout: string | null;
  path: string | null;
}

/**
 * The Map camera (serialized `at`) and the panel entities it was settled with. The camera is only restored when the
 * Tree link carries the same entities back, so a camera framed for one selection never frames another.
 */
export interface MapSnapshot {
  at: string;
  genre: string | null;
  artist: string | null;
  song: string | null;
}

interface ViewStateContextValue {
  worldSubtreeExpanded: boolean;
  setWorldSubtreeExpanded: (expanded: boolean) => void;
  framing: TreeFraming;
  rememberFraming: (framing: TreeFraming) => void;
  mapSnapshot: MapSnapshot | null;
  rememberMapSnapshot: (snapshot: MapSnapshot | null) => void;
}

const ViewStateContext = createContext<ViewStateContextValue | null>(null);

const sameSnapshot = (a: MapSnapshot | null, b: MapSnapshot | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.at === b.at &&
    a.genre === b.genre &&
    a.artist === b.artist &&
    a.song === b.song);

/**
 * View state kept across pages of the app, so the Tree and Map round trips can restore it.
 * View-state params never leave their page: their URLs stay free of them and this memory is their only copy.
 * Not persisted: a fresh load starts folded with the default framing and no remembered camera.
 */
export function ViewStateProvider({ children }: { children: ReactNode }) {
  const [worldSubtreeExpanded, setExpandedState] = useState(false);
  const [framing, setFraming] = useState<TreeFraming>({ view: null, zoom: null, layout: null, path: null });
  const [mapSnapshot, setMapSnapshot] = useState<MapSnapshot | null>(null);

  const setWorldSubtreeExpanded = useCallback((expanded: boolean) => {
    setExpandedState((current) => (current === expanded ? current : expanded));
  }, []);

  // Both fields are replaced together: a view kept from before a zoom change would restore a stale camera.
  const rememberFraming = useCallback((next: TreeFraming) => {
    setFraming((current) =>
      current.view === next.view &&
      current.zoom === next.zoom &&
      current.layout === next.layout &&
      current.path === next.path
        ? current
        : next,
    );
  }, []);

  const rememberMapSnapshot = useCallback((next: MapSnapshot | null) => {
    setMapSnapshot((current) => (sameSnapshot(current, next) ? current : next));
  }, []);

  const value = useMemo(
    () => ({
      worldSubtreeExpanded,
      setWorldSubtreeExpanded,
      framing,
      rememberFraming,
      mapSnapshot,
      rememberMapSnapshot,
    }),
    [worldSubtreeExpanded, setWorldSubtreeExpanded, framing, rememberFraming, mapSnapshot, rememberMapSnapshot],
  );

  return <ViewStateContext.Provider value={value}>{children}</ViewStateContext.Provider>;
}

export function useViewState() {
  const context = useContext(ViewStateContext);
  if (!context) {
    throw new Error("useViewState must be used within a ViewStateProvider");
  }
  return context;
}
