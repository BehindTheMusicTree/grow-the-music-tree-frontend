import type { GenreSelectionNode } from "./useGenreSelection";

export interface WorldSubtreeProjection {
  /** Nodes the tree draws: the accepted nodes, minus the root's descendants while it is collapsed. */
  displayNodes: GenreSelectionNode[];
  /** The root UUID drawn at maximum radius while collapsed; null when absent or expanded. */
  maxRadiusRootId: string | null;
  /** The root's descendants, excluding the root itself. */
  descendantUuids: ReadonlySet<string>;
  /** The root's UUID when it is among the accepted nodes; null otherwise. */
  rootUuid: string | null;
}

/**
 * Projects the accepted nodes for the tree. The root is found by its Wikidata identifier and its descendants
 * through `displayParentId`; the full node list stays untouched for search, details and counts.
 */
export function projectWorldSubtree(
  nodes: readonly GenreSelectionNode[],
  rootWikidataId: string | undefined,
  expanded: boolean,
): WorldSubtreeProjection {
  const root = rootWikidataId === undefined ? undefined : nodes.find((node) => node.wikidataId === rootWikidataId);
  if (!root) return { displayNodes: [...nodes], maxRadiusRootId: null, descendantUuids: new Set(), rootUuid: null };

  const childrenByParent = new Map<string, string[]>();
  for (const node of nodes) {
    if (node.displayParentId === null) continue;
    const siblings = childrenByParent.get(node.displayParentId) ?? [];
    siblings.push(node.uuid);
    childrenByParent.set(node.displayParentId, siblings);
  }

  // The root is marked visited up front so a cycle through it cannot pull it into its own descendants.
  const descendantUuids = new Set<string>();
  const visited = new Set<string>([root.uuid]);
  const pending = [root.uuid];
  while (pending.length > 0) {
    for (const childUuid of childrenByParent.get(pending.pop()!) ?? []) {
      if (visited.has(childUuid)) continue;
      visited.add(childUuid);
      descendantUuids.add(childUuid);
      pending.push(childUuid);
    }
  }

  if (expanded) return { displayNodes: [...nodes], maxRadiusRootId: null, descendantUuids, rootUuid: root.uuid };
  return {
    displayNodes: nodes.filter((node) => !descendantUuids.has(node.uuid)),
    maxRadiusRootId: root.uuid,
    descendantUuids,
    rootUuid: root.uuid,
  };
}
