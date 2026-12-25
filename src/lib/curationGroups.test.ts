import { describe, it, expect } from "vitest";
import { CURATION_GROUPS, UNGROUPED_TITLE, curationListTitle, groupCurationLists } from "@lib/curationGroups";

// Mirrors grow-api's CURATION_LISTS registry (grow/curation/lists.py).
const REGISTRY = [
  "global_parent_additions",
  "capitalized_words",
  "duplicate_genres",
  "indigenous_to_exclusions",
  "label_overrides",
  "forced_global_genres",
  "out_of_scope_genres",
  "overview_reclassifications",
  "regional_overview_additions",
  "technique_genres",
  "theme_genres",
  "umbrella_non_stylistic_genres",
  "umbrella_stylistic_genres",
  "accepted_non_genre_tags",
  "global_genre_pop_side",
  "global_roots",
  "global_genre_scene",
  "genre_alias",
  "genre_precedence",
  "region_overrides",
  "location_aliases",
  "iso_3166_qids",
  "genre_origins",
];

describe("curationGroups", () => {
  it("maps every registry list exactly once", () => {
    const mapped = CURATION_GROUPS.flatMap((group) => Object.keys(group.lists));
    expect(mapped.toSorted()).toEqual(REGISTRY.toSorted());
  });

  it.each([
    ["global_parent_additions", "Parents globaux ajoutés"],
    ["forced_global_genres", "Genres maintenus globaux"],
    ["global_genre_pop_side", "Côté pop des racines"],
    ["global_roots", "Racines acceptées"],
    ["genre_origins", "Lieux d'origine des genres"],
  ])("titles %s", (name, title) => {
    expect(curationListTitle(name)).toBe(title);
  });

  it("puts unmapped lists in a trailing ungrouped group and drops empty groups", () => {
    const groups = groupCurationLists([{ name: "genre_alias" }, { name: "brand_new" }]);
    expect(groups).toEqual([
      { title: "Matching des chansons", lists: [{ name: "genre_alias" }] },
      { title: UNGROUPED_TITLE, lists: [{ name: "brand_new" }] },
    ]);
  });

  it("falls back to the technical name for an unmapped list title", () => {
    expect(curationListTitle("brand_new")).toBe("brand_new");
  });
});
