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
