import Link from "next/link";
import GenreRef from "@components/features/curation/GenreRef";
import { curationColumnTitle } from "@lib/curationColumns";
import { curationListTitle } from "@lib/curationGroups";
import {
  CurationReviewEvidenceSchema,
  type CurationReviewEvidence,
  type CurationReviewItem,
} from "@schemas/api/curation";

const REASONS: Partial<Record<string, { label: string; explanation: string }>> = {
  redirect_conflict: {
    label: "Conflicting merge",
    explanation: "The item was merged on Wikidata into an item already in the list.",
  },
  redirect_self_edge: {
    label: "Self-referencing merge",
    explanation: "Merged into the item that carries the rule itself (self-referencing rule).",
  },
  missing: { label: "Deleted on Wikidata", explanation: "The item no longer exists on Wikidata." },
  not_in_tree: {
    label: "Outside the tree",
    explanation: "The item no longer meets the criterion to belong to the tree.",
  },
  invalid_rule: { label: "Invalid rule", explanation: "The rule contradicts Wikidata: the pipeline ignored it." },
  unreached_genre: {
    label: "Unattached genre",
    explanation:
      "Regional genre with no path to a \"music of <place>\" overview or to a global root: add a classification edge, accept it as a root or prune it.",
  },
  synthetic_overview_superseded: {
    label: "Replaceable generated overview",
    explanation: "Wikidata now has an overview for this region: choose a resolution.",
  },
  synthetic_overview_orphaned: {
    label: "Orphaned generated overview",
    explanation: "The region of this generated overview no longer has any genre.",
  },
  synthetic_overview_renamed: {
    label: "Renamed generated overview",
    explanation: "The generated overview is kept under its former name.",
  },
  overview_name_ambiguous: {
    label: "Ambiguous overview name",
    explanation:
      "Several overviews share the same name with no distinct qualifier: choose a label in label_overrides.",
  },
  genre_not_in_graph: {
    label: "Genre missing from the graph",
    explanation: "Genre kept by the import although missing from the reference graph.",
  },
  classification_cardinality: {
    label: "Several global parents",
    explanation: "The genre has more classification parents than allowed.",
  },
  alias_target_missing: { label: "Missing alias target", explanation: "The genre targeted by the alias does not exist." },
  alias_target_ineligible: {
    label: "Ineligible alias target",
    explanation: "The genre targeted by the alias cannot receive one.",
  },
  alias_source_auto_resolved: {
    label: "Alias no longer needed",
    explanation: "The source name of the alias is now recognized automatically.",
  },
};

const UNKNOWN_EXPLANATION = "Reason unknown to this version of the interface.";

const EDGE_LIST = "genre_edges";
const ALIAS_LIST = "genre_alias";

const DATE_FORMAT = new Intl.DateTimeFormat("en-GB", { dateStyle: "short", timeZone: "Europe/Paris" });

const WIKIDATA_URL = "https://www.wikidata.org/wiki/";

function joinLabels(items: NonNullable<CurationReviewEvidence["instanceOf"]>) {
  return items.map(({ id, label }) => `“${label ?? id}”`).join(", ");
}

const MUSIC_GENRE_QID = "Q188451";

function explain({
  reason,
  target,
  evidence,
}: Pick<CurationReviewItem, "reason" | "target"> & { evidence: CurationReviewEvidence | null }) {
  const fallback = REASONS[reason]?.explanation ?? UNKNOWN_EXPLANATION;
  if (!evidence || reason === "redirect_self_edge") return fallback;
  if (reason === "overview_name_ambiguous") {
    const { name, members } = evidence;
    return name && members && members.length > 1
      ? `The overviews “${name}” (${members.length}) share the same name with no distinct qualifier: choose a label in label_overrides.`
      : fallback;
  }
  const { modified, instanceOf, subclassOf, hasIndigenousTo, conflictList, detail } = evidence;
  if (reason === "redirect_conflict") {
    return conflictList
      ? `Merged into an item already in the list ${curationListTitle(conflictList)}.`
      : fallback;
  }
  if (reason === "missing") return fallback;
  if (reason !== "not_in_tree") return detail ?? fallback;
  const redirected = Boolean(target);
  const lead = redirected ? `Merged into “${evidence.label ?? target}”, which ` : "";
  if (hasIndigenousTo !== false && instanceOf?.some(({ id }) => id === MUSIC_GENRE_QID))
    return `${lead}${redirected ? "is still" : "Still"} a music genre on Wikidata: missing from the tree at the last run (recent change or statement rank)`;
  const lost =
    hasIndigenousTo === false
      ? redirected
        ? "no longer has an “indigenous to” (P2341)"
        : "No more “indigenous to” (P2341)"
      : redirected
        ? "is no longer an instance of “music genre”"
        : "No longer an instance of “music genre”";
  const sentences = [`${lead}${lost}`];
  if (modified)
    sentences[0] += ` (${redirected ? "target modified" : "modified"} on ${DATE_FORMAT.format(new Date(modified))})`;
  sentences[0] += ".";
  const now = [
    instanceOf?.length && `instance of ${joinLabels(instanceOf)}`,
    subclassOf?.length && `subclass of ${joinLabels(subclassOf)}`,
  ].filter(Boolean);
  if (now.length) sentences.push(`Today: ${now.join(", ")}.`);
  return sentences.join(" ");
}

