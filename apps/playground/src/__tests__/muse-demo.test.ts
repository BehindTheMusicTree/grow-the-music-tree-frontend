import { describe, expect, it } from "vitest";
import realGenreTreeFixture from "../fixtures/genre-tree.json";
import type { GenreTreeNode } from "@behindthemusictree/genre-tree-view";
import { buildMuseDemoNodes } from "../muse-demo";

type FixtureRow = {
  id: string;
  parentId: string | null;
  genreId?: unknown;
  name: string;
  wikidataId?: string | null;
};

const MUSE_GENRE_IDS = ["Q11366", "Q49451", "Q236913", "Q217467", "Q83270"];

describe("canonical genre-tree fixture", () => {
  const rows = realGenreTreeFixture as FixtureRow[];
  const roots = rows.filter((row) => row.parentId === null);

  it("has a parentless World root keyed by its wikidata id", () => {
    expect(roots.some((row) => row.wikidataId === "Q205049")).toBe(true);
  });

  it("has a parentless Mainstream Pop root", () => {
    expect(roots.some((row) => row.name === "Mainstream Pop")).toBe(true);
  });

  it("gives every row a string genreId", () => {
    const missing = rows.filter((row) => typeof row.genreId !== "string" || row.genreId === "");
    expect(missing.length).toBe(0);
  });

  it("has unique ids and resolves every parentId", () => {
    const ids = new Set(rows.map((row) => row.id));
    expect(ids.size).toBe(rows.length);
    const dangling = rows.filter((row) => row.parentId !== null && !ids.has(row.parentId));
    expect(dangling.length).toBe(0);
  });

  it("contains every Muse seed genreId", () => {
    const genreIds = new Set(rows.map((row) => row.genreId));
    for (const genreId of MUSE_GENRE_IDS) {
      expect(genreIds.has(genreId), genreId).toBe(true);
    }
  });
});

describe("buildMuseDemoNodes", () => {
  // Rock and Pop are roots; the Alternative rock seed occurs under both, so each occurrence must
  // keep its own footprint.
  const synthetic: GenreTreeNode[] = [
    { id: "rock", parentId: null, genreId: "Q11399", name: "Rock music", itemCount: 0 },
    { id: "pop", parentId: null, genreId: "Q37073", name: "Mainstream Pop", itemCount: 0 },
    { id: "alt-under-rock", parentId: "rock", genreId: "Q11366", name: "Alternative rock", itemCount: 0 },
    { id: "alt-under-pop", parentId: "pop", genreId: "Q11366", name: "Alternative rock", itemCount: 0 },
    { id: "jazz", parentId: null, genreId: "Q8341", name: "Jazz", itemCount: 0 },
    { id: "jazz-child", parentId: "jazz", genreId: "Q1234", name: "Jazz child", itemCount: 0 },
  ];

  it("keeps every occurrence of a seed genreId and its ancestors unmuted", () => {
    const result = buildMuseDemoNodes(synthetic);
    const byId = new Map(result.map((node) => [node.id, node]));
    for (const id of ["rock", "pop", "alt-under-rock", "alt-under-pop"]) {
      expect(byId.get(id)?.muted, id).not.toBe(true);
    }
    // Subtree totals: a parent carries at least its unmuted child's count.
    expect(byId.get("rock")!.itemCount).toBeGreaterThanOrEqual(byId.get("alt-under-rock")!.itemCount);
    expect(byId.get("pop")!.itemCount).toBeGreaterThanOrEqual(byId.get("alt-under-pop")!.itemCount);
  });

  it("mutes rows outside the Muse footprint", () => {
    const result = buildMuseDemoNodes(synthetic);
    const byId = new Map(result.map((node) => [node.id, node]));
    for (const id of ["jazz", "jazz-child"]) {
      expect(byId.get(id)?.muted, id).toBe(true);
      expect(byId.get(id)?.itemCount, id).toBe(0);
    }
  });

  it("mutes a user-added row that has no genreId instead of failing", () => {
    const userAdded: GenreTreeNode[] = [{ id: "new-1", parentId: null, name: "New", itemCount: 1 }];
    expect(buildMuseDemoNodes(userAdded)[0].muted).toBe(true);
  });
});
