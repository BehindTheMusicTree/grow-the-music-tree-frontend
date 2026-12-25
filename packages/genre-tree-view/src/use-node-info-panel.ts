import { useCallback, useEffect, useRef, useState } from "react";

import { GenreTreeNode, SelectedNodeChangeDetails } from "./types";

export interface NodeInfoPanelState<N extends { id: string } = GenreTreeNode> {
  node: N;
}

export interface UseNodeInfoPanelOptions<N extends { id: string } = GenreTreeNode> {
  /** The consumer-controlled selection (see GenreTreeProps.selectedNodeId). A transition from an
   * id to `null`/`undefined` closes the panel without firing `onSelectedNodeChange`, since the
   * consumer initiated it. */
  selectedNodeId?: string | null;
  /** See GenreTreeProps.onSelectedNodeChange. */
  onSelectedNodeChange?: (node: N | null, details?: SelectedNodeChangeDetails) => void;
}

export interface UseNodeInfoPanelResult<N extends { id: string } = GenreTreeNode> {
  panel: NodeInfoPanelState<N> | null;
  /** Opens (or updates, if already open) the panel for `node`. No-ops if `element` or `viewport`
   * is missing (e.g. not yet mounted in jsdom). Notifies `onSelectedNodeChange` when the shown node
   * changes, unless `notify` is false — pass that when syncing to the consumer's `selectedNodeId`. */
  showNodeInfo: (
    node: N,
    element: Element | null | undefined,
    viewport: Element | null | undefined,
    options?: { notify?: boolean },
  ) => void;
  closeNodeInfo: (details?: SelectedNodeChangeDetails) => void;
}

/** Owns the "which node's info panel is open, and on which side" state for one renderer instance
 * (see GenreTree.tsx and the wheel renderers' top-level components) — not global, not lifted to
 * the consumer, mirroring how usePanZoom is instantiated once per viewport. Every open/close goes
 * through here, so this is the one place that notifies the consumer of selection changes. */
export function useNodeInfoPanel<N extends { id: string } = GenreTreeNode>({
  selectedNodeId,
  onSelectedNodeChange,
}: UseNodeInfoPanelOptions<N> = {}): UseNodeInfoPanelResult<N> {
  const [panel, setPanel] = useState<NodeInfoPanelState<N> | null>(null);
  const [prevSelectedNodeId, setPrevSelectedNodeId] = useState(selectedNodeId);
  if (selectedNodeId !== prevSelectedNodeId) {
    setPrevSelectedNodeId(selectedNodeId);
    if (prevSelectedNodeId !== undefined) setPanel(null);
  }

  // Also written synchronously in show/close so two calls in one tick compare against each other.
  const shownNodeIdRef = useRef<string | null>(null);
  const onSelectedNodeChangeRef = useRef(onSelectedNodeChange);
  useEffect(() => {
    shownNodeIdRef.current = panel?.node.id ?? null;
    onSelectedNodeChangeRef.current = onSelectedNodeChange;
  });

  const showNodeInfo = useCallback(
    (
      node: N,
      element: Element | null | undefined,
      viewport: Element | null | undefined,
      { notify = true }: { notify?: boolean } = {},
    ) => {
      if (notify && selectedNodeId !== undefined) {
        if (node.id !== selectedNodeId) onSelectedNodeChangeRef.current?.(node);
        return;
      }
      if (!element || !viewport) return;
      setPanel({ node });
      const changed = node.id !== shownNodeIdRef.current;
      shownNodeIdRef.current = node.id;
      if (changed && notify) onSelectedNodeChangeRef.current?.(node);
    },
    [selectedNodeId],
  );

  const closeNodeInfo = useCallback(
    (details?: SelectedNodeChangeDetails) => {
      // Without details the call keeps its one-argument shape for existing consumers.
      const notifyCleared = () => {
        if (details) onSelectedNodeChangeRef.current?.(null, details);
        else onSelectedNodeChangeRef.current?.(null);
      };
      if (selectedNodeId !== undefined) {
        if (selectedNodeId !== null) notifyCleared();
        return;
      }
      setPanel(null);
      shownNodeIdRef.current = null;
      notifyCleared();
    },
    [selectedNodeId],
  );

  return {
    panel: selectedNodeId !== undefined && panel?.node.id !== selectedNodeId ? null : panel,
    showNodeInfo,
    closeNodeInfo,
  };
}
