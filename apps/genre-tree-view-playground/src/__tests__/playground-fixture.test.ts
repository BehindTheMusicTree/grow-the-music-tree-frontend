import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { GenreTreeNode } from "@behindthemusictree/genre-tree-view";
import controlJson from "../fixtures/gesture-control.json";

const controlFixture = controlJson as GenreTreeNode[];
import { resolveFixture } from "../playground-fixture";
import { buildMuseDemoNodes, withGenreIds, MUSE_DEMO_GENRE_IDS } from "../muse-demo";

const UUID = "12345678-1234-4123-8123-123456789abc";
const LEGACY_VIEW = "3092.0,82.0,0.467737";

describe("resolveFixture", () => {
  it("defaults to the World fixture, with or without other parameters", () => {
    expect(resolveFixture("")).toEqual({ fixture: "world", legacyReplay: false });
    expect(resolveFixture("?view=1,2,3").fixture).toBe("world");
    expect(resolveFixture("?genre=x&zoom=2").fixture).toBe("world");
  });

  it("selects exactly the named fixture and keeps other parameters", () => {
    expect(resolveFixture("?fixture=control").fixture).toBe("control");
    expect(resolveFixture(`?fixture=world&view=${LEGACY_VIEW}&replay=${UUID}`).fixture).toBe("world");
  });

  it("rejects unknown, empty and repeated fixture values instead of falling back", () => {
    expect(() => resolveFixture("?fixture=mars")).toThrow(/exactly one fixture=world or fixture=control/);
    expect(() => resolveFixture("?fixture=")).toThrow(/exactly one/);
    expect(() => resolveFixture("?fixture=control&fixture=world")).toThrow(/exactly one/);
    expect(() => resolveFixture("?fixture=Control")).toThrow(/exactly one/);
  });

  it("maps the recorded replay URL of origin/main's harness to control only when its keys match exactly", () => {
    expect(resolveFixture(`?view=${LEGACY_VIEW}&replay=${UUID}`)).toEqual({ fixture: "control", legacyReplay: true });
    expect(resolveFixture(`?replay=${UUID}&view=${LEGACY_VIEW}`).legacyReplay).toBe(true);
    expect(resolveFixture(`?view=3092.0,82.0,0.5&replay=${UUID}`)).toEqual({ fixture: "world", legacyReplay: false });
    expect(resolveFixture(`?view=${LEGACY_VIEW}&replay=not-a-uuid`).legacyReplay).toBe(false);
    expect(resolveFixture(`?view=${LEGACY_VIEW}&replay=${UUID}&replay=${UUID}`).legacyReplay).toBe(false);
    expect(resolveFixture(`?view=${LEGACY_VIEW}&replay=${UUID}&genre=x`).legacyReplay).toBe(false);
  });
});

describe("gesture-control fixture", () => {
  it("is byte-identical to the 1,739-row export both Android baselines use", () => {
    const sha = createHash("sha256").update(readFileSync(new URL("../fixtures/gesture-control.json", import.meta.url))).digest("hex");
    expect(sha).toBe("bbaaf53e4345ea165bd39888d34b64b26b87637c106d68aab03c66a00a57fe9c");
    expect(controlFixture).toHaveLength(1739);
  });

  it("has the Mainstream Pop pivot root and resolves every parent", () => {
    const ids = new Set(controlFixture.map((row) => row.id));
    expect(controlFixture.filter((row) => row.name === "Mainstream Pop" && row.parentId === null)).toHaveLength(1);
    expect(controlFixture.every((row) => row.parentId === null || ids.has(row.parentId))).toBe(true);
  });

  it("keys the Muse demo on the five seed genres, as the previous id-based filter did", () => {
    const keyed = withGenreIds(controlFixture);
    const seeded = keyed.filter((row) => MUSE_DEMO_GENRE_IDS.includes(row.genreId ?? ""));
    expect(seeded.map((row) => row.id).sort()).toEqual(
      ["alternative-rock", "art-rock", "hard-rock", "progressive-rock", "space-rock"],
    );
    const muse = buildMuseDemoNodes(keyed);
    expect(muse.filter((node) => !node.muted).length).toBeGreaterThan(seeded.length);
    expect(muse.some((node) => node.name === "Mainstream Pop" && !node.muted)).toBe(true);
  });

  it("fails fast at load on a fixture row with neither genreId nor wikidataId", () => {
    const orphan = { id: "orphan", parentId: null, name: "Orphan", itemCount: 1 } as GenreTreeNode;
    expect(() => withGenreIds([orphan])).toThrow(/neither genreId nor wikidataId/);
  });

  it("keeps an existing genreId", () => {
    const row = { id: "a", parentId: null, name: "A", itemCount: 1, genreId: "Q1", wikidataId: "Q2" } as GenreTreeNode;
    expect(withGenreIds([row])[0].genreId).toBe("Q1");
  });
});
