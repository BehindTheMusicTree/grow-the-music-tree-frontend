"use client";

import { useCallback, useMemo, type ReactNode } from "react";
import {
  GenreTreeWheelRadialPopCore,
  type GenreTreeViewport,
  type GenreTreeProps,
  type FocusChangeReason,
  type GenreTreeAction,
  type GenreTreeNode,
  type GenreTreeWheelRadialPopCoreProps,
} from "@behindthemusictree/genre-tree-view";

import { usePlayer } from "@behindthemusictree/grow-core/player";

import {
  TrackBase,
  defaultGenreSelectionMusic,
  toCriteriaMinimum,
  type CriteriaMinimum,
  type GenreSelectionCount,
  type GenreSelectionNode,
} from "@behindthemusictree/grow-core/genre-tree";
import type { GenreScope } from "@behindthemusictree/grow-core/genre-tree";
import type { HostPanelProps } from "./hostPanelProps";
import { useGenreSelectionPlayback, type GenreSelectionPlayback } from "./useGenreSelectionPlayback";
import type { GenreTreeSizeMetric } from "./size-metric";
import { TreeMarkIcon } from "../TreeMarkIcon";
import { toTreeNodes } from "./toTreeNodes";

/** Pop-core focus is controlled-only: pass both props or neither. */
export type GenreFocusProps =
  | { focusGenreUuid?: undefined; onFocusGenreChange?: undefined }
  | {
      /** Zooms the pop-core wheel into this genre's subtree. An unknown or non-zoomable uuid shows
       * the whole tree and fires `onFocusGenreChange(null, "rejected")`. */
      focusGenreUuid: string | null;
      /** Fires with the genre to focus and why: `"zoom-in"` / `"back"` (parent) / `"previous"` /
       * `"root"` from the user's zoom controls, `"search"` when a selection outside the zoom refocuses
       * to its top-level root (null for Mainstream Pop), and
       * `"rejected"` when an invalid `focusGenreUuid` is reset to null. */
      onFocusGenreChange: (uuid: string | null, reason: FocusChangeReason) => void;
    };

export type GenrePlaylistTreeWheelRadialPopCoreProps<T extends TrackBase> = {
  scope: GenreScope;
  className?: string;
  nodes: GenreSelectionNode[];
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
  handleGenreCreationAction: (parent: CriteriaMinimum | null) => void;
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
  /** What node size is proportional to; defaults to the song count. */
  sizeMetric?: GenreTreeSizeMetric;
  /** Rendered in the floating controls, beside the zoom buttons. */
  floatingControlsLeading?: ReactNode;
  /** Places the zoom breadcrumb in the host layout; see GenreTreeWheelRadialPopCoreProps. */
  renderBreadcrumb?: GenreTreeWheelRadialPopCoreProps["renderBreadcrumb"];
  /** Mount-only seed for the pan/zoom, replacing the initial fit. */
  defaultViewport?: GenreTreeViewport;
  /** Runtime viewport restoration request. */
  viewportRestore?: GenreTreeProps["viewportRestore"];
  /** Fires after a user-driven pan/zoom settles. */
  onViewportChange?: (viewport: GenreTreeViewport) => void;
  /** What node play buttons play; defaults to each node's own genre selection. */
  playback?: GenreSelectionPlayback;
  /** The open artist's footprint; nodes outside it are drawn muted. */
  focusUuids?: ReadonlySet<string>;
} & GenreFocusProps &
  HostPanelProps;

export default function GenrePlaylistTreeWheelRadialPopCore<T extends TrackBase>(
  props: GenrePlaylistTreeWheelRadialPopCoreProps<T>,
) {
  const {
    scope,
    className,
    nodes,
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
    sizeMetric = "songs",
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
  const playingNodeId = playing?.uuid ?? null;

  const treeNodes = useMemo(
    () => toTreeNodes(nodes, countsByGenreId, sizeMetric, props.focusUuids),
    [nodes, countsByGenreId, sizeMetric, props.focusUuids],
  );

  const handlePlayPause = useCallback(
    (nodeId: string) => {
      const genre = nodes.find((node) => node.uuid === nodeId);
      if (!genre) return;

      if (nodeId === playingNodeId) {
        setIsPlaying(!isPlaying);
        return;
      }

      // Catalogue songs can be unplayable: only the playable count decides whether a play has anything to queue.
      if ((countsByGenreId.get(genre.uuid)?.playableCount ?? 0) === 0) return;

      void play(genre, defaultGenreSelectionMusic(genre.treeName));
    },
    [nodes, countsByGenreId, playingNodeId, isPlaying, setIsPlaying, play],
  );

  const handleAddChild = useCallback(
    (parentId: string) => {
      const genre = nodes.find((node) => node.uuid === parentId);
      if (!genre) return;
      handleGenreCreationAction(toCriteriaMinimum(genre));
    },
    [nodes, handleGenreCreationAction],
  );

  const handleRenameRequest = useCallback(
    (node: GenreTreeNode) => {
      const genre = nodes.find((candidate) => candidate.uuid === node.id);
      if (!genre) return;
      handleGenreRenameAction(toCriteriaMinimum(genre));
    },
    [nodes, handleGenreRenameAction],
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
    <GenreTreeWheelRadialPopCore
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
      {...(focus.onFocusGenreChange
        ? { focusNodeId: focus.focusGenreUuid, onFocusChange: focus.onFocusGenreChange }
        : { focusNodeId: undefined, onFocusChange: undefined })}
    />
  );
}
