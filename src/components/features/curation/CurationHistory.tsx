import Link from "next/link";
import GenreRef from "@components/features/curation/GenreRef";
import { curationColumnTitle } from "@lib/curationColumns";
import { curationListTitle, renamedCurationList } from "@lib/curationGroups";
import {
  CurationSnapshotSchema,
  curationColumnKind,
  EDGE_ACTIONS,
  EDGE_RELATIONS,
  isEdgeAction,
  isEdgeRelation,
  type CurationHistoryItem,
  type CurationList,
} from "@schemas/api/curation";

type Snapshot = Record<string, string | boolean | null>;

/** `parent_item_id` and the former labels only occur in history recorded before edges were typed. */
const EDGE_GENRE_COLUMNS = ["item_id", "target_item_id", "parent_item_id"];
/** Genre columns of retired lists and former edges: the current list no longer declares their kind. */
const FORMER_GENRE_COLUMNS = [
  "parent_id",
  "parent_item_id",
  "child_item_id",
  "origin_item_id",
  "expression_item_id",
  "style_item_id",
];
const FORMER_EDGE_RELATIONS: Partial<Record<string, string>> = {
  canonical_parent: "Canonical parent",
  regional_genre_parent: "Regional parent",
  regional_overview: "Regional overview",
  secondary_parent: "Secondary parent",
};
const FORMER_EDGE_ACTIONS: Partial<Record<string, string>> = { add: "Add", remove: "Remove" };

const ACTION_LABELS: Partial<Record<string, string>> = {
  created: "Added",
  parent_changed: "Parent changed",
  renamed: "Renamed",
  side_changed: "Side changed",
  excluded: "Excluded",
  genre_changed: "Genre changed",
  updated: "Updated",
  deleted: "Deleted",
  name_conflict_resolved: "Name conflict resolved",
  root_accepted: "Root accepted",
};

const DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Paris",
});

/** Null when the value is not a row snapshot: only the item holding it is degraded. */
function parseSnapshot(value: string | null | undefined): Snapshot | null {
  if (value === null || value === undefined) return {};
  try {
    return CurationSnapshotSchema.safeParse(JSON.parse(value)).data ?? null;
  } catch {
    return null;
  }
}

type Context = { lists: CurationList[]; labels: Record<string, string> };

const currentListName = (name: string) => renamedCurationList(name) ?? name;

function findList(lists: CurationList[], name: Snapshot[string] | undefined) {
  if (typeof name !== "string") return undefined;
  return lists.find((candidate) => candidate.name === currentListName(name));
}

function Value({ column, snapshot, lists, labels }: Context & { column: string; snapshot: Snapshot }) {
  const value = snapshot[column];
  const list = findList(lists, snapshot.list_name);
  const isEdge = typeof snapshot.relation === "string";
  const isFormerGenreColumn = FORMER_GENRE_COLUMNS.includes(column) && !list?.columns.includes(column);
  const kind =
    isFormerGenreColumn || (isEdge && EDGE_GENRE_COLUMNS.includes(column))
      ? "item_id"
      : isEdge && column === "exclude_other_parents" && value !== null
        ? "bool"
        : list
          ? curationColumnKind(list, column)
          : "text";
  if (kind === "bool" || typeof value === "boolean") return value === true || value === "true" ? "Yes" : "No";
  if (kind === "item_id" && typeof value === "string" && value) {
    return <GenreRef id={value} label={labels[value]} showQid />;
  }
  if (column === "relation" && typeof value === "string") {
    return isEdgeRelation(value) ? EDGE_RELATIONS[value] : (FORMER_EDGE_RELATIONS[value] ?? value);
  }
  if (column === "action" && typeof value === "string") {
    if (isEdgeAction(value)) return EDGE_ACTIONS[value];
    if (isEdge) return FORMER_EDGE_ACTIONS[value] ?? value;
  }
  return value || "—";
}

const showsDiff = ({ action, oldValue }: CurationHistoryItem) =>
  action === "updated" || (Boolean(oldValue) && (action.endsWith("_changed") || action === "renamed"));

function changedColumns(item: CurationHistoryItem, before: Snapshot, after: Snapshot) {
  const differs = (column: string) => String(before[column] ?? "") !== String(after[column] ?? "");
  // The header already names the relation, unless the edit changed it.
  const columns = Array.from(new Set([...Object.keys(before), ...Object.keys(after)])).filter(
    (column) =>
      column !== "list_name" &&
      column !== "decision_id" &&
      (column !== "relation" || (showsDiff(item) && differs(column))),
  );
  return showsDiff(item) ? columns.filter(differs) : columns;
}

function Subject({ snapshot, lists }: { snapshot: Snapshot; lists: CurationList[] }) {
  const { relation, list_name: listName } = snapshot;
  if (typeof relation === "string") {
    if (!isEdgeRelation(relation)) return FORMER_EDGE_RELATIONS[relation] ?? relation;
    return (
      <Link href={`/admin/curation/edges?relation=${relation}`} className="underline">
        {EDGE_RELATIONS[relation]}
      </Link>
    );
  }
  if (typeof listName !== "string") return "unknown list";
  const title = curationListTitle(currentListName(listName));
  const list = findList(lists, listName);
  if (!list) return title;
  return (
    <Link href={`/admin/curation/${list.name}`} className="underline">
      {title}
    </Link>
  );
}

function HistoryItem({ item, lists, labels }: Context & { item: CurationHistoryItem }) {
  const parsedBefore = parseSnapshot(item.oldValue);
  const parsedAfter = parseSnapshot(item.newValue);
  const unreadable = parsedBefore === null || parsedAfter === null;
  const before = parsedBefore ?? {};
  const after = parsedAfter ?? {};
  const shown = item.action === "deleted" ? before : after;

  return (
    <article className="flex flex-col gap-2 p-3 border rounded-lg">
      <p className="flex flex-wrap gap-x-2 text-body text-gray-600">
        <time dateTime={item.createdOn}>{DATE_FORMAT.format(new Date(item.createdOn))}</time>
        <span>· {item.actorPseudo ?? "pipeline"}</span>
        <span className="font-medium text-gray-900">· {ACTION_LABELS[item.action] ?? item.action}</span>
        <span>
          · <Subject snapshot={{ ...before, ...after }} lists={lists} />
        </span>
      </p>
      {unreadable && (
        <p className="text-body text-gray-600">Details unreadable for this version of the interface.</p>
      )}
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {(unreadable ? [] : changedColumns(item, before, after)).map((column) => (
          <div key={column} className="contents">
            <dt className="text-body text-gray-600">{curationColumnTitle(column)}</dt>
            <dd className="flex flex-wrap items-center gap-2 break-words">
              {showsDiff(item) ? (
                <>
                  <del className="text-gray-500">
                    <Value column={column} snapshot={before} lists={lists} labels={labels} />
                  </del>
                  <span aria-hidden>→</span>
                  <ins className="no-underline">
                    <Value column={column} snapshot={after} lists={lists} labels={labels} />
                  </ins>
                </>
              ) : (
                <Value column={column} snapshot={shown} lists={lists} labels={labels} />
              )}
            </dd>
          </div>
        ))}
      </dl>
    </article>
  );
}

export default function CurationHistory({ items, lists, labels }: Context & { items: CurationHistoryItem[] }) {
  if (items.length === 0) return <p className="text-gray-600">No change recorded.</p>;
  return (
    <ol className="flex flex-col gap-3">
      {items.map((item) => (
        <li key={item.uuid}>
          <HistoryItem item={item} lists={lists} labels={labels} />
        </li>
      ))}
    </ol>
  );
}
