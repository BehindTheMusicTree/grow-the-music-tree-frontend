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
import {
  buildGenreClassification,
  expandOccurrences,
  occurrencePathOf,
  type GenreClassification,
  type GenreOccurrences,
} from "./lib/classification";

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
  onSelectedGenreUuidChange?: (genreUuid: GenreUuid | null, method?: "push" | "replace") => void;
  /** The occurrence of the selected genre (see `GenreOccurrence.id`); may be a stale or invalid URL value. */
  selectedPath?: string | null;
  /** Called after `onSelectedGenreUuidChange` when a node is selected, with null for a selection without a path. */
  onSelectedPathChange?: (path: string | null) => void;
  criteriaOverviewSchema?: z.ZodType<O, unknown>;
  /** Wikidata identifier of the root that folds to its maximum radius (e.g. World, Q205049). */
  worldSubtreeRootWikidataId?: string;
  /** Called on each manual toggle, after the state changed. */
  onWorldSubtreeToggle?: () => void;
  /** Initial World subtree state on mount only; a later change does not reset it. */
  defaultWorldSubtreeExpanded?: boolean;
  /** Reports every change of the effective state, manual or automatic, so the host can restore it later. */
  onWorldSubtreeExpandedChange?: (expanded: boolean) => void;
}

export interface UseGenreTreeViewStateResult {
  isLoading: boolean;
  /** The artist's counts are loading; the tree stays shown and the artist filter reports it. */
  isCountsPending: boolean;
  /** The tree failed to load and nothing is cached. `nodes` is empty, which is not "no genres". */
  isError: boolean;
  refetch: () => void;
  /** True while the visible tree is being refreshed or re-projected; the previous tree stays in `nodes`. */
  isFetching: boolean;
  /** Genres placed under an accepted root; unaccepted roots and genres reachable only through them are hidden. */
  nodes: GenreSelectionNode[];
  classification: GenreClassification;
  /** Every path from a root to a genre. */
  occurrences: GenreOccurrences;
  /** The occurrence of the selected genre; null when it has several and `selectedPath` names none. */
  selectedOccurrenceId: string | null;
  /** UUID of the World root, folded or unfolded; null when absent. */
  worldRootId: string | null;
  hasWorldSubtree: boolean;
  worldSubtreeExpanded: boolean;
  /** Mirrors the folding GTV decides (a target inside World unfolds it, see `onCollapsibleRootCollapsedChange`). */
  setWorldSubtreeExpanded: (expanded: boolean) => void;
  toggleWorldSubtree: () => void;
  edges: GenreSelectionEdge[];
  /** Grouped counts by genre UUID; a missing entry means those counts have not loaded (`null` is genreless). */
  countsByGenreId: ReadonlyMap<string | null, GenreSelectionCount>;
  /** The open artist's footprint; undefined without an artist. Nodes outside it are rendered muted. */
  focusUuids: ReadonlySet<string> | undefined;
  selectedGenreUuid: string | null;
  selectedNode: GenreSelectionNode | undefined;
  selectGenre: (genreUuid: GenreUuid | null, method?: "push" | "replace") => void;
  /** Takes an occurrence id or a genre uuid. */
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
  selectedPath: controlledSelectedPath,
  onSelectedPathChange,
  criteriaOverviewSchema,
  worldSubtreeRootWikidataId,
  onWorldSubtreeToggle,
  defaultWorldSubtreeExpanded = false,
  onWorldSubtreeExpandedChange,
}: UseGenreTreeViewStateOptions<O>): UseGenreTreeViewStateResult {
  const [allowWheelRotation, setAllowWheelRotation] = useState(false);
  const [internalSelectedGenreUuid, setInternalSelectedGenreUuid] = useState<GenreUuid | null>(null);

  const [internalSelectedPath, setInternalSelectedPath] = useState<string | null>(null);

  const isSelectionControlled = controlledSelectedGenreUuid !== undefined;
  const selectedGenreUuid: string | null = isSelectionControlled ? controlledSelectedGenreUuid : internalSelectedGenreUuid;
  const selectGenre = useCallback(
    (genreUuid: GenreUuid | null, method?: "push" | "replace") => {
      if (!isSelectionControlled) setInternalSelectedGenreUuid(genreUuid);
      setInternalSelectedPath(null);
      // Omitted when unset, so hosts that only read the uuid see the call they always got.
      if (method) onSelectedGenreUuidChange?.(genreUuid, method);
      else onSelectedGenreUuidChange?.(genreUuid);
    },
    [isSelectionControlled, onSelectedGenreUuidChange],
  );

  const visible = useVisibleGenres({ scope, getBackendBaseUrl, artistUuid });
  const { isLoading, isCountsPending, isError, isFetching, countsByGenreId, focusUuids, edges, refetch } = visible;

  const classification = useMemo(() => buildGenreClassification(visible.nodes, edges), [visible.nodes, edges]);
  const occurrences = useMemo(() => expandOccurrences(classification), [classification]);
  const nodes = useMemo(() => Array.from(classification.nodesByUuid.values()), [classification]);
  const rootNodes = useMemo(
    () => classification.rootIds.map((uuid) => classification.nodesByUuid.get(uuid)!),
    [classification],
  );

  const [worldSubtreeExpanded, setWorldSubtreeExpanded] = useState(defaultWorldSubtreeExpanded);
  const worldRootId = useMemo(() => {
    if (worldSubtreeRootWikidataId === undefined) return null;
    const root = rootNodes.find((node) => node.wikidataId === worldSubtreeRootWikidataId);
    return root?.uuid ?? null;
  }, [rootNodes, worldSubtreeRootWikidataId]);
  const toggleWorldSubtree = useCallback(() => {
    setWorldSubtreeExpanded(!worldSubtreeExpanded);
    onWorldSubtreeToggle?.();
  }, [worldSubtreeExpanded, onWorldSubtreeToggle]);
  useEffect(() => {
    onWorldSubtreeExpandedChange?.(worldSubtreeExpanded);
  }, [worldSubtreeExpanded, onWorldSubtreeExpandedChange]);

  const selectedNode = selectedGenreUuid === null ? undefined : classification.nodesByUuid.get(selectedGenreUuid);
  const selectedPath = controlledSelectedPath !== undefined ? controlledSelectedPath : internalSelectedPath;
  const selectedOccurrenceId = useMemo(() => {
    if (selectedGenreUuid === null) return null;
    if (selectedPath !== null && occurrences.byId.get(selectedPath)?.genreUuid === selectedGenreUuid) return selectedPath;
    const ids = occurrences.idsByGenre.get(selectedGenreUuid);
    return ids?.length === 1 ? ids[0] : null;
  }, [occurrences, selectedGenreUuid, selectedPath]);
  const selectNode = useCallback((node: { id: string } | null) => {
    if (!node) {
      selectGenre(null);
      return;
    }
    const genreUuid = toGenreUuid(occurrencePathOf(node.id).at(-1)!);
    if (!genreUuid || !classification.nodesByUuid.has(genreUuid)) return;
    const path = occurrences.byId.has(node.id) ? node.id : null;
    selectGenre(genreUuid);
    setInternalSelectedPath(path);
    onSelectedPathChange?.(path);
  }, [selectGenre, classification, occurrences, onSelectedPathChange]);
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
      const genreUuid = toGenreUuid(occurrencePathOf(node.id).at(-1)!);
      if (!genreUuid || !classification.nodesByUuid.has(genreUuid)) return;
      hoverPrefetchTimerRef.current = setTimeout(() => {
        void prefetchGenreOverview(genreUuid);
      }, HOVER_PREFETCH_DELAY_MS);
    },
    [classification, prefetchGenreOverview],
  );

  const canShowPopCore = useMemo(() => hasMainstreamPopRoot(rootNodes), [rootNodes]);

  return {
    isLoading,
    isCountsPending,
    isError,
    refetch: () => void refetch(),
    isFetching,
    nodes,
    classification,
    occurrences,
    selectedOccurrenceId,
    worldRootId,
    hasWorldSubtree: worldRootId !== null,
    worldSubtreeExpanded,
    setWorldSubtreeExpanded,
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
