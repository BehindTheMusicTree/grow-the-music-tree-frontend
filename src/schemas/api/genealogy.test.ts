import { describe, it, expect } from "vitest";
import fixture from "./genealogy.fixture.json";
import { GenealogySchema } from "./genealogy";

describe("GenealogySchema", () => {
  it("parses a Gold 4_genealogy.json sample", () => {
    const result = GenealogySchema.safeParse(fixture);

    expect(result.success).toBe(true);
    expect(result.data?.traditions.some((tradition) => tradition.anchorId === null)).toBe(true);
  });

  it("ignores additional keys and keeps a link kind added later", () => {
    const result = GenealogySchema.safeParse({
      ...fixture,
      extra: 1,
      traditionLinks: [{ ...fixture.traditionLinks[0], kind: "future" }],
    });

    expect(result.data?.traditionLinks[0]?.kind).toBe("future");
    expect(result.data).not.toHaveProperty("extra");
  });

  it("rejects a malformed tradition id and an empty lane list", () => {
    expect(
      GenealogySchema.safeParse({ ...fixture, traditions: [{ ...fixture.traditions[0], wikidataId: "LOCAL:x" }] })
        .success,
    ).toBe(false);
    expect(GenealogySchema.safeParse({ ...fixture, columns: [{ ...fixture.columns[0], lanes: [] }] }).success).toBe(
      false,
    );
  });

  it("rejects a tradition without sitelinks or with a negative or fractional count", () => {
    const withoutSitelinks: Record<string, unknown> = { ...fixture.traditions[0] };
    delete withoutSitelinks.sitelinks;
    for (const tradition of [
      withoutSitelinks,
      { ...fixture.traditions[0], sitelinks: -1 },
      { ...fixture.traditions[0], sitelinks: 1.5 },
    ]) {
      expect(GenealogySchema.safeParse({ ...fixture, traditions: [tradition] }).success).toBe(false);
    }
  });

  it("rejects a document without regions or a column without a region", () => {
    expect(GenealogySchema.safeParse({ ...fixture, regions: [] }).success).toBe(false);
    expect(
      GenealogySchema.safeParse({ ...fixture, columns: [{ ...fixture.columns[0], regionId: undefined }] }).success,
    ).toBe(false);
  });
});
