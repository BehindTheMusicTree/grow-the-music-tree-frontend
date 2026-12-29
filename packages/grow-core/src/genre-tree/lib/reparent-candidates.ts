import type { GenreUuid } from "../schemas/ids";
import type { GenreSelectionNode } from "../useGenreSelection";
import { getDescendantUuids, occurrenceIdOf, type GenreClassification } from "./classification";

/**
 * Genres a genre can move under: global ones, not itself, and not a descendant through any path (which would form
 * a cycle). A direct parent stays allowed: a move only shows after the next import, so picking it cancels one.
 */
export const getReparentCandidates = (
  classification: GenreClassification,
  genreUuid: GenreUuid,
): GenreSelectionNode[] => {
  const excluded = new Set<string>([
    genreUuid,
    ...getDescendantUuids(classification, genreUuid),
  ]);
  return Array.from(classification.nodesByUuid.values()).filter(
    (node) => node.treeName === "global" && !excluded.has(node.uuid),
  );
};

/** What a move of the genre replaces: nothing for a root, else its one classification parent. */
export type ReparentSource =
  | { kind: "root" }
  | { kind: "parent"; uuid: string }
  | { kind: "disabled"; reason: string };

export const getReparentSource = (classification: GenreClassification, genreUuid: string): ReparentSource => {
  const node = classification.nodesByUuid.get(genreUuid);
  if (!node) return { kind: "disabled", reason: "This genre is not placed in the tree." };
  if (node.treeName !== "global") return { kind: "disabled", reason: "Only global genres can be moved." };
  const [parent, ...others] = classification.parentIdsByChild.get(genreUuid) ?? [];
  if (parent === undefined) return { kind: "root" };
  if (others.length > 0) return { kind: "disabled", reason: "A genre with several parents cannot be moved." };
  if (classification.successionLinkKeys.has(occurrenceIdOf([parent, genreUuid]))) {
    return { kind: "disabled", reason: "A genre that succeeds its parent cannot be moved." };
  }
  return { kind: "parent", uuid: parent };
};
