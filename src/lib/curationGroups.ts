import type { CurationListNameEnum } from "@behindthemusictree/grow-api";

/** Every API list; `genre_edges` is left out because edge rules have their own page. */
type CurationListName = Exclude<CurationListNameEnum, "genre_edges">;

const GROUP_TITLES = [
  "Racines",
  "Genres ajoutés et fusionnés",
  "Exclusions",
  "Libellés et résumés",
  "Régional",
  "Géohistoire",
  "Carte des régions",
  "Traditions musicales",
  "Matching des chansons",
  "Chansons",
] as const;

type GroupTitle = (typeof GROUP_TITLES)[number];

/** Keyed by the API client's list names, so a client bump that adds or retires a list fails the type check. */
const LISTS: Record<CurationListName, { group: GroupTitle; title: string }> = {
  umbrella_non_stylistic_genres: { group: "Racines", title: "Appellations non stylistiques" },
  umbrella_stylistic_genres: { group: "Racines", title: "Genres parapluie (à affiner)" },
  global_genre_pop_side: { group: "Racines", title: "Côté pop des racines" },
  global_roots: { group: "Racines", title: "Racines acceptées" },
  global_genre_scene: { group: "Racines", title: "Scène commerciale ou underground" },
  genre_additions: { group: "Genres ajoutés et fusionnés", title: "Genres ajoutés" },
  genre_merges: { group: "Genres ajoutés et fusionnés", title: "Fusions de genres" },
  genre_retirement_wave_approvals: { group: "Genres ajoutés et fusionnés", title: "Vagues de retrait approuvées" },
  theme_genres: { group: "Exclusions", title: "Thèmes (pas des genres)" },
  technique_genres: { group: "Exclusions", title: "Techniques (pas des genres)" },
  out_of_scope_genres: { group: "Exclusions", title: "Hors sujet" },
  duplicate_genres: { group: "Exclusions", title: "Doublons" },
  indigenous_to_exclusions: { group: "Exclusions", title: "« Originaire de » ignoré" },
  label_overrides: { group: "Libellés et résumés", title: "Libellés imposés" },
  capitalized_words: { group: "Libellés et résumés", title: "Mots gardés en majuscule" },
  summary_overrides: { group: "Libellés et résumés", title: "Résumés imposés" },
  forced_global_genres: { group: "Régional", title: "Genres maintenus globaux" },
  overview_reclassifications: { group: "Régional", title: "Genres reclassés en vue régionale" },
  regional_overview_types: { group: "Régional", title: "Vues régionales actuelles ou historiques" },
  synthetic_overview_resolutions: { group: "Régional", title: "Vues régionales générées retirées" },
  place_anchorings: { group: "Régional", title: "Ancrages sur un lieu" },
  regional_anchorings: { group: "Régional", title: "Ancrages régionaux (liste gelée)" },
  region_overrides: { group: "Géohistoire", title: "Régions des colonnes de généalogie" },
  location_aliases: { group: "Géohistoire", title: "Alias de lieux" },
  iso_3166_qids: { group: "Géohistoire", title: "QID des codes ISO 3166" },
  genre_origins: { group: "Géohistoire", title: "Lieux d'origine des genres" },
  entity_additions: { group: "Carte des régions", title: "Entités culturelles ajoutées" },
  entity_exclusions: { group: "Carte des régions", title: "Entités culturelles exclues" },
  entity_time_span_overrides: { group: "Carte des régions", title: "Dates d'entités imposées" },
  entity_period_splits: { group: "Carte des régions", title: "Entités découpées en périodes" },
  historical_periods: { group: "Carte des régions", title: "Périodes historiques des régions" },
  region_parent_overrides: { group: "Carte des régions", title: "Parents des régions" },
  entity_lineage_overrides: { group: "Carte des régions", title: "Lignées des pays" },
  entity_succession_removals: { group: "Carte des régions", title: "Successions ignorées" },
  federated_state_overrides: { group: "Carte des régions", title: "États fédérés" },
  tradition_additions: { group: "Traditions musicales", title: "Traditions ajoutées" },
  tradition_exclusions: { group: "Traditions musicales", title: "Traditions exclues" },
  tradition_placement_overrides: { group: "Traditions musicales", title: "Placement des traditions" },
  tradition_extra_places: { group: "Traditions musicales", title: "Lieux supplémentaires des traditions" },
  tradition_link_overrides: { group: "Traditions musicales", title: "Liens entre traditions" },
  cultural_place_overrides: { group: "Traditions musicales", title: "Lieux des langues et des ethnies" },
  genre_alias: { group: "Matching des chansons", title: "Alias de genres MusicBrainz" },
  accepted_non_genre_tags: { group: "Matching des chansons", title: "Tags MusicBrainz ignorés" },
  musicbrainz_free_genre_tags: { group: "Matching des chansons", title: "Tags libres MusicBrainz gardés comme genres" },
  genre_disambiguation: { group: "Matching des chansons", title: "Tags MusicBrainz ambigus" },
  genre_disambiguation_context: { group: "Matching des chansons", title: "Tags ambigus selon les autres genres" },
  genre_precedence: { group: "Matching des chansons", title: "Priorité entre genres" },
  song_genre: { group: "Chansons", title: "Genres attribués aux chansons" },
  recording_youtube_video: { group: "Chansons", title: "Vidéos YouTube des chansons" },
  essential_songs: { group: "Chansons", title: "Chansons essentielles" },
};

