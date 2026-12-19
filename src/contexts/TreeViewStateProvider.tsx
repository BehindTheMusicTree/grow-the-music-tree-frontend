"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

/** Raw `view` and `zoom` values of the last Tree URL that was valid, as they appeared in the URL. */
export interface TreeFraming {
  view: string | null;
  zoom: string | null;
}

interface TreeViewStateContextValue {
  worldSubtreeExpanded: boolean;
  setWorldSubtreeExpanded: (expanded: boolean) => void;
  framing: TreeFraming;
  rememberFraming: (framing: TreeFraming) => void;
}

const TreeViewStateContext = createContext<TreeViewStateContextValue | null>(null);

/**
 * Tree view state kept across pages of the app, so the Map round trip can restore it.
 * Tree view-state params never leave the Tree URL: Map URLs stay free of them and this memory is their only copy.
 * Not persisted: a fresh load starts folded with the default framing.
 */
export function TreeViewStateProvider({ children }: { children: ReactNode }) {
  const [worldSubtreeExpanded, setExpandedState] = useState(false);
  const [framing, setFraming] = useState<TreeFraming>({ view: null, zoom: null });

  const setWorldSubtreeExpanded = useCallback((expanded: boolean) => {
    setExpandedState((current) => (current === expanded ? current : expanded));
  }, []);

  // Both fields are replaced together: a view kept from before a zoom change would restore a stale camera.
  const rememberFraming = useCallback((next: TreeFraming) => {
    setFraming((current) => (current.view === next.view && current.zoom === next.zoom ? current : next));
  }, []);

  const value = useMemo(
    () => ({ worldSubtreeExpanded, setWorldSubtreeExpanded, framing, rememberFraming }),
    [worldSubtreeExpanded, setWorldSubtreeExpanded, framing, rememberFraming],
  );

  return <TreeViewStateContext.Provider value={value}>{children}</TreeViewStateContext.Provider>;
}

export function useTreeViewState() {
  const context = useContext(TreeViewStateContext);
  if (!context) {
    throw new Error("useTreeViewState must be used within a TreeViewStateProvider");
  }
  return context;
}
