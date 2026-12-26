"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import {
  GenreTreeWheelRadialPopCore as WheelRadialPopCore,
  type GenreTreeViewport,
  type GenreTreeProps,
  type FocusChangeReason,
  type GenreTreeAction,
  type GenreTreeNode,
  type GenreTreeWheelRadialPopCoreProps as WheelRadialPopCoreProps,
} from "@behindthemusictree/genre-tree-view";

import { usePlayer } from "@behindthemusictree/grow-core/player";

import {
  TrackBase,
  defaultGenreSelectionMusic,
  occurrencePathOf,
  toCriteriaMinimum,
  type CriteriaMinimum,
  type GenreSelectionCount,
  type GenreSelectionNode,
} from "@behindthemusictree/grow-core/genre-tree";
import type { GenreScope } from "@behindthemusictree/grow-core/genre-tree";
import type { HostPanelProps } from "./hostPanelProps";
import { useGenreSelectionPlayback, type GenreSelectionPlayback } from "./useGenreSelectionPlayback";
import { TreeMarkIcon } from "../TreeMarkIcon";

/** Zoom focus is controlled-only: pass both props or neither. */
export type GenreFocusProps =
  | { focusNodeId?: undefined; onFocusNodeChange?: undefined }
  | {
      /** Zooms into this node's subtree: an occurrence id in the duplicates layout, a genre uuid in the merged one
       * (which the duplicates layout also accepts for a genre with a single occurrence). An unknown or non-zoomable
       * id shows the whole tree and fires `onFocusNodeChange(null, "rejected")`. */
      focusNodeId: string | null;
      /** Fires with the node to focus and why: `"zoom-in"` / `"back"` (parent) / `"previous"` /
       * `"root"` from the user's zoom controls, `"search"` when a selection outside the zoom refocuses
       * (to its top-level root in the duplicates layout, to the whole tree in the merged one), and
       * `"rejected"` when an invalid `focusNodeId` is reset to null. */
      onFocusNodeChange: (nodeId: string | null, reason: FocusChangeReason) => void;
    };

export type GenreTreeWheelRadialPopCoreProps<T extends TrackBase> = {
  scope: GenreScope;
  className?: string;
  /** The placed genres, resolved from a node's genre. */
  nodes: GenreSelectionNode[];
  /** One node per occurrence, see `toTreeNodes`. */
  treeNodes: GenreTreeNode[];
  /** Root that folds to its maximum radius (World), see GTV's `collapsibleRootId`. */
  collapsibleRootId?: string;
  /** Controlled folded state, see GTV's `collapsibleRootCollapsed`. */
  collapsibleRootCollapsed?: boolean;
  /** Fired with `false` when a selection or zoom inside the root unfolds it. */
  onCollapsibleRootCollapsedChange?: (collapsed: boolean) => void;
  /** The root kept centered at the bottom of the wheel (World), see `GenreTreeWheelRadialPopCore`'s `bottomRootId`. */
  bottomRootId?: string;
  /** Grouped counts by genre uuid; a missing entry means the counts have not loaded yet. */
  countsByGenreId: ReadonlyMap<string | null, GenreSelectionCount>;
  handleGenreCreationAction: (parent: CriteriaMinimum) => void;
  handleGenreRenameAction: (genre: CriteriaMinimum) => void;
  additionalActions?: (node: GenreTreeNode) => GenreTreeAction[];
  onNodeClick?: (node: GenreTreeNode) => void;
  onNodeHover?: (node: GenreTreeNode) => void;
  /** Overrides which node is shown highlighted, e.g. from a search selection. */
  selectedNodeId?: string | null;
  /** Fires when a user action changes the info panel's node, or `null` when it is closed. `details.reason` is
   * `"collapse"` when folding the root cleared the selection. */
  onSelectedNodeChange?: (node: GenreTreeNode | null, details?: { reason: "collapse" }) => void;
  /** When true, suppresses per-node create/rename affordances. Defaults to false. */
  readOnly?: boolean;
  /** When false, clicking a chip still selects its root, but the ring doesn't spin to the
   * landing angle. Defaults to true. */
  allowWheelRotation?: boolean;
  /** Rendered in the floating controls, beside the zoom buttons. */
  floatingControlsLeading?: ReactNode;
  /** Places the zoom breadcrumb in the host layout; see GenreTreeWheelRadialPopCoreProps. */
  renderBreadcrumb?: WheelRadialPopCoreProps["renderBreadcrumb"];
  /** Mount-only seed for the pan/zoom, replacing the initial fit. */
  defaultViewport?: GenreTreeViewport;
  /** Runtime viewport restoration request. */
  viewportRestore?: GenreTreeProps["viewportRestore"];
  /** Fires after a user-driven pan/zoom settles. */
  onViewportChange?: (viewport: GenreTreeViewport) => void;
  /** What node play buttons play; defaults to each node's own genre selection. */
  playback?: GenreSelectionPlayback;
} & GenreFocusProps &
  HostPanelProps;

