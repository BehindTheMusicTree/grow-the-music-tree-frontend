"use client";

import { Checkbox, Input, Select, Textarea } from "@behindthemusictree/ui";
import { useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { BasePopup } from "@behindthemusictree/grow-ui/popup";
import { useFetchWrapper, useValidatedMutation } from "@behindthemusictree/grow-core/transport";
import EntityPicker from "@components/features/curation/EntityPicker";
import GenrePicker from "@components/features/curation/GenrePicker";
import { BANNER_HEIGHT } from "@lib/constants/layout";
import { curationColumnTitle } from "@lib/curationColumns";
import { getGrowBackendBaseUrl } from "@lib/site-urls";
import {
  CurationEntrySchema,
  buildCurationRowSchema,
  toCurationRow,
  type CurationEntry,
  type CurationList,
  type CurationRow,
} from "@schemas/api/curation";

type Props = {
  list: CurationList;
  /** Absent when adding an entry. */
  entry?: CurationEntry;
  /** Prefills a new entry, e.g. with the genre it is added for. */
  initialRow?: CurationRow;
  labels: Record<string, string>;
  onClose: () => void;
};

export default function CurationEntryEditor({ list, entry, initialRow, labels, onClose }: Props) {
  const id = useId();
  const router = useRouter();
  const { fetch } = useFetchWrapper(getGrowBackendBaseUrl);
  // Never null here: editing is disabled for the rows `toCurationRow` cannot read.
  const [row, setRow] = useState<CurationRow>(() => toCurationRow(list, entry?.row ?? initialRow ?? {})!);
  const inputSchema = useMemo(() => z.object({ row: buildCurationRowSchema(list) }), [list]);
  const path = entry ? `curation/${list.name}/entries/${entry.uuid}/` : `curation/${list.name}/entries/`;
  const { mutate, formErrors, isPending } = useValidatedMutation({
    inputSchema,
    outputSchema: CurationEntrySchema,
    meta: { blocking: false },
    mutationFn: (data) => fetch(path, true, { method: entry ? "PATCH" : "POST", body: JSON.stringify(data) }),
    onSuccess: () => {
      router.refresh();
      onClose();
    },
  });

  const submit = () => {
    if (isPending) return;
    mutate({ row });
  };
  const isAliasList = list.name === "genre_alias";
  // The hidden label's error only repeats the target's.
  const errors = formErrors.filter((error) => !(isAliasList && error.field === "row.wikidata_genre_name"));
  const set = (column: string, value: string) => setRow((current) => ({ ...current, [column]: value }));

  return (
    <BasePopup
      title={entry ? "Modifier l'entrée" : "Ajouter une entrée"}
      topOffset={BANNER_HEIGHT}
      isDismissable
      showOkButton
      showCancelButton
      okButtonText="Enregistrer"
      cancelButtonText="Annuler"
      okButtonPending={isPending}
      onOk={submit}
      onCancel={onClose}
      onClose={onClose}
      className="w-full h-full overflow-y-auto max-md:rounded-none md:w-[40rem] md:h-auto md:max-h-[85vh]"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className="flex flex-col gap-4"
      >
        {list.columnSpecs.map(({ name: column, kind, optional, choices }) => {
          const title = curationColumnTitle(column);
          // The API overwrites the label with the picked target's: it is filled from the pick, never typed.
          if (isAliasList && column === "wikidata_genre_name") return null;
          if (isAliasList && column === "target_item_id") {
            return (
              <GenrePicker
                key={column}
                label={title}
                value={row[column]}
                defaultText={labels[row[column]] || row.wikidata_genre_name || row[column]}
                onChange={(itemId, name) =>
                  setRow((current) => ({ ...current, [column]: itemId, wikidata_genre_name: name! }))
                }
                source="aliasTargets"
              />
            );
          }
          if (kind === "item_id") {
            return (
              <GenrePicker
                key={column}
                label={title}
                value={row[column]}
                defaultText={labels[row[column]] || row[column]}
                onChange={(itemId) => set(column, itemId)}
                source="catalog"
              />
            );
          }
          if (kind === "entity_id") {
            return (
              <EntityPicker
                key={column}
                label={title}
                value={row[column]}
                onChange={(entityId) => set(column, entityId)}
              />
            );
          }
          if (kind === "bool") {
            // Grow refuses new manual regional overviews; stored ones keep the flag.
            const isLegacyOnly = list.name === "genre_additions" && column === "is_overview";
            if (isLegacyOnly && !(entry && row[column] === "true")) return null;
            return (
              <label key={column} className="flex items-center gap-2 text-body font-medium text-gray-700">
                <Checkbox
                  checked={row[column] === "true"}
                  disabled={isLegacyOnly}
                  onChange={(event) => set(column, event.target.checked ? "true" : "")}
                />
                {title}
              </label>
            );
          }
          const fieldProps = {
            id: `${id}-${column}`,
            value: row[column],
          };
          return (
            <div key={column} className="flex flex-col gap-1">
              <label htmlFor={`${id}-${column}`} className="text-body font-medium text-gray-700">
                {title}
              </label>
              {choices ? (
                <Select {...fieldProps} onChange={(event) => set(column, event.target.value)}>
                  <option value="">{optional ? "Aucun" : "Choisir…"}</option>
                  {choices.map((choice) => (
                    <option key={choice} value={choice}>
                      {choice}
                    </option>
                  ))}
                </Select>
              ) : column === "reason" ? (
                <Textarea {...fieldProps} onChange={(event) => set(column, event.target.value)} />
              ) : (
                <Input {...fieldProps} onChange={(event) => set(column, event.target.value)} />
              )}
            </div>
          );
        })}
        {errors.length > 0 && (
          <div role="alert" className="flex flex-col gap-1 text-red-500">
            {errors.map((error, index) => (
              <p key={index}>
                {error.field.startsWith("row.") ? `${curationColumnTitle(error.field.slice(4))} : ` : ""}
                {error.message}
              </p>
            ))}
          </div>
        )}
        <button type="submit" hidden />
      </form>
    </BasePopup>
  );
}
