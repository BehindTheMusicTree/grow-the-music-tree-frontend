import { useEffect, useRef, useState } from "react";

import type { SelectedNodeChangeDetails } from "./types";

export interface UseCollapsibleFoldOptions {
  /** Whether the renderer resolved a root that can fold. */
  foldable: boolean;
  /** A selection or zoom needs what the fold hides. */
  targetActive: boolean;
  collapsed: boolean | undefined;
  defaultCollapsed: boolean;
  onCollapsedChange: ((collapsed: boolean) => void) | undefined;
}

/** Folded state of a collapsible root, controlled or not; a selection or zoom inside it unfolds it.
 * The rising edge is handled during render, so the first frame already shows the subtree; the flag
 * clears when the consumer folds the root again. */
export function useCollapsibleFold({
  foldable,
  targetActive,
  collapsed,
  defaultCollapsed,
  onCollapsedChange,
}: UseCollapsibleFoldOptions): boolean {
  const [uncontrolledCollapsed, setUncontrolledCollapsed] = useState(defaultCollapsed);
  const requestedCollapsed = collapsed ?? uncontrolledCollapsed;
  const [prevTargetActive, setPrevTargetActive] = useState(false);
  const [autoExpanded, setAutoExpanded] = useState(false);
  const [prevRequestedCollapsed, setPrevRequestedCollapsed] = useState(requestedCollapsed);
  if (targetActive !== prevTargetActive) {
    setPrevTargetActive(targetActive);
    if (targetActive) {
      // Only a fold being undone counts as a change to report; an already expanded root stays as is.
      if (requestedCollapsed) setAutoExpanded(true);
      setUncontrolledCollapsed(false);
    }
  }
  if (requestedCollapsed !== prevRequestedCollapsed) {
    setPrevRequestedCollapsed(requestedCollapsed);
    if (requestedCollapsed) setAutoExpanded(false);
  }

  const onCollapsedChangeRef = useRef(onCollapsedChange);
  useEffect(() => {
    onCollapsedChangeRef.current = onCollapsedChange;
  });
  useEffect(() => {
    if (autoExpanded) onCollapsedChangeRef.current?.(false);
  }, [autoExpanded]);

  return foldable && requestedCollapsed && !autoExpanded;
}

export interface UseClearOnFoldOptions {
  collapsed: boolean;
  rootId: string | undefined;
  /** Whether folding the root removes `id` from the drawing. */
  isHidden: (id: string) => boolean;
  shownNodeId: string | null;
  focusNodeId: string | null;
  closeNodeInfo: (details: SelectedNodeChangeDetails) => void;
  onFocusChange: ((id: string | null, reason: "collapse") => void) | undefined;
}

/** Folding takes away what the subtree held: a hidden selection leaves the URL with the panel, a zoom
 * on the root or inside it resets. The root itself stays selected. */
export function useClearOnFold({
  collapsed,
  rootId,
  isHidden,
  shownNodeId,
  focusNodeId,
  closeNodeInfo,
  onFocusChange,
}: UseClearOnFoldOptions): void {
  const collapsedRef = useRef(collapsed);
  useEffect(() => {
    if (collapsedRef.current === collapsed) return;
    collapsedRef.current = collapsed;
    if (!collapsed || rootId === undefined) return;
    if (shownNodeId && isHidden(shownNodeId)) closeNodeInfo({ reason: "collapse" });
    if (focusNodeId !== null && (focusNodeId === rootId || isHidden(focusNodeId))) onFocusChange?.(null, "collapse");
  });
}
