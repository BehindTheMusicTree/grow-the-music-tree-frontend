import type { GenreTreeNode } from "@behindthemusictree/genre-tree-view";

export const MIN_DEMO_ITEM_COUNT = 50;
export const MAX_DEMO_ITEM_COUNT = 10000;

/** Deterministic pseudo-realistic track count for demo nodes, spread across
 * [MIN_DEMO_ITEM_COUNT, MAX_DEMO_ITEM_COUNT] via a large prime multiplier so nearby seeds
 * don't cluster together. */
export function demoItemCount(seed: number): number {
  return MIN_DEMO_ITEM_COUNT + ((seed * 9973) % (MAX_DEMO_ITEM_COUNT - MIN_DEMO_ITEM_COUNT + 1));
}

/** Turns nodes carrying only their own counts into the subtree totals `GenreTreeNode.itemCount`
 * requires: each node's count plus all its descendants'. */
export function withSubtreeTotals<T extends GenreTreeNode>(ownCountNodes: T[]): T[] {
  const totalById = new Map(ownCountNodes.map((n) => [n.id, n.itemCount]));
  const parentById = new Map(ownCountNodes.map((n) => [n.id, n.parentId]));
  for (const node of ownCountNodes) {
    for (let id = parentById.get(node.id); id; id = parentById.get(id)) {
      totalById.set(id, totalById.get(id)! + node.itemCount);
    }
  }
  return ownCountNodes.map((n) => ({ ...n, itemCount: totalById.get(n.id)! }));
}

/** genreIds of the Muse-associated genres: alternative, progressive, space, art and hard rock. */
export const MUSE_DEMO_GENRE_IDS = ["Q11366", "Q49451", "Q236913", "Q217467", "Q83270"];

/** Fixture rows are checked once at load (withGenreIds). A row the user adds in the playground has
 * no genreId, belongs to no genre, and is muted like any other outsider. */
export function buildMuseDemoNodes(nodes: GenreTreeNode[]): GenreTreeNode[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const retainedIds = new Set<string>();
  const centerNode = nodes.find((node) => node.name === "Mainstream Pop");
  if (centerNode) retainedIds.add(centerNode.id);

  // Every occurrence of a seed genre keeps its own ancestor chain, not just the first one found.
  const seedGenreIds = new Set<string>(MUSE_DEMO_GENRE_IDS);
  const seeds = nodes.filter((node) => node.genreId !== undefined && seedGenreIds.has(node.genreId));
  for (const seed of seeds) {
    let node: GenreTreeNode | undefined = seed;
    while (node) {
      retainedIds.add(node.id);
      node = node.parentId ? byId.get(node.parentId) : undefined;
    }
  }

  // Mirrors artist selection in the app: nothing is pruned, genres outside the footprint are
  // muted and carry no artist count (so they size at the minimum).
  const marked: GenreTreeNode[] = nodes.map((node) => {
    if (!retainedIds.has(node.id)) return { ...node, muted: true, itemCount: 0 };
    let hash = 0;
    for (const char of node.id) hash = (hash * 31 + char.charCodeAt(0)) % 9973;
    return { ...node, itemCount: demoItemCount(hash) };
  });
  return withSubtreeTotals(marked);
}

/** Gives every fixture row a genreId, failing fast on a row with neither a genreId nor a wikidataId.
 * The control fixture has no genreId column: its wikidataId is the identifier the Muse seeds use. */
export function withGenreIds(nodes: GenreTreeNode[]): GenreTreeNode[] {
  return nodes.map((node) => {
    if (node.genreId !== undefined) return node;
    if (typeof node.wikidataId !== "string" || node.wikidataId === "") {
      throw new Error(`Fixture row "${node.id}" has neither genreId nor wikidataId`);
    }
    return { ...node, genreId: node.wikidataId };
  });
}