export const CURATION_GROUPS: { title: string; lists: Record<string, string> }[] = GROUP_TITLES.map((title) => ({
  title,
  lists: Object.fromEntries(
    Object.entries(LISTS).flatMap(([name, list]) => (list.group === title ? [[name, list.title]] : [])),
  ),
}));

/** Former names a bookmarked admin URL or an old history snapshot may still use. Mirrors grow-api `FORMER_LIST_NAMES`. */
const RENAMED_CURATION_LISTS: Partial<Record<string, CurationListName>> = {
  canonical_roots: "global_roots",
  global_parent_additions: "genre_additions",
  canonical_parent_additions: "genre_additions",
  regional_overview_additions: "genre_additions",
  local_identities: "genre_additions",
  canonical_genre_scene: "global_genre_scene",
  canonical_genre_pop_side: "global_genre_pop_side",
  forced_canonical_genres: "forced_global_genres",
  canonical_overrides: "forced_global_genres",
  non_stylistic_genres: "umbrella_non_stylistic_genres",
  umbrella_canonical_genres: "umbrella_non_stylistic_genres",
  umbrella_genres: "umbrella_stylistic_genres",
  recording_genre: "song_genre",
  essential_tracks: "essential_songs",
  overview_status_overrides: "regional_overview_types",
};

export function renamedCurationList(name: string): string | undefined {
  return Object.hasOwn(RENAMED_CURATION_LISTS, name) ? RENAMED_CURATION_LISTS[name] : undefined;
}

export const UNGROUPED_TITLE = "Non classées";

export function curationListTitle(name: string): string {
  return CURATION_GROUPS.find((group) => name in group.lists)?.lists[name] ?? name;
}

/** Lists of an API newer than the client, which no group maps, land in a trailing UNGROUPED_TITLE group, never hidden. */
export function groupCurationLists<T extends { name: string }>(lists: T[]): { title: string; lists: T[] }[] {
  const byName = new Map(lists.map((list) => [list.name, list]));
  const groups = CURATION_GROUPS.map((group) => ({
    title: group.title,
    lists: Object.keys(group.lists).flatMap((name) => byName.get(name) ?? []),
  }));
  const grouped = new Set(CURATION_GROUPS.flatMap((group) => Object.keys(group.lists)));
  const ungrouped = lists.filter((list) => !grouped.has(list.name));
  return [...groups, { title: UNGROUPED_TITLE, lists: ungrouped }].filter((group) => group.lists.length > 0);
}
