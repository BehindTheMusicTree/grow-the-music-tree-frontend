"use client";

import { useId, useState } from "react";
import { useFetchWrapper, useQueryWithParse } from "@behindthemusictree/grow-core/transport";
import {
  genreEndpoints,
  GenreSearchResultsSchema,
  useRemoteSearch,
  type GenreUuid,
} from "@behindthemusictree/grow-core/genre-tree";
import { Combobox } from "@behindthemusictree/ui";
import { useDebouncedValue } from "@hooks/useDebouncedValue";
import { getGrowBackendBaseUrl } from "@lib/site-urls";
import { CurationItemSearchSchema, GenreAliasTargetsSchema, ITEM_ID_PATTERN } from "@schemas/api/curation";

type Props = {
  label: string;
  value: string;
  /** What the input shows first, e.g. the genre's name rather than its QID. */
  defaultText: string;
  onChange: (itemId: string, name?: string, uuid?: GenreUuid) => void;
  /** Tags umbrella genres and warns once one is picked; the pick is still allowed. */
  warnUmbrellas?: boolean;
  /**
   * What the text searches: the global genres, every known Wikidata item (pruned ones included), or the targets a
   * genre alias accepts. Only the last one refuses a typed id: it must be picked from the results, and editing the
   * text drops the current pick so that it cannot be saved unnoticed.
   */
  source?: "global" | "catalog" | "aliasTargets";
};

const GENRE_LIMIT = 25;

type Option = { key: string; name: string; itemId: string; uuid?: GenreUuid; isUmbrella: boolean; tree?: string };

const TREE_LABELS: Partial<Record<string, string>> = { global: "global", regional: "regional", local: "local" };

/** Finds a genre by name, or takes a QID / LOCAL:<slug> typed as is. */
export default function GenrePicker({
  label,
  value,
  defaultText,
  onChange,
  warnUmbrellas = false,
  source = "global",
}: Props) {
  const id = useId();
  const [text, setText] = useState(defaultText);
  const [open, setOpen] = useState(false);
  const [umbrellaPicked, setUmbrellaPicked] = useState(false);
  const { fetch } = useFetchWrapper(getGrowBackendBaseUrl);
  const search = useDebouncedValue(text.trim(), 250);
  const isItemId = ITEM_ID_PATTERN.test(search);
  const picksOnly = source === "aliasTargets";
  // The alias endpoint also finds a target by its exact id.
  const enabled = open && search.length >= 2 && (picksOnly || !isItemId);
  // Not useGenreRemoteSearch: grow-core 43 types its treeName as canonical | regional.
  const genres = useRemoteSearch(getGrowBackendBaseUrl, {
    queryKey: (q) => ["curationGenreSearch", q],
    endpoint: genreEndpoints.search(),
    params: (q) => ({ q, treeName: "global", limit: GENRE_LIMIT }),
    schema: GenreSearchResultsSchema,
    context: "GenrePicker",
    text: enabled && source === "global" ? text.trim() : "",
  });
  const items = useQueryWithParse({
    queryKey: ["curationItemPicker", search],
    queryFn: () => fetch("curation/items/", true, {}, { q: search }),
    schema: CurationItemSearchSchema,
    context: "GenrePicker",
    enabled: enabled && source === "catalog",
    // Keyed on typed text, like useRemoteSearch: a failed catalog search settles at once.
    retry: false,
  });
  const targets = useQueryWithParse({
    queryKey: ["curationAliasTargetPicker", search],
    queryFn: () => fetch("curation/genre-alias-targets/", true, {}, { q: search }),
    schema: GenreAliasTargetsSchema,
    context: "GenrePicker",
    enabled: enabled && picksOnly,
    retry: false,
  });
  const toOption = ({ id, label }: { id: string; label: string }): Option => ({
    key: id,
    name: label,
    itemId: id,
    isUmbrella: false,
  });
  // During the debounce, the catalog and alias queries still hold the previous text's results.
  const typed = text.trim();
  const current = search === typed;
  const debouncing =
    !current && open && source !== "global" && typed.length >= 2 && (picksOnly || !ITEM_ID_PATTERN.test(typed));
  const isFetching = genres.pending || debouncing || items.isFetching || targets.isFetching;
  const options: Option[] = {
    catalog: () => ((current && items.data?.results) || []).map(toOption),
    aliasTargets: () =>
      ((current && targets.data?.results) || []).map((target) => ({ ...toOption(target), tree: TREE_LABELS[target.tree] ?? target.tree })),
    global: () =>
      genres.results.flatMap((genre): Option[] =>
        genre.wikidataId === null
          ? []
          : [
              {
                key: genre.uuid,
                name: genre.name,
                itemId: genre.wikidataId,
                uuid: genre.uuid as GenreUuid,
                isUmbrella: genre.isUmbrella,
              },
            ],
      ),
  }[source]();

  const pick = (_groupKey: string, optionKey: string) => {
    const option = options.find((candidate) => candidate.key === optionKey);
    if (!option) return;
    setText(option.name);
    setUmbrellaPicked(warnUmbrellas && option.isUmbrella);
    setOpen(false);
    onChange(option.itemId, option.name, option.uuid);
  };

  return (
    <div className="relative flex flex-col gap-1">
      <label htmlFor={`${id}-input`} className="text-body font-medium text-gray-700">
        {label}
      </label>
      <Combobox
        inputId={`${id}-input`}
        describedBy={`${id}-qid`}
        listLabel={label}
        value={text}
        placeholder="Genre name, Q123 or LOCAL:slug"
        groups={[
          {
            key: "genres",
            options: options.map((option) => ({
              key: option.key,
              content: (
                <div className="flex justify-between gap-2">
                  <span>
                    {option.name}
                    {warnUmbrellas && option.isUmbrella && <span className="ml-2 text-caption text-yellow-900">umbrella</span>}
                  </span>
                  <span className="font-mono text-caption text-gray-500">
                    {option.tree ? `${option.itemId} · ${option.tree}` : option.itemId}
                  </span>
                </div>
              ),
            })),
          },
        ]}
        open={open}
        onValueChange={(next) => {
          setText(next);
          if (picksOnly) {
            if (value) onChange("", "");
          } else if (ITEM_ID_PATTERN.test(next.trim())) {
            setUmbrellaPicked(false);
            onChange(next.trim());
          }
        }}
        onOpenChange={setOpen}
        onPick={pick}
      />
      <p id={`${id}-qid`} className="font-mono text-caption text-gray-500">
        {value ? `QID: ${value}` : "No genre chosen"}
        {isFetching && " · searching…"}
      </p>
      {targets.isError && (
        <p role="alert" className="text-caption text-red-500">
          Search failed.
        </p>
      )}
      {umbrellaPicked && (
        <p role="status" className="text-caption text-yellow-900">
          Umbrella genre: the song will be assigned but will still need refining.
        </p>
      )}
    </div>
  );
}
