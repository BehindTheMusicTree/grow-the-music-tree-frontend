"use client";

import type { GenreSelectionNode } from "./useGenreSelection";
import { useDeferredValue, useMemo } from "react";
import { createNameIndex, rankNameIndex } from "./lib/search-text";
import { useSearchQueryState } from "./useSearchQueryState";

export interface UseGenreSearchOptions<T extends GenreSelectionNode = GenreSelectionNode> {
  nodes: T[];
  onSelect: (node: T) => void;
  /** Name of the currently selected genre; fills the query whenever it changes. */
  selectedName?: string | null;
  /** Called by `clear`, after it empties the query. */
  onClear?: () => void;
}

export interface UseGenreSearchResult<T extends GenreSelectionNode = GenreSelectionNode> {
  query: string;
  setQuery: (query: string) => void;
  results: T[];
  /** Whether there is anything to clear (a typed query or a selected genre). */
  canClear: boolean;
  clear: () => void;
  select: (node: T) => void;
}

/** In-memory genre search over already-loaded genre nodes. */
export function useGenreSearch<T extends GenreSelectionNode = GenreSelectionNode>({
  nodes,
  onSelect,
  selectedName = null,
  onClear,
}: UseGenreSearchOptions<T>): UseGenreSearchResult<T> {
  const { query, setQuery, isTyping, canClear, clear, notifyPick } = useSearchQueryState({ selectedName, onClear });
  const index = useMemo(
    () => createNameIndex(nodes, (node) => node.name, (node) => node.viewsCount),
    [nodes],
  );
  const deferredQuery = useDeferredValue(query);
  const results = useMemo(
    () => isTyping ? rankNameIndex(index, deferredQuery) : [],
    [index, deferredQuery, isTyping],
  );

  return {
    query,
    setQuery,
    results,
    canClear,
    clear,
    select: (node) => {
      notifyPick(node.name);
      onSelect(node);
    },
  };
}
