"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import type { GenreScope } from "./lib/reference-scope";
import { GenreUuid, toGenreUuid } from "./schemas/ids";
import { CriteriaOverview } from "./schemas/criteria/overview";
import { usePrefetchGenreOverview } from "./useGenre";
import { useVisibleGenres } from "./useVisibleGenres";
import type { GenreSelectionCount, GenreSelectionEdge, GenreSelectionNode } from "./useGenreSelection";
import { hasMainstreamPopRoot } from "./lib/genre-playlist-helpers";
import { projectWorldSubtree } from "./worldSubtree";

const HOVER_PREFETCH_DELAY_MS = 100;

export interface UseGenreTreeViewStateOptions<O extends CriteriaOverview = CriteriaOverview> {
  scope: GenreScope;
  getBackendBaseUrl: () => string;
  /** Projects this artist onto the tree (see `useVisibleGenres`). */
  artistUuid?: string | null;
  /**
   * Entity selection is independent of the visible renderer nodes. It may be a raw URL value that names no
   * genre (malformed or missing); the detail panel shows it as not found.
   */
  selectedGenreUuid?: string | null;
  onSelectedGenreUuidChange?: (genreUuid: GenreUuid | null) => void;
  criteriaOverviewSchema?: z.ZodType<O, unknown>;
  /** Wikidata identifier of the root that can be collapsed to its maximum radius (e.g. World, Q205049). */
  worldSubtreeRootWikidataId?: string;
  /** Zoom focus of the wheel (`focusGenreUuid` of `GenreTreeView`); zooming into World or below opens the subtree. */
  focusGenreUuid?: string | null;
  /**
   * Called on each manual toggle. `selection` is true when collapsing hides the selected node; `focus` is true
   * when collapsing leaves the zoom on World or below it. The host must reset both: while a World descendant stays
   * selected or zoomed, the subtree does not reopen for a new target.
   */
  onWorldSubtreeToggle?: (expanded: boolean, affected: { selection: boolean; focus: boolean }) => void;
  /** Initial World subtree state on mount only; a later change does not reset it. */
  defaultWorldSubtreeExpanded?: boolean;
  /** Reports every change of the effective state, manual or automatic, so the host can restore it later. */
  onWorldSubtreeExpandedChange?: (expanded: boolean) => void;
}

export interface UseGenreTreeViewStateResult {
  isLoading: boolean;
  /** The tree failed to load and nothing is cached. `nodes` is empty, which is not "no genres". */
  isError: boolean;
  refetch: () => void;
  /** True while the visible tree is being refreshed or re-projected; the previous tree stays in `nodes`. */
  isFetching: boolean;
  /** Visible genres: unaccepted roots and their subtrees are hidden. */
  nodes: GenreSelectionNode[];
  /** Nodes the tree draws: `nodes` minus the world subtree's descendants while it is collapsed. */
  displayNodes: GenreSelectionNode[];
  /** The collapsed root drawn at maximum radius; null when absent or expanded. */
  maxRadiusRootId: string | null;
  /** UUID of the World root, collapsed or expanded; null when absent. */
  worldRootId: string | null;
  hasWorldSubtree: boolean;
  worldSubtreeExpanded: boolean;
  toggleWorldSubtree: () => void;
  edges: GenreSelectionEdge[];
  /** Grouped counts by genre UUID; a missing entry means those counts have not loaded (`null` is genreless). */
  countsByGenreId: ReadonlyMap<string | null, GenreSelectionCount>;
  /** The open artist's footprint; undefined without an artist. Nodes outside it are rendered muted. */
  focusUuids: ReadonlySet<string> | undefined;
  selectedGenreUuid: string | null;
  selectedNode: GenreSelectionNode | undefined;
  selectGenre: (genreUuid: GenreUuid | null) => void;
  selectNode: (node: { id: string } | null) => void;
  clearSelection: () => void;
  /** False when the tree has no root named "Mainstream Pop"; the tree then cannot be rendered. */
  canShowPopCore: boolean;
  allowWheelRotation: boolean;
  toggleWheelRotation: () => void;
  /** Prefetches the hovered genre's overview once the pointer has rested briefly. */
  onNodeHover: (node: { id: string }) => void;
}

