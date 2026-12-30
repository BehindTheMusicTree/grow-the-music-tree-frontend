import { describe, it, expect } from "vitest";
import { zCurationListNameEnum } from "@behindthemusictree/grow-api";
import { UNGROUPED_TITLE, curationListTitle, groupCurationLists, renamedCurationList } from "@lib/curationGroups";

describe("curationGroups", () => {
  it("puts every list in exactly one displayed group", () => {
    const names = zCurationListNameEnum.options.filter((name) => name !== "genre_edges");
    const groups = groupCurationLists(names.map((name) => ({ name })));
    expect(groups.map((group) => group.title)).not.toContain(UNGROUPED_TITLE);
    expect(groups.flatMap((group) => group.lists.map((list) => list.name)).toSorted()).toEqual(names.toSorted());
  });

  it.each([
    "global_parent_additions",
    "canonical_parent_additions",
    "regional_overview_additions",
    "local_identities",
  ])("renames the merged list %s to genre_additions", (name) => {
    expect(renamedCurationList(name)).toBe("genre_additions");
  });

  it.each([
    ["genre_additions", "Added genres"],
    ["forced_global_genres", "Genres kept global"],
    ["global_genre_pop_side", "Pop side of roots"],
    ["global_roots", "Accepted roots"],
    ["genre_origins", "Genre origins"],
    ["identity_periods", "Cultural identity periods"],
    ["identity_places", "Places of cultural identities"],
    ["identity_languages", "Languages of cultural identities"],
    ["song_origins", "Places songs come from"],
    ["combined_genre_targets", "Genres of songs by genre and place"],
  ])("titles %s", (name, title) => {
    expect(curationListTitle(name)).toBe(title);
  });

  it("puts unmapped lists in a trailing ungrouped group and drops empty groups", () => {
    const groups = groupCurationLists([{ name: "genre_alias" }, { name: "brand_new" }]);
    expect(groups).toEqual([
      { title: "Song matching", lists: [{ name: "genre_alias" }] },
      { title: UNGROUPED_TITLE, lists: [{ name: "brand_new" }] },
    ]);
  });

  it("falls back to the technical name for an unmapped list title", () => {
    expect(curationListTitle("brand_new")).toBe("brand_new");
  });
});
