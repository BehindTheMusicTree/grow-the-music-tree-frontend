import type { GenreSelectionEdge, GenreSelectionNode } from "./useGenreSelection";
import { makeGenreUuid } from "./testing";

// Test fixture of every classification shape: several paths, an expression edge, a succession edge, an untyped
// edge, and an unaccepted root sharing a child with an accepted one.
export const CLASSIFICATION_GENRES = {
  P: "Mainstream Pop",
  R: "Rock",
  W: "World",
  F: "France",
  B: "Brazil",
  X: "Fusion",
  K: "Punk",
  Q: "Post-punk",
  N: "Legacy",
  U: "Unaccepted",
  V: "Shared child",
} as const;

export type ClassificationKey = keyof typeof CLASSIFICATION_GENRES;

export const classificationUuid = (key: ClassificationKey): string => makeGenreUuid(`classification-${key}`);

const ROOT_OF: Partial<Record<ClassificationKey, ClassificationKey>> = {
  P: "P", R: "R", W: "W", F: "W", B: "W", K: "R", Q: "R", V: "R", U: "U",
};

export const classificationNodes = (
  overrides: Partial<Record<ClassificationKey, Partial<GenreSelectionNode>>> = {},
): GenreSelectionNode[] =>
  (Object.keys(CLASSIFICATION_GENRES) as ClassificationKey[]).map((key) => {
    const rootKey = ROOT_OF[key];
    return {
      uuid: classificationUuid(key),
      name: CLASSIFICATION_GENRES[key],
      treeName: key === "X" ? "regional" : "global",
      displayParentId: null,
      rootId: null,
      classificationRootId: rootKey ? classificationUuid(rootKey) : null,
      scene: null,
      isUnacceptedRoot: key === "U",
      tmtId: null,
      side: null,
      isUmbrella: false,
      wikidataId: null,
      viewsCount: 0,
      ...overrides[key],
    };
  });

const EDGES: [ClassificationKey, ClassificationKey, string | null][] = [
  ["W", "F", "classification"],
  ["W", "B", "classification"],
  ["F", "X", "classification"],
  ["B", "X", "classification"],
  ["R", "X", "expression"],
  ["R", "K", "classification"],
  ["K", "Q", "succession"],
  ["R", "N", null],
  ["U", "V", "classification"],
  ["K", "V", "classification"],
];

export const classificationEdges = (): GenreSelectionEdge[] =>
  EDGES.map(([parent, child, type]) => ({
    parentId: classificationUuid(parent),
    childId: classificationUuid(child),
    type,
  }));

/** The occurrence id of a path written as keys, e.g. `occurrenceOf("W", "F", "X")`. */
export const occurrenceOf = (...keys: ClassificationKey[]): string => keys.map(classificationUuid).join(".");