export function useGenreTreeViewState<O extends CriteriaOverview = CriteriaOverview>({
  scope,
  getBackendBaseUrl,
  artistUuid,
  selectedGenreUuid: controlledSelectedGenreUuid,
  onSelectedGenreUuidChange,
  criteriaOverviewSchema,
  worldSubtreeRootWikidataId,
  focusGenreUuid,
  onWorldSubtreeToggle,
  defaultWorldSubtreeExpanded = false,
  onWorldSubtreeExpandedChange,
}: UseGenreTreeViewStateOptions<O>): UseGenreTreeViewStateResult {
  const [allowWheelRotation, setAllowWheelRotation] = useState(false);
  const [internalSelectedGenreUuid, setInternalSelectedGenreUuid] = useState<GenreUuid | null>(null);

  const isSelectionControlled = controlledSelectedGenreUuid !== undefined;
  const selectedGenreUuid: string | null = isSelectionControlled ? controlledSelectedGenreUuid : internalSelectedGenreUuid;
  const selectGenre = useCallback(
    (genreUuid: GenreUuid | null) => {
      if (!isSelectionControlled) setInternalSelectedGenreUuid(genreUuid);
      onSelectedGenreUuidChange?.(genreUuid);
    },
    [isSelectionControlled, onSelectedGenreUuidChange],
  );

  const visible = useVisibleGenres({ scope, getBackendBaseUrl, artistUuid });
  const { isLoading, isError, isFetching, countsByGenreId, focusUuids, edges, refetch } = visible;

  // Unaccepted roots (and their subtrees) stay hidden until an admin accepts them.
  const nodes = useMemo(() => {
    const unacceptedRootIds = new Set(visible.nodes.filter((node) => node.isUnacceptedRoot).map((node) => node.uuid));
    return visible.nodes.filter((node) => !node.isUnacceptedRoot && !(node.rootId !== null && unacceptedRootIds.has(node.rootId)));
  }, [visible.nodes]);
  const visibleUuids = useMemo(() => new Set(nodes.map((node) => node.uuid)), [nodes]);

  const [worldSubtreeExpanded, setWorldSubtreeExpanded] = useState(defaultWorldSubtreeExpanded);
  const worldProjection = useMemo(
    () => projectWorldSubtree(nodes, worldSubtreeRootWikidataId, worldSubtreeExpanded),
    [nodes, worldSubtreeRootWikidataId, worldSubtreeExpanded],
  );
  const selectedIsWorldDescendant = selectedGenreUuid !== null && worldProjection.descendantUuids.has(selectedGenreUuid);
  // Selecting World alone hides nothing, so only World itself as a zoom target and its descendants open the subtree.
  const focusInWorldSubtree =
    focusGenreUuid != null && (focusGenreUuid === worldProjection.rootUuid || worldProjection.descendantUuids.has(focusGenreUuid));
  const worldTargetActive = selectedIsWorldDescendant || focusInWorldSubtree;
  // Adjusting state during render (not in an effect) opens the subtree in the same render as the target.
  // Only the rising edge opens it, so a target left in place by the host does not reopen a collapsed subtree.
  const [wasWorldTargetActive, setWasWorldTargetActive] = useState(false);
  if (worldTargetActive !== wasWorldTargetActive) {
    setWasWorldTargetActive(worldTargetActive);
    if (worldTargetActive) setWorldSubtreeExpanded(true);
  }
  const toggleWorldSubtree = useCallback(() => {
    const expanded = !worldSubtreeExpanded;
    setWorldSubtreeExpanded(expanded);
    onWorldSubtreeToggle?.(expanded, {
      selection: !expanded && selectedIsWorldDescendant,
      focus: !expanded && focusInWorldSubtree,
    });
  }, [worldSubtreeExpanded, selectedIsWorldDescendant, focusInWorldSubtree, onWorldSubtreeToggle]);
  useEffect(() => {
    onWorldSubtreeExpandedChange?.(worldSubtreeExpanded);
  }, [worldSubtreeExpanded, onWorldSubtreeExpandedChange]);

  const selectedNode = useMemo(() => nodes.find((node) => node.uuid === selectedGenreUuid), [nodes, selectedGenreUuid]);
  const selectNode = useCallback((node: { id: string } | null) => {
    if (!node) selectGenre(null);
    else {
      const genreUuid = toGenreUuid(node.id);
      if (genreUuid && visibleUuids.has(genreUuid)) selectGenre(genreUuid);
    }
  }, [selectGenre, visibleUuids]);
  const clearSelection = useCallback(() => selectGenre(null), [selectGenre]);

  const prefetchGenreOverview = usePrefetchGenreOverview<O>(scope, getBackendBaseUrl, criteriaOverviewSchema);
  const hoverPrefetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (hoverPrefetchTimerRef.current) clearTimeout(hoverPrefetchTimerRef.current);
    },
    [],
  );
  // Prefetch only after the pointer rests briefly, so sweeping across rows doesn't fire a request per row.
  const onNodeHover = useCallback(
    (node: { id: string }) => {
      if (hoverPrefetchTimerRef.current) clearTimeout(hoverPrefetchTimerRef.current);
      const genreUuid = toGenreUuid(node.id);
      if (!genreUuid || !visibleUuids.has(genreUuid)) return;
      hoverPrefetchTimerRef.current = setTimeout(() => {
        void prefetchGenreOverview(genreUuid);
      }, HOVER_PREFETCH_DELAY_MS);
    },
    [visibleUuids, prefetchGenreOverview],
  );

  const canShowPopCore = useMemo(
    () => hasMainstreamPopRoot(nodes.map((node) => ({ parentId: node.displayParentId, name: node.name }))),
    [nodes],
  );

  return {
    isLoading,
    isError,
    refetch: () => void refetch(),
    isFetching,
    nodes,
    displayNodes: worldProjection.displayNodes,
    maxRadiusRootId: worldProjection.maxRadiusRootId,
    worldRootId: worldProjection.rootUuid,
    hasWorldSubtree: worldProjection.rootUuid !== null,
    worldSubtreeExpanded,
    toggleWorldSubtree,
    edges,
    countsByGenreId,
    focusUuids,
    selectedGenreUuid,
    selectedNode,
    selectGenre,
    selectNode,
    clearSelection,
    canShowPopCore,
    allowWheelRotation,
    toggleWheelRotation: () => setAllowWheelRotation((prev) => !prev),
    onNodeHover,
  };
}
