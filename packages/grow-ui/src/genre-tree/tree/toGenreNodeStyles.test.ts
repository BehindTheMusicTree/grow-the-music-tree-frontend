import { describe, it, expect } from "vitest";
import type { GenreNodeRelations } from "@behindthemusictree/genre-tree-view";
import { GenreUuidSchema } from "@behindthemusictree/grow-core/genre-tree";
import { toGenreNodeStyles } from "./toGenreNodeStyles";

const POP = "00000000-0000-4000-8000-000000000001";
const ROCK = "00000000-0000-4000-8000-000000000002";
const DANCE = "00000000-0000-4000-8000-000000000003";

const node = (id: string) => ({ id, parentId: null, name: id, itemCount: 1 });
const drawn = (id: string, fill: string) => ({ node: node(id), fill, textColor: "#000000" });

describe("toGenreNodeStyles", () => {
  it("returns an empty map without relations", () => {
    expect(toGenreNodeStyles(null).size).toBe(0);
  });

  it("keys each drawn genre (selected, parent, children, ancestors) by its genre uuid", () => {
    const relations = {
      ...drawn(POP, "#111111"),
      parentNode: drawn(ROCK, "#222222"),
      childNodes: [drawn(DANCE, "#333333")],
      ancestorNodes: [drawn(ROCK, "#222222")],
    } as GenreNodeRelations;
    const styles = toGenreNodeStyles(relations);
    expect(styles.get(GenreUuidSchema.parse(POP))).toEqual({ fill: "#111111", textColor: "#000000" });
    expect(styles.get(GenreUuidSchema.parse(ROCK))).toEqual({ fill: "#222222", textColor: "#000000" });
    expect(styles.get(GenreUuidSchema.parse(DANCE))).toEqual({ fill: "#333333", textColor: "#000000" });
    expect(styles.size).toBe(3);
  });

  it("skips a drawn entry whose id is not a genre uuid", () => {
    const relations = { ...drawn(POP, "#111111"), parentNode: drawn("pl-not-a-uuid", "#222222"), childNodes: [], ancestorNodes: [] } as GenreNodeRelations;
    expect([...toGenreNodeStyles(relations).keys()]).toEqual([GenreUuidSchema.parse(POP)]);
  });
});