export default function GenreTreeWheelRadialPopCore<T extends TrackBase>(
  props: GenreTreeWheelRadialPopCoreProps<T>,
) {
  const {
    scope,
    className,
    nodes,
    treeNodes,
    collapsibleRootId,
    collapsibleRootCollapsed,
    onCollapsibleRootCollapsedChange,
    bottomRootId,
    countsByGenreId,
    handleGenreCreationAction,
    handleGenreRenameAction,
    additionalActions,
    onNodeClick,
    onNodeHover,
    selectedNodeId,
    onSelectedNodeChange,
    readOnly = false,
    allowWheelRotation,
    floatingControlsLeading,
    renderBreadcrumb,
    defaultViewport,
    viewportRestore,
    onViewportChange,
    playback,
  } = props;
  const focus: GenreFocusProps = props;
  const hostPanel: HostPanelProps = {
    obscuredInset: props.obscuredInset,
    centeringInset: props.centeringInset,
    centeringRevision: props.centeringRevision,
    onNodeStyleResolverChange: props.onNodeStyleResolverChange,
  };
  const { isPlaying, setIsPlaying } = usePlayer();
  const defaultPlayback = useGenreSelectionPlayback<T>({ scope });
  const { playing, play } = playback ?? defaultPlayback;
  // A genre has one node per occurrence, and only one of them shows as playing.
  const [pressedNodeId, setPressedNodeId] = useState<string | null>(null);
  const playingNodeId = useMemo(() => {
    if (!playing) return null;
    const occurrences = treeNodes.filter((node) => node.genreId === playing.uuid);
    const preferred = [pressedNodeId, selectedNodeId].find((id) => occurrences.some((node) => node.id === id));
    return preferred ?? occurrences[0]?.id ?? null;
  }, [playing, treeNodes, pressedNodeId, selectedNodeId]);

  const findGenre = useCallback(
    (nodeId: string) => {
      const genreUuid = occurrencePathOf(nodeId).at(-1);
      return nodes.find((node) => node.uuid === genreUuid);
    },
    [nodes],
  );

  const handlePlayPause = useCallback(
    (nodeId: string) => {
      const genre = findGenre(nodeId);
      if (!genre) return;
      setPressedNodeId(nodeId);

      if (genre.uuid === playing?.uuid) {
        setIsPlaying(!isPlaying);
        return;
      }

      // Catalogue songs can be unplayable: only the playable count decides whether a play has anything to queue.
      if ((countsByGenreId.get(genre.uuid)?.playableCount ?? 0) === 0) return;

      void play(genre, defaultGenreSelectionMusic(genre.treeName));
    },
    [findGenre, countsByGenreId, playing, isPlaying, setIsPlaying, play],
  );

  const handleAddChild = useCallback(
    (parentId: string) => {
      const genre = findGenre(parentId);
      if (!genre) return;
      handleGenreCreationAction(toCriteriaMinimum(genre));
    },
    [findGenre, handleGenreCreationAction],
  );

  const handleRenameRequest = useCallback(
    (node: GenreTreeNode) => {
      const genre = findGenre(node.id);
      if (!genre) return;
      handleGenreRenameAction(toCriteriaMinimum(genre));
    },
    [findGenre, handleGenreRenameAction],
  );

  const handleDeleteRequest = useCallback((node: GenreTreeNode) => {
    if (confirm(`Are you sure you want to delete "${node.name}"?`)) {
      // TODO: Implement delete genre
    }
  }, []);

  const treeProps = {
    className,
    nodes: treeNodes,
    playingNodeId,
    playState: isPlaying ? ("playing" as const) : ("paused" as const),
    onPlayPause: handlePlayPause,
    onAddChild: readOnly ? undefined : handleAddChild,
    onRenameRequest: readOnly ? undefined : handleRenameRequest,
    onDeleteRequest: readOnly ? undefined : handleDeleteRequest,
    additionalActions,
    onNodeClick,
    onNodeHover,
    selectedNodeId,
    onSelectedNodeChange,
    ...hostPanel,
  };

  return (
    <WheelRadialPopCore
      {...treeProps}
      allowWheelRotation={allowWheelRotation}
      bottomRootId={bottomRootId}
      collapsibleRootId={collapsibleRootId}
      collapsibleRootCollapsed={collapsibleRootCollapsed}
      onCollapsibleRootCollapsedChange={onCollapsibleRootCollapsedChange}
      floatingControlsLeading={floatingControlsLeading}
      renderBreadcrumb={renderBreadcrumb}
      breadcrumbHomeIcon={<TreeMarkIcon className="h-3.5 w-3.5" />}
      defaultViewport={defaultViewport}
      viewportRestore={viewportRestore}
      onViewportChange={onViewportChange}
      {...(focus.onFocusNodeChange
        ? { focusNodeId: focus.focusNodeId, onFocusChange: focus.onFocusNodeChange }
        : { focusNodeId: undefined, onFocusChange: undefined })}
    />
  );
}
