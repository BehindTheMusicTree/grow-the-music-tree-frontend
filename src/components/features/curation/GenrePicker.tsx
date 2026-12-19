"use client";

import { useId, useState } from "react";
import { useFetchWrapper, useQueryWithParse } from "@behindthemusictree/grow-core/transport";
import { zV1GenresSearchListResponse } from "@behindthemusictree/grow-api";
import {
  genreEndpoints,
  useRemoteSearch,
  type GenreUuid,
} from "@behindthemusictree/grow-core/genre-tree";
import { Combobox } from "@behindthemusictree/ui";
import { useDebouncedValue } from "@hooks/useDebouncedValue";
import { getGrowBackendBaseUrl } from "@lib/site-urls";
import { CurationItemSearchSchema, ITEM_ID_PATTERN } from "@schemas/api/curation";

type Props = {
  label: string;
  value: string;
  /** What the input shows first, e.g. the genre's name rather than its QID. */
  defaultText: string;
  onChange: (itemId: string, name?: string, uuid?: GenreUuid) => void;
  /** Tags umbrella genres and warns once one is picked; the pick is still allowed. */
  warnUmbrellas?: boolean;
  /** Searches every known Wikidata item, pruned ones included, instead of the global genres. */
  catalog?: boolean;
};

const GENRE_LIMIT = 25;

type Option = { key: string; name: string; itemId: string; uuid?: GenreUuid; isUmbrella: boolean };

/** Finds a global genre by name, or takes a QID / LOCAL:<slug> typed as is. */
export default function GenrePicker({
  label,
  value,
  defaultText,
  onChange,
  warnUmbrellas = false,
  catalog = false,
}: Props) {
  const id = useId();
  const [text, setText] = useState(defaultText);
  const [open, setOpen] = useState(false);
  const [umbrellaPicked, setUmbrellaPicked] = useState(false);
  const { fetch } = useFetchWrapper(getGrowBackendBaseUrl);
  const search = useDebouncedValue(text.trim(), 250);
  const isItemId = ITEM_ID_PATTERN.test(search);
  const enabled = open && search.length >= 2 && !isItemId;
  // Not useGenreRemoteSearch: grow-core 43 types its treeName as canonical | regional.
  const genres = useRemoteSearch(getGrowBackendBaseUrl, {
    queryKey: (q) => ["curationGenreSearch", q],
    endpoint: genreEndpoints.search(),
    params: (q) => ({ q, treeName: "global", limit: GENRE_LIMIT }),
    schema: zV1GenresSearchListResponse,
    context: "GenrePicker",
    text: enabled && !catalog ? text.trim() : "",
  });
  const items = useQueryWithParse({
    queryKey: ["curationItemPicker", search],
    queryFn: () => fetch("curation/items/", true, false, {}, { q: search }),
    schema: CurationItemSearchSchema,
    context: "GenrePicker",
    enabled: enabled && catalog,
    // Keyed on typed text, like useRemoteSearch: a failed catalog search settles at once.
    retry: false,
  });
  const isFetching = genres.pending || items.isFetching;
  const options: Option[] = catalog
    ? (items.data?.results ?? []).map((item) => ({
        key: item.id,
        name: item.label,
        itemId: item.id,
        isUmbrella: false,
      }))
    : genres.results.flatMap((genre): Option[] =>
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
      );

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
        placeholder="Nom du genre, Q123 ou LOCAL:slug"
        groups={[
          {
            key: "genres",
            options: options.map((option) => ({
              key: option.key,
              content: (
                <div className="flex justify-between gap-2">
                  <span>
                    {option.name}
                    {warnUmbrellas && option.isUmbrella && <span className="ml-2 text-caption text-yellow-900">parapluie</span>}
                  </span>
                  <span className="font-mono text-caption text-gray-500">{option.itemId}</span>
                </div>
              ),
            })),
          },
        ]}
        open={open}
        onValueChange={(next) => {
          setText(next);
          if (ITEM_ID_PATTERN.test(next.trim())) {
            setUmbrellaPicked(false);
            onChange(next.trim());
          }
        }}
        onOpenChange={setOpen}
        onPick={pick}
      />
      <p id={`${id}-qid`} className="font-mono text-caption text-gray-500">
        {value ? `QID : ${value}` : "Aucun genre choisi"}
        {isFetching && " · recherche…"}
      </p>
      {umbrellaPicked && (
        <p role="status" className="text-caption text-yellow-900">
          Genre parapluie : la chanson sera affectée mais restera à affiner.
        </p>
      )}
    </div>
  );
}
