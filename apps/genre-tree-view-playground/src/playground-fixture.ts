import type { GenreTreeNode } from "@behindthemusictree/genre-tree-view";
import { withGenreIds } from "./muse-demo";

export type PlaygroundFixture = "world" | "control";

export function resolveFixture(search: string): PlaygroundFixture {
  const values = new URLSearchParams(search).getAll("fixture");
  if (values.length === 0) return "world";
  if (values.length !== 1 || (values[0] !== "world" && values[0] !== "control")) {
    throw new Error(`Expected exactly one fixture=world or fixture=control, got: ${values.join(", ") || "(empty)"}`);
  }
  return values[0];
}

/** Loads the selected dataset only: the other JSON is never fetched or bundled into this chunk. */
export function loadFixture(fixture: PlaygroundFixture): Promise<GenreTreeNode[]> {
  return fixture === "world"
    ? import("./fixtures/genre-tree.json").then((m) => withGenreIds(m.default as GenreTreeNode[]))
    : import("./fixtures/gesture-control.json").then((m) => withGenreIds(m.default as GenreTreeNode[]));
}
