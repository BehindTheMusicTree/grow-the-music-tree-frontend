export const CURATION_GROUPS: { title: string; lists: Record<string, string> }[] = [
  {
    title: "Racines",
    lists: {
      umbrella_non_stylistic_genres: "Appellations non stylistiques",
      umbrella_stylistic_genres: "Genres parapluie (à affiner)",
      global_genre_pop_side: "Côté pop des racines",
      global_roots: "Racines acceptées",
      global_genre_scene: "Scène commerciale ou underground",
    },
  },
  {
    title: "Parenté",
    lists: {
      global_parent_additions: "Parents globaux ajoutés",
      overview_reclassifications: "Genres reclassés en vue régionale",
    },
  },
  {
    title: "Exclusions",
    lists: {
      theme_genres: "Thèmes (pas des genres)",
      technique_genres: "Techniques (pas des genres)",
      out_of_scope_genres: "Hors sujet",
      duplicate_genres: "Doublons",
      indigenous_to_exclusions: "« Originaire de » ignoré",
    },
  },
  {
    title: "Libellés",
    lists: {
      label_overrides: "Libellés imposés",
      capitalized_words: "Mots gardés en majuscule",
    },
  },
  {
    title: "Régional",
    lists: {
      forced_global_genres: "Genres maintenus globaux",
      regional_overview_additions: "Vues régionales ajoutées",
    },
  },
  {
    title: "Géohistoire",
    lists: {
      region_overrides: "Régions des colonnes de généalogie",
      location_aliases: "Alias de lieux",
      iso_3166_qids: "QID des codes ISO 3166",
      genre_origins: "Lieux d'origine des genres",
    },
  },
  {
    title: "Matching des chansons",
    lists: {
      genre_alias: "Alias de genres MusicBrainz",
      accepted_non_genre_tags: "Tags MusicBrainz ignorés",
      genre_precedence: "Priorité entre genres",
    },
  },
];

/** Former names a bookmarked admin URL or an old history snapshot may still use. Mirrors grow-api `FORMER_LIST_NAMES`. */
const RENAMED_CURATION_LISTS: Partial<Record<string, string>> = {
  canonical_roots: "global_roots",
  canonical_parent_additions: "global_parent_additions",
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

/** Lists the registry has but no group maps land in a trailing UNGROUPED_TITLE group, never hidden. */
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