function Rule({ list, rowKey, column }: { list: string | null; rowKey: string | null; column: string }) {
  // An edge rule is keyed by its decision id, which names no genre.
  if (list === EDGE_LIST || rowKey === null) return curationColumnTitle(column);
  // An alias rule is keyed by its MusicBrainz tag, not by a genre id.
  if (list === ALIAS_LIST) return `Target of “${rowKey}”`;
  const owner = <GenreRef id={rowKey} showQid={false} />;
  if (column === "parent_item_id" || column === "parent_id")
    return <span className="flex gap-1">Parent of {owner}</span>;
  if (column === "overview_item_id") return <span className="flex gap-1">Overview of {owner}</span>;
  return (
    <span className="flex gap-1">
      {curationColumnTitle(column)} of {owner}
    </span>
  );
}

function listHref(list: string, itemId: string, entryUuid: string | undefined) {
  if (list === EDGE_LIST) return `/admin/curation/edges?${new URLSearchParams({ q: itemId })}`;
  const path = `/admin/curation/${encodeURIComponent(list)}`;
  return list === ALIAS_LIST && entryUuid ? `${path}?${new URLSearchParams({ edit: entryUuid })}` : path;
}

function ListLink({ list, itemId, entryUuid }: { list: string | null; itemId: string; entryUuid?: string }) {
  if (!list) return "—";
  return (
    <Link href={listHref(list, itemId, entryUuid)} className="underline">
      {list}
    </Link>
  );
}

// `any` counts each song once: it is not the sum of the three.
function Exposure({ recording, releaseGroup, artist, any }: NonNullable<CurationReviewEvidence["exposure"]>) {
  return (
    <p className="text-body text-gray-600">
      {any} song{any === 1 ? "" : "s"} (recording: {recording}, album: {releaseGroup}, artist: {artist})
    </p>
  );
}

function ItemLinks({ itemId, label }: { itemId: string; label?: string }) {
  return (
    <>
      <GenreRef id={itemId} label={label} showQid={false} />
      {itemId.startsWith("Q") && (
        <span className="flex gap-2 text-caption">
          <a
            href={`${WIKIDATA_URL}${itemId}`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${itemId} on Wikidata`}
            className="underline"
          >
            Wikidata
          </a>
          <a
            href={`${WIKIDATA_URL}${itemId}?action=history`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`History of ${itemId} on Wikidata`}
            className="underline"
          >
            History
          </a>
        </span>
      )}
    </>
  );
}

export default function CurationReviewList({ items }: { items: CurationReviewItem[] }) {
  return (
    <table className="text-left">
      <thead>
        <tr>
          <th className="pr-4">List</th>
          <th className="pr-4">QID</th>
          <th className="pr-4">Reason</th>
          <th className="pr-4">Rule</th>
          <th>Target</th>
        </tr>
      </thead>
      <tbody>
        {items.map(({ ruleId, list, key, column, itemId, reason, target, evidence: rawEvidence }, index) => {
          const evidence = rawEvidence ? (CurationReviewEvidenceSchema.safeParse(rawEvidence).data ?? null) : null;
          return (
            <tr key={`${ruleId}|${list}|${key}|${column}|${itemId}|${reason}|${index}`}>
              <td className="pr-4">
                <ListLink list={list} itemId={itemId} entryUuid={evidence?.entryUuid} />
              </td>
              <td className="pr-4">
                {itemId ? (
                  <ItemLinks itemId={itemId} label={target ? undefined : (evidence?.label ?? evidence?.name)} />
                ) : (
                  // A genre kept outside the graph may have no QID: only its name identifies it.
                  (evidence?.name ?? "—")
                )}
              </td>
              <td className="pr-4">
                <p>{REASONS[reason]?.label ?? reason}</p>
                <p className="text-body text-gray-600">{explain({ reason, target, evidence })}</p>
                {evidence?.exposure && <Exposure {...evidence.exposure} />}
              </td>
              <td className="pr-4">{column !== "item_id" && <Rule list={list} rowKey={key} column={column} />}</td>
              <td>{target && <GenreRef id={target} label={evidence?.label} showQid={false} />}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
