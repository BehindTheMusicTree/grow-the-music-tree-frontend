import { zGrowResponseRegionMap } from "@behindthemusictree/grow-api";
import { describe, it, expect } from "vitest";
import current from "./region-map.current.fixture.json";
import fixture from "./region-map.fixture.json";
import prodArchive from "./region-map.prod-archive.fixture.json";
import { RegionMapIndexSchema } from "./region-map";

describe("RegionMapIndexSchema", () => {
  it("parses a grow-api region map index sample", () => {
    expect(RegionMapIndexSchema.safeParse(fixture).success).toBe(true);
  });

  it("accepts missing boundaries only with null coordinates", () => {
    const missing = { ...fixture.regions[0], boundaryStatus: "missing", bbox: null, mainBbox: null, centroid: null };
    expect(RegionMapIndexSchema.safeParse({ ...fixture, regions: [missing] }).success).toBe(true);
    for (const invalid of [
      { ...missing, boundaryStatus: "available" },
      { ...missing, centroid: [0, 0] },
      { ...fixture.regions[0], boundaryStatus: "missing" },
      { ...fixture.regions[0], centroid: null },
      { ...fixture.regions[0], mainBbox: null },
    ]) {
      expect(RegionMapIndexSchema.safeParse({ ...fixture, regions: [invalid] }).success).toBe(false);
    }
  });

  it("reads a lean index: no boundaryStatus, mainBbox, drillable or genre rule", () => {
    const { genres, ...rest } = fixture.regions[0];
    const lean = {
      ...Object.fromEntries(Object.entries(rest).filter(([key]) => !["boundaryStatus", "mainBbox", "drillable"].includes(key))),
      genres: genres.map(({ itemId, relation }) => ({ itemId, relation })),
    };
    const missing = { ...lean, bbox: null, centroid: null };
    const parsed = RegionMapIndexSchema.parse({ ...fixture, regions: [lean, missing] });

    expect(parsed.regions[0]).toMatchObject({
      boundaryStatus: "available",
      mainBbox: fixture.regions[0].bbox,
      drillable: fixture.regions[0].childIds.length > 0,
    });
    expect(parsed.regions[1]).toMatchObject({ boundaryStatus: "missing", bbox: null, mainBbox: null, centroid: null });
  });

  it("keeps a distinct mainBbox and an explicit drillable when the index carries them", () => {
    const region = { ...fixture.regions[0], bbox: [0, 0, 10, 10], mainBbox: [1, 1, 2, 2], drillable: false };
    const [parsed] = RegionMapIndexSchema.parse({ ...fixture, regions: [region] }).regions;

    expect(parsed).toMatchObject({ mainBbox: [1, 1, 2, 2], drillable: false });
  });

  it("accepts a two-letter uppercase isoCode and rejects any other form", () => {
    const parse = (isoCode: string) =>
      RegionMapIndexSchema.safeParse({ ...fixture, regions: [{ ...fixture.regions[0], isoCode }] }).success;

    expect(parse("FR")).toBe(true);
    expect(parse("fr")).toBe(false);
    expect(parse("FRA")).toBe(false);
  });

  it("reads an archive carrying hidden regions inline and leaves them out", () => {
    const hidden = { id: "hidden", name: "Hidden", kind: "admin_unit", parentId: "world", centroid: [1, 2] };

    expect(RegionMapIndexSchema.parse({ ...fixture, hiddenRegions: [hidden] })).not.toHaveProperty("hiddenRegions");
  });

  it("accepts a bbox that crosses the antimeridian", () => {
    const fiji = { ...fixture.regions[0], bbox: [177, -20, 182, -16], mainBbox: [177, -20, 182, -16] };

    expect(RegionMapIndexSchema.safeParse({ ...fixture, regions: [fiji] }).success).toBe(true);
  });

  it("requires the tileset to be a bare sha256 string", () => {
    expect(RegionMapIndexSchema.safeParse({ ...fixture, tileset: undefined }).success).toBe(false);
    expect(RegionMapIndexSchema.safeParse({ ...fixture, tileset: "latest" }).success).toBe(false);
    expect(
      RegionMapIndexSchema.safeParse({ ...fixture, tileset: { path: `regions/${"d".repeat(64)}.pmtiles` } }).success,
    ).toBe(false);
  });

  it("requires overviewItemId on every region", () => {
    for (const index of [fixture, current]) {
      const regions = [{ ...index.regions[0], overviewItemId: undefined }];
      expect(RegionMapIndexSchema.safeParse({ ...index, regions }).success).toBe(false);
    }
  });

  it("rejects a current index without inheritedOverviewItemId instead of reading it as an archive", () => {
    const regions = current.regions.map((region) => ({ ...region, inheritedOverviewItemId: undefined }));

    expect(RegionMapIndexSchema.safeParse({ ...current, regions }).success).toBe(false);
  });

  it("reads the current contract, which the generated schema accepts", () => {
    expect(zGrowResponseRegionMap.safeParse(current).success).toBe(true);
    const parsed = RegionMapIndexSchema.parse(current);

    expect(parsed.worldChildIds).toEqual(current.worldChildIds);
    expect(parsed.regions.find((region) => region.id === "Q1261")?.inheritedOverviewItemId).toBe("Q2267955");
    expect(parsed.regions[0].genres.map((genre) => genre.relation)).toEqual(["regional", "global", "tradition"]);
  });

  it("reads a map without sources as a legacy archive, into the same shape as the current one", () => {
    const legacy: Partial<typeof current> = { ...current };
    delete legacy.sources;
    expect(RegionMapIndexSchema.parse(current).geography).toEqual(current.sources.geography);
    expect(RegionMapIndexSchema.parse(legacy).geography).toBeNull();

    expect(RegionMapIndexSchema.parse(legacy)).toEqual({ ...RegionMapIndexSchema.parse(current), geography: null });
  });

  it("keeps the archive shapes of a map that carries sources: no world arrays, or canonical genres", () => {
    const noWorldArrays = RegionMapIndexSchema.parse({ ...current, worldChildIds: undefined, worldZoneIds: undefined });
    expect(noWorldArrays.worldChildIds).toEqual(current.regions.filter((r) => r.parentId === "world").map((r) => r.id));

    const canonical = { ...current, regions: current.regions.map((region, index) => (index === 0 ? { ...region, genres: region.genres.map((genre, g) => (g === 0 ? { ...genre, relation: "canonical" } : genre)) } : region)) };
    expect(RegionMapIndexSchema.parse(canonical).regions[0].genres[0].relation).toBe("global");
  });

  it("rejects a current index whose sources is present but not a complete geography block", () => {
    for (const sources of [null, {}, { geography: null }]) {
      expect(RegionMapIndexSchema.safeParse({ ...current, sources }).success).toBe(false);
    }
  });

  it("reads production's archive, with world arrays and canonical genres, into the same shape", () => {
    const parsed = RegionMapIndexSchema.parse(prodArchive);

    expect(parsed.regions[0].genres.map((genre) => genre.relation)).toEqual(["regional", "global", "tradition"]);
    expect(parsed.regions.every((region) => region.inheritedOverviewItemId === null)).toBe(true);
    expect(parsed.regions.some((region) => region.isFormerState)).toBe(false);
    expect(parsed.regions.map((region) => region.drillable)).toEqual(prodArchive.regions.map((region) => region.drillable));
    expect(Object.keys(parsed.regions[0]).sort()).toEqual(Object.keys(RegionMapIndexSchema.parse(current).regions[0]).sort());
  });

  it("renames canonical to global on the oldest archive too", () => {
    const relations = RegionMapIndexSchema.parse(fixture).regions.flatMap((region) => region.genres.map((g) => g.relation));

    expect(relations).toContain("global");
    expect(relations).not.toContain("canonical");
  });

  it("accepts a city point region and the cityIds of its admin unit", () => {
    const rennes = {
      ...fixture.regions[0],
      id: "Q647",
      kind: "city",
      parentId: fixture.regions[0].id,
      childIds: [],
      zoneIds: [],
      bbox: [-1.68, 48.11, -1.68, 48.11],
      mainBbox: [-1.68, 48.11, -1.68, 48.11],
      centroid: [-1.68, 48.11],
      drillable: false,
    };
    const parent = { ...fixture.regions[0], cityIds: ["Q647"] };

    expect(RegionMapIndexSchema.safeParse({ ...fixture, regions: [parent, rennes] }).success).toBe(true);
    expect(RegionMapIndexSchema.safeParse({ ...fixture, regions: [{ ...parent, cityIds: [""] }] }).success).toBe(false);
  });

  it("accepts the overview a region inherits from its nearest ancestor", () => {
    const normandie = { ...fixture.regions[0], overviewItemId: null, inheritedOverviewItemId: "Q672134" };

    expect(RegionMapIndexSchema.parse({ ...fixture, regions: [normandie] }).regions[0].inheritedOverviewItemId).toBe(
      "Q672134",
    );
    expect(
      RegionMapIndexSchema.safeParse({ ...fixture, regions: [{ ...normandie, inheritedOverviewItemId: "" }] }).success,
    ).toBe(false);
  });

  it("ignores additional keys and keeps a kind and a relation added later", () => {
    // The current contract types a region by kind, so only an archive can carry a kind added later.
    for (const [index, kind] of [[fixture, "village"], [current, "country"]] as const) {
      const region = { ...index.regions[0], extra: 1, kind, genres: [{ itemId: "Q1", relation: "future" }] };
      const parsed = RegionMapIndexSchema.parse({ ...index, extra: 1, regions: [region] });

      expect(parsed).not.toHaveProperty("extra");
      expect(parsed.regions[0]).not.toHaveProperty("extra");
      expect(parsed.regions[0]).toMatchObject({ kind, genres: [{ itemId: "Q1", relation: "future" }] });
    }
  });

  it("rejects empty ids and an empty region list", () => {
    for (const index of [fixture, current]) {
      expect(RegionMapIndexSchema.safeParse({ ...index, regions: [] }).success).toBe(false);
      expect(RegionMapIndexSchema.safeParse({ ...index, regions: [{ ...index.regions[0], id: "" }] }).success).toBe(false);
    }
  });

  it("fills the world level from parentId while the index predates worldChildIds", () => {
    const parsed = RegionMapIndexSchema.parse(fixture);

    expect(parsed.worldChildIds).toEqual(fixture.regions.filter((r) => r.parentId === "world").map((r) => r.id));
    expect(parsed.worldZoneIds).toEqual(
      fixture.regions.filter((r) => r.kind === "zone" && r.parentId === null).map((r) => r.id),
    );
  });

  it("keeps the world level an index provides", () => {
    const parsed = RegionMapIndexSchema.parse({ ...fixture, worldChildIds: ["Q183"], worldZoneIds: [] });

    expect(parsed.worldChildIds).toEqual(["Q183"]);
    expect(parsed.worldZoneIds).toEqual([]);
  });
});
