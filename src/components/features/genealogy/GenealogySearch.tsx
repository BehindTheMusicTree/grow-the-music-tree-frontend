"use client";

import { useMemo } from "react";
import { SEARCH_QUERY_MIN_LENGTH, createNameIndex, rankNameIndex, useSearchQueryState } from "@behindthemusictree/grow-core/genre-tree";
import { SearchBox, searchStatus } from "@behindthemusictree/grow-ui/genre-tree";
import { useSheetViewport } from "@behindthemusictree/ui";
import { PHONE_LANDSCAPE_QUERY, useMediaQuery } from "@hooks/useMediaQuery";
import { SearchAccountAction } from "@components/features/menu/SearchAccountAction";
import type { Genealogy, GenealogyTradition } from "@schemas/api/genealogy";
import { formatSpan } from "./format";
import { buildAnchorIndex, traditionPosition } from "./geometry";

const MAX_RESULTS = 8;

type Props = {
  data: Genealogy;
  selected: GenealogyTradition | null;
  onPick: (wikidataId: string) => void;
  onClosePanel: () => void;
  className?: string;
};

export default function GenealogySearch({ data, selected, onPick, onClosePanel, className }: Props) {
  // Below md, or in phone landscape, the panel header carries the title and Close, so the search field stays empty.
  const phoneLandscape = useMediaQuery(PHONE_LANDSCAPE_QUERY);
  const titleInSearch = !useSheetViewport() && !phoneLandscape;
  const shownName = titleInSearch ? (selected?.label ?? null) : null;
  const { query, setQuery, isTyping, clear } = useSearchQueryState({ selectedName: shownName, onClear: onClosePanel });
  const text = isTyping ? query.trim() : "";

  const index = useMemo(
    () => createNameIndex(data.traditions, (tradition) => tradition.label, (tradition) => tradition.sitelinks),
    [data.traditions],
  );
  const anchors = useMemo(() => buildAnchorIndex(data), [data]);
  const groups = useMemo(() => {
    if (text.length < SEARCH_QUERY_MIN_LENGTH) return [];
    const hits = rankNameIndex(index, text, MAX_RESULTS);
    return [
      {
        key: "traditions",
        status: searchStatus({ isError: false, settled: true }, hits.length, "traditions"),
        items: hits.map((tradition) => ({
          key: tradition.wikidataId,
          content: (
            <span className="flex min-w-0 flex-col">
              <span className="truncate">{tradition.label}</span>
              <span className="truncate text-caption text-gray-500">
                {formatSpan(tradition.start, tradition.end)}
                {traditionPosition(anchors, tradition) === null && " · not on the chart"}
              </span>
            </span>
          ),
          onSelect: () => onPick(tradition.wikidataId),
        })),
      },
    ];
  }, [text, index, anchors, onPick]);

  return (
    <div data-panel-search className={className}>
      <SearchBox
        trailingAction={<SearchAccountAction />}
        trailingActionBreakpoint="md"
        label="Search the genealogy"
        placeholder="Search traditions"
        value={query}
        onValueChange={setQuery}
        onClear={selected && titleInSearch ? clear : undefined}
        clearLabel="Close panel"
        groups={groups}
        onPicked={() => setQuery(shownName ?? "")}
      />
    </div>
  );
}
