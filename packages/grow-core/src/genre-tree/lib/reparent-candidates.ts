import type { GenreUuid } from "../schemas/ids";
import type { GenreSelectionNode } from "../useGenreSelection";

/**
 * Genres a genre can move under: not itself, not its current parent, and not a descendant (which would form a cycle).
 */
export const getReparentCandidates = (nodes: GenreSelectionNode[], genreUuid: GenreUuid): GenreSelectionNode[] => {
  const parentUuidByUuid = new Map(nodes.map((node) => [node.uuid, node.displayParentId]));
  const currentParentUuid = parentUuidByUuid.get(genreUuid);

  const isDescendant = (uuid: string): boolean => {
    const seen = new Set<string>();
    let ancestorUuid = parentUuidByUuid.get(uuid);
    while (ancestorUuid && !seen.has(ancestorUuid)) {
      if (ancestorUuid === genreUuid) return true;
      seen.add(ancestorUuid);
      ancestorUuid = parentUuidByUuid.get(ancestorUuid);
    }
    return false;
  };

  return nodes.filter((node) => node.uuid !== genreUuid && node.uuid !== currentParentUuid && !isDescendant(node.uuid));
};
