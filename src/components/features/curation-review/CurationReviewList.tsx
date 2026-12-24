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
    label: "Fusion en conflit",
    explanation: "L'élément a été fusionné sur Wikidata vers un élément déjà présent dans la liste.",
  },
  redirect_self_edge: {
    label: "Fusion auto-référente",
    explanation: "Fusionné vers l'élément porteur de la règle lui-même (règle auto-référente).",
  },
  missing: { label: "Supprimé sur Wikidata", explanation: "L'élément n'existe plus sur Wikidata." },
  not_in_tree: {
    label: "Hors de l'arbre",
    explanation: "L'élément ne répond plus au critère d'appartenance à l'arbre.",
  },
  invalid_rule: { label: "Règle invalide", explanation: "La règle contredit Wikidata : le pipeline l'a ignorée." },
  unreached_genre: {
    label: "Genre non rattaché",
    explanation:
      "Genre régional sans chemin vers une vue « musique de <lieu> » ni vers une racine globale : ajouter une arête de classification, l'accepter comme racine ou l'élaguer.",
  },
  synthetic_overview_superseded: {
    label: "Vue générée remplaçable",
    explanation: "Wikidata a désormais une vue pour cette région : choisir une résolution.",
  },
  synthetic_overview_orphaned: {
    label: "Vue générée orpheline",
    explanation: "La région de cette vue générée n'a plus aucun genre.",
  },
  synthetic_overview_renamed: {
    label: "Vue générée renommée",
    explanation: "La vue générée est conservée sous son ancien nom.",
  },
  overview_name_ambiguous: {
    label: "Nom de vue ambigu",
    explanation:
      "Plusieurs vues portent le même nom sans qualificatif distinct : choisir un libellé dans label_overrides.",
  },
  genre_not_in_graph: {
    label: "Genre absent du graphe",
    explanation: "Genre conservé par l'import bien qu'absent du graphe de référence.",
  },
  classification_cardinality: {
    label: "Plusieurs parents globaux",
    explanation: "Le genre a plus de parents de classification que permis.",
  },
  alias_target_missing: { label: "Cible d'alias absente", explanation: "Le genre visé par l'alias n'existe pas." },
  alias_target_ineligible: {
    label: "Cible d'alias inéligible",
    explanation: "Le genre visé par l'alias ne peut pas en recevoir.",
  },
  alias_source_auto_resolved: {
    label: "Alias devenu inutile",
    explanation: "Le nom source de l'alias est désormais reconnu automatiquement.",
  },
};

const UNKNOWN_EXPLANATION = "Raison inconnue de cette version de l'interface.";

const EDGE_LIST = "genre_edges";
const ALIAS_LIST = "genre_alias";

const DATE_FORMAT = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeZone: "Europe/Paris" });

const WIKIDATA_URL = "https://www.wikidata.org/wiki/";

function joinLabels(items: NonNullable<CurationReviewEvidence["instanceOf"]>) {
  return items.map(({ id, label }) => `« ${label ?? id} »`).join(", ");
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
      ? `Les vues « ${name} » (${members.length}) portent le même nom sans qualificatif distinct : choisir un libellé dans label_overrides.`
      : fallback;
  }
  const { modified, instanceOf, subclassOf, hasIndigenousTo, conflictList, detail } = evidence;
  if (reason === "redirect_conflict") {
    return conflictList
      ? `Fusionné vers un élément déjà présent dans la liste ${curationListTitle(conflictList)}.`
      : fallback;
  }
  if (reason === "missing") return fallback;
  if (reason !== "not_in_tree") return detail ?? fallback;
  const redirected = Boolean(target);
  const lead = redirected ? `Fusionné vers « ${evidence.label ?? target} », qui ` : "";
  if (hasIndigenousTo !== false && instanceOf?.some(({ id }) => id === MUSIC_GENRE_QID))
    return `${lead}${redirected ? "est toujours" : "Toujours"} un genre musical sur Wikidata : absent de l'arbre lors du dernier run (modification récente ou rang de déclaration)`;
  const lost =
    hasIndigenousTo === false
      ? redirected
        ? "n'a plus d'« indigène de » (P2341)"
        : "Plus d'« indigène de » (P2341)"
      : redirected
        ? "n'est plus une instance de « genre musical »"
        : "Plus une instance de « genre musical »";
  const sentences = [`${lead}${lost}`];
  if (modified)
    sentences[0] += ` (${redirected ? "cible modifiée" : "modifié"} le ${DATE_FORMAT.format(new Date(modified))})`;
  sentences[0] += ".";
  const now = [
    instanceOf?.length && `instance de ${joinLabels(instanceOf)}`,
    subclassOf?.length && `sous-classe de ${joinLabels(subclassOf)}`,
  ].filter(Boolean);
  if (now.length) sentences.push(`Aujourd'hui : ${now.join(", ")}.`);
  return sentences.join(" ");
}

function Rule({ list, rowKey, column }: { list: string | null; rowKey: string | null; column: string }) {
  // An edge rule is keyed by its decision id, which names no genre.
  if (list === EDGE_LIST || rowKey === null) return curationColumnTitle(column);
  // An alias rule is keyed by its MusicBrainz tag, not by a genre id.
  if (list === ALIAS_LIST) return `Cible de « ${rowKey} »`;
  const owner = <GenreRef id={rowKey} showQid={false} />;
  if (column === "parent_item_id" || column === "parent_id")
    return <span className="flex gap-1">Parent de {owner}</span>;
  if (column === "overview_item_id") return <span className="flex gap-1">Vue d&apos;ensemble de {owner}</span>;
  return (
    <span className="flex gap-1">
      {curationColumnTitle(column)} de {owner}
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
      {any} chanson{any > 1 ? "s" : ""} (enregistrement : {recording}, album : {releaseGroup}, artiste : {artist})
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
            aria-label={`${itemId} sur Wikidata`}
            className="underline"
          >
            Wikidata
          </a>
          <a
            href={`${WIKIDATA_URL}${itemId}?action=history`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Historique de ${itemId} sur Wikidata`}
            className="underline"
          >
            Historique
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
          <th className="pr-4">Liste</th>
          <th className="pr-4">QID</th>
          <th className="pr-4">Raison</th>
          <th className="pr-4">Règle</th>
          <th>Cible</th>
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
