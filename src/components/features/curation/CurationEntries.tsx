"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { z } from "zod";
import { Button, Checkbox, Input, Pagination, Select } from "@behindthemusictree/ui";
import { useCancelGenreCreation } from "@behindthemusictree/grow-core/genre-tree";
import { ClientError, useFetchWrapper, useValidatedMutation } from "@behindthemusictree/grow-core/transport";
import CurationEntryEditor from "@components/features/curation/CurationEntryEditor";
import { isPendingCurationEntry } from "@components/features/curation/CurationStatus";
import GenreRef from "@components/features/curation/GenreRef";
import { useDebouncedValue } from "@hooks/useDebouncedValue";
import { curationColumnTitle } from "@lib/curationColumns";
import { getGrowBackendBaseUrl } from "@lib/site-urls";
import {
  curationColumnKind,
  curationValueText,
  isEditableCurationList,
  toCurationRow,
  type CurationEntriesPage,
  type CurationEntry,
  type CurationList,
  type CurationOrdering,
} from "@schemas/api/curation";

type Props = {
  list: CurationList;
  entries: CurationEntriesPage;
  q: string;
  ordering: CurationOrdering;
  showQid: boolean;
  appliedExportOn: string | null;
  /** Entry to open in the editor on load, which may not be on the current page. */
  editedEntry?: CurationEntry | null;
  editedEntryMissing?: boolean;
};

function isEditableEntry(list: CurationList, entry: CurationEntry) {
  return isEditableCurationList(list) && toCurationRow(list, entry.row) !== null;
}

function useUpdateQuery() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  return (changes: Record<string, string | null>, navigate: "push" | "replace" = "replace") => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    const query = params.toString();
    router[navigate](query ? `${pathname}?${query}` : pathname);
  };
}

function Cell({
  list,
  column,
  entry,
  labels,
  showQid,
}: {
  list: CurationList;
  column: string;
  entry: CurationEntry;
  labels: Record<string, string>;
  showQid: boolean;
}) {
  const value = entry.row[column];
  const kind = curationColumnKind(list, column);
  if (kind === "bool" && typeof value === "boolean") return value ? "Oui" : "Non";
  if (kind === "item_id" && typeof value === "string" && value) {
    return <GenreRef id={value} label={labels[value]} showQid={showQid} />;
  }
  return curationValueText(value);
}

function entryName(list: CurationList, entry: CurationEntry, labels: Record<string, string>) {
  return list.keyColumns
    .map((column) => {
      const value = curationValueText(entry.row[column]);
      return labels[value] || value;
    })
    .join(" / ");
}

// A region node has a LOCAL id too, but is not a declared genre.
function isPendingGenreCreation(list: CurationList, entry: CurationEntry, appliedExportOn: string | null) {
  const itemId = entry.row.item_id;
  return (
    list.name === "genre_additions" &&
    typeof itemId === "string" &&
    itemId.startsWith("LOCAL:") &&
    !itemId.startsWith("LOCAL:region-") &&
    entry.row.is_overview !== true &&
    // Not `updatedOn`: an imported genre stays imported after its entry is edited.
    (appliedExportOn === null || Date.parse(entry.createdOn) > Date.parse(appliedExportOn))
  );
}

function EntryActions({
  list,
  entry,
  labels,
  appliedExportOn,
  onEdit,
}: {
  list: CurationList;
  entry: CurationEntry;
  labels: Record<string, string>;
  appliedExportOn: string | null;
  onEdit: () => void;
}) {
  const router = useRouter();
  const { fetch } = useFetchWrapper(getGrowBackendBaseUrl);
  const name = entryName(list, entry, labels);
  const editable = isEditableEntry(list, entry);
  const pending = isPendingCurationEntry(entry, appliedExportOn);
  const creation = isPendingGenreCreation(list, entry, appliedExportOn);
  const cancel = useCancelGenreCreation("reference", getGrowBackendBaseUrl);
  const remove = useValidatedMutation({
    inputSchema: z.null(),
    outputSchema: z.null(),
    meta: { blocking: false },
    mutationFn: () => fetch(`curation/${list.name}/entries/${entry.uuid}/`, true, { method: "DELETE" }),
    onSuccess: () => router.refresh(),
  });

  const cancelCreation = () => {
    if (!window.confirm(`Annuler la création de ${name} ?`)) return;
    cancel.mutate({ itemId: String(entry.row.item_id) }, { onSuccess: () => router.refresh() });
  };

  return (
    <div className="flex flex-col gap-1">
      {pending && (
        <span
          title="Modifiée depuis le dernier run du pipeline"
          className="self-start px-2 py-0.5 text-caption font-medium text-yellow-900 bg-yellow-100 rounded-full"
        >
          En attente
        </span>
      )}
      <div className="flex gap-2">
        <Button onClick={onEdit} disabled={!editable || remove.isPending || cancel.isPending} aria-label={`Modifier ${name}`}>
          Modifier
        </Button>
        {creation ? (
          <Button
            variant="secondary"
            onClick={cancelCreation}
            pending={cancel.isPending}
            aria-label={`Annuler la création de ${name}`}
          >
            Annuler la création
          </Button>
        ) : (
          <Button
            variant="secondary"
            onClick={() => window.confirm(`Supprimer ${name} ?`) && remove.mutate(null)}
            pending={remove.isPending}
            aria-label={`Supprimer ${name}`}
          >
            Supprimer
          </Button>
        )}
        <Link
          href={`/admin/curation/history?${new URLSearchParams({ list: list.name, entry: entry.uuid })}`}
          aria-label={`Historique de ${name}`}
          className="self-center text-body underline"
        >
          Historique
        </Link>
      </div>
      {remove.formErrors.map((error, index) => (
        <p key={index} role="alert" className="text-red-500">
          {error.message}
        </p>
      ))}
      {cancel.error && (
        <p role="alert" className="text-red-500">
          {(cancel.error instanceof ClientError && cancel.error.detail) || cancel.error.message}
        </p>
      )}
    </div>
  );
}

