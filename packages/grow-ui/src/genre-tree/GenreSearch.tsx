"use client";

import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { SEARCH_LEADING_BUTTON_CLASS } from "@behindthemusictree/ui";

import { GenreSelectionNode, useGenreSearch } from "@behindthemusictree/grow-core/genre-tree";
import { SearchBox, type SearchGroup } from "./search";

/** @deprecated Use `SearchGroup`. */
export type GenreSearchExtraGroup = SearchGroup;

export type GenreSearchProps<T extends GenreSelectionNode = GenreSelectionNode> = {
  nodes: T[];
  onSelect: (node: T) => void;
  /** Name of the currently selected genre; fills the input whenever it changes. */
  selectedName?: string | null;
  /** When set, renders a "Previous" button left of the text and makes room for it. */
  onPrevious?: () => void;
  /** Called by the clear button, after it empties the input. */
  onClear?: () => void;
  /** Forces the clear button on or off; by default it shows while the input has something to clear. */
  showClear?: boolean;
  clearLabel?: string;
  placeholder?: string;
  /** Called with what the user types, and with "" on clear or pick; never when `selectedName` refills the input. */
  onQueryChange?: (query: string) => void;
  /** Further result groups (places, artists, songs) the host resolves from `onQueryChange`. */
  extraGroups?: SearchGroup[];
  /** Called when the input gains focus. */
  onFocus?: () => void;
  trailingAction?: ReactNode;
  trailingActionBreakpoint?: "sm" | "md";
  /** Below this breakpoint the search fills its available width. Defaults to md. */
  fullWidthBreakpoint?: "sm" | "md";
};

export default function GenreSearch<T extends GenreSelectionNode = GenreSelectionNode>({
  nodes,
  onSelect,
  selectedName = null,
  onClear,
  showClear,
  clearLabel,
  onPrevious,
  placeholder,
  onQueryChange,
  extraGroups = [],
  onFocus,
  trailingAction,
  trailingActionBreakpoint,
  fullWidthBreakpoint = "md",
}: GenreSearchProps<T>) {
  const { query, setQuery, results, canClear, clear, select } = useGenreSearch({
    nodes,
    onSelect,
    selectedName,
    onClear,
  });

  const active = query !== "" && query !== selectedName;
  const hasExtras = extraGroups.length > 0;
  const label = hasExtras ? "Search" : "Search a genre";

  const groups: SearchGroup[] = [
    {
      key: "genres",
      label: hasExtras ? "Genres" : undefined,
      items: results.map((node) => ({
        key: node.uuid,
        content: (
          <>
            {node.name}
            {node.isUmbrella && (
              <span className="ml-2 text-caption italic text-[var(--color-text-muted)]">umbrella</span>
            )}
          </>
        ),
        onSelect: () => select(node),
      })),
    },
    ...extraGroups.map((group) =>
      active
        ? group
        : { ...group, items: [], status: "", loading: false, onRetry: undefined },
    ),
  ];

  return (
    <div className={`genre-search w-[calc(var(--layout-detail-panel-w,25.5rem)-2*var(--layout-panel-inset,1rem))] max-w-full shrink-0 ${fullWidthBreakpoint === "sm" ? "max-sm:w-full sm:max-md:max-w-[min(24rem,100%)]" : "max-md:w-full"}`}>
      <SearchBox
        label={label}
        placeholder={placeholder}
        value={query}
        onValueChange={(value) => {
          setQuery(value);
          onQueryChange?.(value);
        }}
        groups={groups}
        onPicked={(groupKey) => {
          if (groupKey !== "genres") setQuery("");
          onQueryChange?.("");
        }}
        clearLabel={clearLabel}
        onClear={
          (showClear ?? canClear)
            ? () => {
                clear();
                onQueryChange?.("");
              }
            : undefined
        }
        leading={
          onPrevious && (
            <button type="button" aria-label="Previous" title="Previous" className={SEARCH_LEADING_BUTTON_CLASS} onClick={onPrevious}>
              <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            </button>
          )
        }
        onFocus={onFocus}
        trailingAction={trailingAction}
        trailingActionBreakpoint={trailingActionBreakpoint}
      />
    </div>
  );
}
