import type { CurationListNameEnum } from "@behindthemusictree/grow-api";

/** Every API list; `genre_edges` is left out because edge rules have their own page. */
type CurationListName = Exclude<CurationListNameEnum, "genre_edges">;

const GROUP_TITLES = [
  "Roots",
  "Added and merged genres",
  "Exclusions",
  "Labels and summaries",
  "Regional",
  "Geohistory",
  "Region map",
  "Musical traditions",
  "Song matching",
  "Songs",
] as const;

type GroupTitle = (typeof GROUP_TITLES)[number];

/** Keyed by the API client's list names, so a client bump that adds or retires a list fails the type check. */
const LISTS: Record<CurationListName, { group: GroupTitle; title: string }> = {
  umbrella_non_stylistic_genres: { group: "Roots", title: "Non-stylistic names" },
  umbrella_stylistic_genres: { group: "Roots", title: "Umbrella genres (to refine)" },
  global_genre_pop_side: { group: "Roots", title: "Pop side of roots" },
  global_roots: { group: "Roots", title: "Accepted roots" },
  global_genre_scene: { group: "Roots", title: "Mainstream or underground scene" },
  genre_additions: { group: "Added and merged genres", title: "Added genres" },
  genre_merges: { group: "Added and merged genres", title: "Genre merges" },
  genre_retirement_wave_approvals: { group: "Added and merged genres", title: "Approved retirement waves" },
  theme_genres: { group: "Exclusions", title: "Themes (not genres)" },
  technique_genres: { group: "Exclusions", title: "Techniques (not genres)" },
  out_of_scope_genres: { group: "Exclusions", title: "Out of scope" },
  duplicate_genres: { group: "Exclusions", title: "Duplicates" },
  indigenous_to_exclusions: { group: "Exclusions", title: "Ignored “indigenous to”" },
  label_overrides: { group: "Labels and summaries", title: "Label overrides" },
  capitalized_words: { group: "Labels and summaries", title: "Words kept capitalized" },
  summary_overrides: { group: "Labels and summaries", title: "Summary overrides" },
  forced_global_genres: { group: "Regional", title: "Genres kept global" },
  overview_reclassifications: { group: "Regional", title: "Genres reclassified as regional overviews" },
  regional_overview_types: { group: "Regional", title: "Current or historical regional overviews" },
  synthetic_overview_resolutions: { group: "Regional", title: "Removed generated regional overviews" },
  place_anchorings: { group: "Regional", title: "Place anchorings" },
  regional_anchorings: { group: "Regional", title: "Regional anchorings (frozen list)" },
  combined_genre_targets: { group: "Regional", title: "Genres of songs by genre and place" },
  region_overrides: { group: "Geohistory", title: "Regions of genealogy columns" },
  location_aliases: { group: "Geohistory", title: "Location aliases" },
  iso_3166_qids: { group: "Geohistory", title: "ISO 3166 code QIDs" },
  genre_origins: { group: "Geohistory", title: "Genre origins" },
  identity_periods: { group: "Geohistory", title: "Cultural identity periods" },
  identity_places: { group: "Geohistory", title: "Places of cultural identities" },
  identity_languages: { group: "Geohistory", title: "Languages of cultural identities" },
  entity_additions: { group: "Region map", title: "Added cultural entities" },
  entity_exclusions: { group: "Region map", title: "Excluded cultural entities" },
  entity_time_span_overrides: { group: "Region map", title: "Entity date overrides" },
  entity_period_splits: { group: "Region map", title: "Entities split into periods" },
  historical_periods: { group: "Region map", title: "Historical periods of regions" },
  region_parent_overrides: { group: "Region map", title: "Region parents" },
  entity_lineage_overrides: { group: "Region map", title: "Country lineages" },
  entity_succession_removals: { group: "Region map", title: "Ignored successions" },
  federated_state_overrides: { group: "Region map", title: "Federated states" },
  tradition_additions: { group: "Musical traditions", title: "Added traditions" },
  tradition_exclusions: { group: "Musical traditions", title: "Excluded traditions" },
  tradition_placement_overrides: { group: "Musical traditions", title: "Tradition placement" },
  tradition_extra_places: { group: "Musical traditions", title: "Extra places of traditions" },
  tradition_link_overrides: { group: "Musical traditions", title: "Links between traditions" },
  cultural_place_overrides: { group: "Musical traditions", title: "Places of languages and ethnic groups" },
  genre_alias: { group: "Song matching", title: "MusicBrainz genre aliases" },
  accepted_non_genre_tags: { group: "Song matching", title: "Ignored MusicBrainz tags" },
  musicbrainz_free_genre_tags: { group: "Song matching", title: "MusicBrainz free tags kept as genres" },
  genre_disambiguation: { group: "Song matching", title: "Ambiguous MusicBrainz tags" },
  genre_disambiguation_context: { group: "Song matching", title: "Tags ambiguous depending on other genres" },
  genre_precedence: { group: "Song matching", title: "Genre precedence" },
  song_genre: { group: "Songs", title: "Genres assigned to songs" },
  recording_youtube_video: { group: "Songs", title: "Song YouTube videos" },
  essential_songs: { group: "Songs", title: "Essential songs" },
  song_origins: { group: "Songs", title: "Places songs come from" },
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

export const UNGROUPED_TITLE = "Uncategorized";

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
