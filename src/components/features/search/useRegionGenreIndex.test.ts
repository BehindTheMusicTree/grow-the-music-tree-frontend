import { describe, expect, it } from "vitest";
import type { RegionGenreLexiconEntry } from "@behindthemusictree/grow-core/genre-tree";
import { projectRegionMap } from "@behindthemusictree/region-map/projection";
import fixture from "@schemas/api/region-map.world.fixture.json";
import { RegionMapIndexSchema } from "@schemas/api/region-map";
import { buildRegionGenreEntries } from "./useRegionGenreIndex";

const projected = (input: unknown) => projectRegionMap(RegionMapIndexSchema.parse(input), 2026).regions;
const regions = projected(fixture);
const lexiconEntry = (itemId: string, name: string) =>
  ({
    itemId,
    uuid: `uuid-${itemId}`,
    name,
    treeName: "regional",
    isUmbrella: false,
    viewsCount: 0,
  }) as unknown as RegionGenreLexiconEntry;

describe("buildRegionGenreEntries", () => {
  it("keeps one entry per genre, with every region listing it once", () => {
    // Q2 is listed by Brittany (subdivision under France) and by the Celtic nations region.
    const entries = buildRegionGenreEntries(regions, [lexiconEntry("Q2", "Celtic music")]);
    expect(entries).toHaveLength(1);
    const ids = entries[0].regions.map((region) => region.id);
    expect(ids).toContain("Q12130");
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("puts the regions of which the genre is the overview first", () => {
    // Q2 is listed by Brittany and the Celtic zone; make France's overview the same genre.
    const withOverview = projected({
      ...fixture,
      regions: fixture.regions.map((region) => (region.id === "Q142" ? { ...region, overviewItemId: "Q2" } : region)),
    });
    const [entry] = buildRegionGenreEntries(withOverview, [lexiconEntry("Q2", "Celtic music")]);
    expect(entry.isOverview).toBe(true);
    expect(entry.regions[0].id).toBe("Q142");
  });

  it("ranks global listings after regional ones, and unknown relations last", () => {
    const listing = (name: string, relation: string) => ({
      ...regions.get("Q142")!,
      id: name,
      name,
      overviewItemId: null,
      genres: [{ itemId: "Q2", relation }],
    });
    const [entry] = buildRegionGenreEntries(
      new Map([listing("A", "future"), listing("B", "global"), listing("C", "regional")].map((region) => [region.id, region])),
      [lexiconEntry("Q2", "Celtic music")],
    );

    expect(entry.regions.map((region) => region.id)).toEqual(["C", "B", "A"]);
  });

  it("resolves a LOCAL overview by its item ID", () => {
    const local = "LOCAL:region-q10690";
    const withLocal = projected({
      ...fixture,
      regions: fixture.regions.map((region) => (region.id === "Q142" ? { ...region, overviewItemId: local } : region)),
    });
    const [entry] = buildRegionGenreEntries(withLocal, [lexiconEntry(local, "Music of France")]);

    expect(entry.genre.uuid).toBe(`uuid-${local}`);
    expect(entry.isOverview).toBe(true);
    expect(entry.regions[0].id).toBe("Q142");
  });

  it("leaves out items the lexicon does not know", () => {
    expect(buildRegionGenreEntries(regions, [])).toEqual([]);
  });
});
