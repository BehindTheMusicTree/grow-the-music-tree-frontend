import type { CurationExport } from "@behindthemusictree/grow-api";

type ListColumns = {
  [List in keyof CurationExport]-?: NonNullable<CurationExport[List]> extends readonly (infer Row)[]
    ? keyof Row & string
    : never;
};

type CurationColumn = ListColumns[keyof CurationExport];

/** Keyed by the API client's row types, so a client bump that adds or retires a column fails the type check. */
const COLUMN_TITLES: Record<CurationColumn, string> = {
  item_id: "Genre",
  label: "Name (new item)",
  genre_item_id: "Genre",
  place_id: "Place",
  reason: "Reason",
  over_item_id: "Takes precedence over",
  parent_id: "Parent",
  overview_item_id: "Overview",
  is_overview: "Regional overview",
  target_item_id: "Target",
  relation: "Relation",
  action: "Action",
  decision_id: "Decision",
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
  child_entity_id: "Child entity",
  child_id: "Child",
  context_item_id: "Context genre",
  decision_source: "Decision source",
  end_year: "End year",
  entity_id: "Entity",
  entity_kind: "Entity type",
  fingerprint: "Fingerprint",
  from_wikidata_id: "From tradition",
  head_entity_id: "Head entity",
  is_default: "Default",
  is_open_ended: "No end date",
  is_open_start: "No start date",
  kind: "Type",
  member_entity_id: "Member entity",
  musicbrainz_recording_id: "MusicBrainz recording ID",
  musicbrainz_tag_name: "MusicBrainz tag",
  operation: "Operation",
  overview_type: "Overview type",
  parent_entity_id: "Parent entity",
  period_entity_id: "Period",
  position: "Position",
  predecessor_entity_id: "Predecessor",
  region_entity_id: "Region entity",
  replacement_item_id: "Replacement",
  scene: "Scene",
  source_item_id: "Merged genre",
  start_year: "Start year",
  successor_entity_id: "Successor",
  summary: "Summary",
  to_wikidata_id: "To tradition",
  unplayable_reason: "Unplayable reason",
  youtube_video_id: "YouTube video ID",
  period_id: "Identity period",
  adjective: "Adjective",
  definition: "Definition",
  source: "Source",
  language_code: "ISO 639-3 code",
};

/** Columns of former list shapes, which only older history snapshots still carry. */
const HISTORY_COLUMN_TITLES: Record<string, string> = {
  child_item_id: "Child",
  exclude_other_parents: "Exclude other parents",
  expression_item_id: "Expression",
  origin_item_id: "Origin",
  parent_item_id: "Parent",
  style_item_id: "Style",
};

const TITLES: Record<string, string> = { ...HISTORY_COLUMN_TITLES, ...COLUMN_TITLES };

export function curationColumnTitle(column: string): string {
  return TITLES[column] ?? column;
}
