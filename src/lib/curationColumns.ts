const COLUMN_TITLES: Record<string, string> = {
  item_id: "Genre",
  label: "Name (new item)",
  genre_item_id: "Genre",
  place_id: "Place",
  reason: "Reason",
  over_item_id: "Takes precedence over",
  parent_item_id: "Parent",
  parent_id: "Parent",
  overview_item_id: "Overview",
  is_overview: "Regional overview",
  target_item_id: "Target",
  relation: "Relation",
  action: "Action",
  decision_id: "Decision",
  exclude_other_parents: "Exclude other parents",
  word: "Word",
  capitalized: "Capitalized form",
  display_label: "Displayed label",
  musicbrainz_genre_name: "MusicBrainz genre",
  wikidata_genre_name: "Wikidata genre",
  root_item_id: "Root",
  pop_child_item_id: "Pop child",
  region_id: "Region",
  alias_qid: "Alias QID",
  canonical_qid: "Canonical QID",
  code: "ISO 3166 code",
  decision: "Decision",
  wikidata_id: "Wikidata QID",
};

export function curationColumnTitle(column: string): string {
  return COLUMN_TITLES[column] ?? column;
}
