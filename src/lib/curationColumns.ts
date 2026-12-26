const COLUMN_TITLES: Record<string, string> = {
  item_id: "Genre",
  label: "Nom (nouvel item)",
  genre_item_id: "Genre",
  place_id: "Lieu",
  reason: "Raison",
  over_item_id: "Prioritaire sur",
  parent_item_id: "Parent",
  parent_id: "Parent",
  overview_item_id: "Vue d'ensemble",
  is_overview: "Vue d'ensemble régionale",
  target_item_id: "Cible",
  relation: "Relation",
  action: "Action",
  decision_id: "Décision",
  exclude_other_parents: "Exclure les autres parents",
  word: "Mot",
  capitalized: "Forme capitalisée",
  display_label: "Libellé affiché",
  musicbrainz_genre_name: "Genre MusicBrainz",
  wikidata_genre_name: "Genre Wikidata",
  root_item_id: "Racine",
  pop_child_item_id: "Enfant pop",
  region_id: "Région",
  alias_qid: "QID alias",
  canonical_qid: "QID canonique",
  code: "Code ISO 3166",
  decision: "Décision",
  wikidata_id: "QID Wikidata",
};

export function curationColumnTitle(column: string): string {
  return COLUMN_TITLES[column] ?? column;
}
