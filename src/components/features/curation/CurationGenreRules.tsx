"use client";

import { useState } from "react";
import Link from "next/link";
import { Button, Select } from "@behindthemusictree/ui";
import CurationEdgeEditor from "@components/features/curation/CurationEdgeEditor";
import CurationEdgeRows from "@components/features/curation/CurationEdgeRows";
import { CurationEntryRows } from "@components/features/curation/CurationEntries";
import CurationEntryEditor from "@components/features/curation/CurationEntryEditor";
import { curationListTitle } from "@lib/curationGroups";
import {
  curationColumnKind,
  isEditableCurationList,
  type CurationEdge,
  type CurationEntry,
  type CurationList,
  type CurationRow,
  type CurationRules,
} from "@schemas/api/curation";

type Props = { itemId: string; lists: CurationList[]; rules: CurationRules; appliedExportOn: string | null };

type Editing = { list: CurationList; entry?: CurationEntry; initialRow?: CurationRow };

/** The id column a new entry of `list` keys its genre by, if the list is keyed by a genre at all. */
function genreKeyColumn(list: CurationList) {
  return list.keyColumns.find((column) => curationColumnKind(list, column) === "item_id");
}

export default function CurationGenreRules({ itemId, lists, rules, appliedExportOn }: Props) {
  const { results, edges, labels } = rules;
  const [editing, setEditing] = useState<Editing | null>(null);
  const [editingEdge, setEditingEdge] = useState<CurationEdge | "new" | null>(null);
  const addable = lists.filter((list) => genreKeyColumn(list) && isEditableCurationList(list));
  const [addTo, setAddTo] = useState(addable[0]?.name ?? "");
  const sections = lists
    .map((list) => ({ list, entries: results.filter((entry) => entry.listName === list.name) }))
    .filter(({ entries }) => entries.length > 0);

  const add = () => {
    const list = addable.find((candidate) => candidate.name === addTo);
    if (!list) return;
    const column = genreKeyColumn(list)!;
    setEditing({ list, initialRow: { [column]: itemId } });
  };

  return (
    <div className="flex flex-col gap-6">
      {sections.length === 0 && edges.length === 0 && (
        <p className="text-gray-600">Aucune règle de curation ne concerne ce genre.</p>
      )}
      <section aria-labelledby="rules-edges" className="flex flex-col gap-2">
        <h2 id="rules-edges" className="text-heading">
          <Link href="/admin/curation/edges" className="underline">
            Arêtes de genres
          </Link>
        </h2>
        {edges.length > 0 && (
          <CurationEdgeRows
            edges={edges}
            labels={labels}
            showQid={false}
            appliedExportOn={appliedExportOn}
            onEdit={setEditingEdge}
          />
        )}
        <Button onClick={() => setEditingEdge("new")} className="self-start">
          Ajouter une arête
        </Button>
      </section>
      {sections.map(({ list, entries }) => (
        <section key={list.name} aria-labelledby={`rules-${list.name}`} className="flex flex-col gap-2">
          <h2 id={`rules-${list.name}`} className="text-heading">
            <Link href={`/admin/curation/${list.name}`} className="underline">
              {curationListTitle(list.name)}
            </Link>
          </h2>
          <CurationEntryRows
            list={list}
            results={entries}
            labels={labels}
            showQid={false}
            appliedExportOn={appliedExportOn}
            onEdit={(entry) => setEditing({ list, entry })}
          />
        </section>
      ))}
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-body font-medium text-gray-700">
          Ajouter une règle pour ce genre
          <Select
            value={addTo}
            onChange={(event) => setAddTo(event.target.value)}
          >
            {addable.map((list) => (
              <option key={list.name} value={list.name}>
                {curationListTitle(list.name)}
              </option>
            ))}
          </Select>
        </label>
        <Button onClick={add}>Ajouter</Button>
      </div>
      {editingEdge && (
        <CurationEdgeEditor
          edge={editingEdge === "new" ? undefined : editingEdge}
          itemId={itemId}
          labels={labels}
          onClose={() => setEditingEdge(null)}
        />
      )}
      {editing && (
        <CurationEntryEditor
          list={editing.list}
          entry={editing.entry}
          initialRow={editing.initialRow}
          labels={labels}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