function Toolbar({
  q,
  ordering,
  showQid,
  canAdd,
  onAdd,
}: Pick<Props, "q" | "ordering" | "showQid"> & { canAdd: boolean; onAdd: () => void }) {
  const updateQuery = useUpdateQuery();
  const [text, setText] = useState(q);
  const search = useDebouncedValue(text.trim(), 300);

  useEffect(() => {
    if (search !== q) updateQuery({ q: search, page: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a settled search should navigate, not a new router identity
  }, [search]);

  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col flex-1 min-w-48 gap-1 text-body font-medium text-gray-700">
        Rechercher
        <Input
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Genre, QID, raison…"
        />
      </label>
      <label className="flex flex-col gap-1 text-body font-medium text-gray-700">
        Trier par
        <Select
          value={ordering}
          onChange={(event) =>
            updateQuery({ ordering: event.target.value === "key" ? null : event.target.value, page: null })
          }
        >
          <option value="key">Clé</option>
          <option value="-updated_on">Dernière modification</option>
        </Select>
      </label>
      <label className="flex items-center gap-2 py-2 text-body">
        <Checkbox checked={showQid} onChange={(event) => updateQuery({ qid: event.target.checked ? "1" : null })} />
        Afficher les QID
      </label>
      <Button onClick={onAdd} disabled={!canAdd}>
        Ajouter
      </Button>
    </div>
  );
}

export function CurationEntryRows({
  list,
  results,
  labels,
  showQid,
  appliedExportOn,
  onEdit,
}: {
  list: CurationList;
  results: CurationEntry[];
  labels: Record<string, string>;
  showQid: boolean;
  appliedExportOn: string | null;
  onEdit: (entry: CurationEntry) => void;
}) {
  const columns = list.columns;
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-left">
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column} className="p-2 text-body font-medium text-gray-600">
                  {curationColumnTitle(column)}
                </th>
              ))}
              <th className="p-2">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {results.map((entry) => (
              <tr key={entry.uuid} className="align-top border-t">
                {columns.map((column) => (
                  <td key={column} className="p-2">
                    <Cell list={list} column={column} entry={entry} labels={labels} showQid={showQid} />
                  </td>
                ))}
                <td className="p-2">
                  <EntryActions
                    list={list}
                    entry={entry}
                    labels={labels}
                    appliedExportOn={appliedExportOn}
                    onEdit={() => onEdit(entry)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-col gap-3 md:hidden">
        {results.map((entry) => (
          <li key={entry.uuid}>
            <article className="flex flex-col gap-3 p-3 border rounded-lg">
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                {columns.map((column) => (
                  <div key={column} className="contents">
                    <dt className="text-body text-gray-600">{curationColumnTitle(column)}</dt>
                    <dd className="break-words">
                      <Cell list={list} column={column} entry={entry} labels={labels} showQid={showQid} />
                    </dd>
                  </div>
                ))}
              </dl>
              <EntryActions
                list={list}
                entry={entry}
                labels={labels}
                appliedExportOn={appliedExportOn}
                onEdit={() => onEdit(entry)}
              />
            </article>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function CurationEntries({
  list,
  entries,
  q,
  ordering,
  showQid,
  appliedExportOn,
  editedEntry,
  editedEntryMissing,
}: Props) {
  const updateQuery = useUpdateQuery();
  const searchParams = useSearchParams();
  const [editing, setEditing] = useState<CurationEntry | "new" | null>(null);
  const [openedUuid, setOpenedUuid] = useState<string>();
  const { labels, results } = entries;

  // Not a `key` on this component: dropping the parameter would remount it and lose what was typed meanwhile.
  if (editedEntry?.uuid !== openedUuid) {
    setOpenedUuid(editedEntry?.uuid);
    if (editedEntry && isEditableEntry(list, editedEntry)) setEditing(editedEntry);
  }

  const closeEditor = () => {
    setEditing(null);
    if (searchParams.has("edit")) updateQuery({ edit: null });
  };

  return (
    <div className="flex flex-col gap-4">
      <Toolbar
        q={q}
        ordering={ordering}
        showQid={showQid}
        canAdd={isEditableCurationList(list)}
        onAdd={() => setEditing("new")}
      />
      <p className="text-body text-gray-600">
        {entries.overallTotal} entrée{entries.overallTotal > 1 ? "s" : ""}
        {q && ` pour « ${q} »`}
      </p>
      {editedEntryMissing && (
        <p role="alert" className="text-red-500">
          Cette entrée n&apos;existe plus.
        </p>
      )}
      {results.length > 0 && (
        <CurationEntryRows
          list={list}
          results={results}
          labels={labels}
          showQid={showQid}
          appliedExportOn={appliedExportOn}
          onEdit={setEditing}
        />
      )}
      <Pagination
        currentPage={entries.page}
        totalPages={entries.totalPages}
        onPageChange={(page) => updateQuery({ page: page > 1 ? String(page) : null }, "push")}
      />
      {editing && (
        <CurationEntryEditor
          list={list}
          entry={editing === "new" ? undefined : editing}
          labels={labels}
          onClose={closeEditor}
        />
      )}
    </div>
  );
}
