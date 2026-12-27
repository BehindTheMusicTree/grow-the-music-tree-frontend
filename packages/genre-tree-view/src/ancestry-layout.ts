import { assignLanes, reduceAncestryCrossings } from "./ancestry-ordering";
import type { GenreNodeStyle } from "./types";

export interface GenreAncestryNode extends GenreNodeStyle {
  id: string;
  name: string;
}

export interface GenreAncestryEdge {
  parentId: string;
  childId: string;
}

/** Gives each horizontal run in one row gap its own turn slot; the longest run turns closest to the card. */
export function assignTurnSlots(segments: readonly { key: string; from: number; to: number }[]): Map<string, number> {
  const sorted = [...segments].sort((a, b) => Math.abs(b.to - b.from) - Math.abs(a.to - a.from) || a.key.localeCompare(b.key));
  return new Map(sorted.map(({ key }, slot) => [key, slot]));
}

export interface GenreAncestryLink extends GenreAncestryEdge {
  lane: { readonly side: "left" | "right"; readonly index: number } | null;
}

export function layoutAncestry(currentId: string, nodes: readonly GenreAncestryNode[], edges: readonly GenreAncestryEdge[]) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  if (!byId.has(currentId) || byId.size !== nodes.length) throw new Error("Invalid ancestry nodes");
  const parents = new Map(nodes.map(({ id }) => [id, new Set<string>()]));
  const remainingChildren = new Map(nodes.map(({ id }) => [id, 0]));
  for (const { childId, parentId } of edges) {
    const direct = parents.get(childId);
    const count = remainingChildren.get(parentId);
    if (!direct || count === undefined) throw new Error("Unknown ancestry endpoint");
    if (direct.has(parentId)) continue;
    direct.add(parentId);
    remainingChildren.set(parentId, count + 1);
  }

  const leaves = nodes.filter(({ id }) => remainingChildren.get(id) === 0);
  if (leaves.some(({ id }) => id !== currentId)) throw new Error("Disconnected ancestry");
  const queue = leaves.map(({ id }) => id);
  const rank = new Map([[currentId, 0]]);
  let topRank = 0;
  for (let index = 0; index < queue.length; index += 1) {
    const id = queue[index];
    const level = rank.get(id)!;
    topRank = Math.max(topRank, level);
    for (const parentId of parents.get(id)!) {
      rank.set(parentId, Math.max(rank.get(parentId) ?? 0, level + 1));
      const remaining = remainingChildren.get(parentId)! - 1;
      remainingChildren.set(parentId, remaining);
      if (remaining === 0) queue.push(parentId);
    }
  }
  if (queue.length !== nodes.length) throw new Error("Cyclic ancestry");

  const rows: GenreAncestryNode[][] = [];
  for (const id of queue) {
    // Roots can move up without changing the order of any direct parent and child.
    const level = parents.get(id)!.size === 0 ? topRank : rank.get(id)!;
    rank.set(id, level);
    (rows[level] ??= []).push(byId.get(id)!);
  }
  const compare = (a: string, b: string) => byId.get(a)!.name.localeCompare(byId.get(b)!.name) || a.localeCompare(b);
  rows.reverse().forEach((row) => row.sort((a, b) => compare(a.id, b.id)));
  const parentsByChild = new Map([...parents].map(([id, ids]) => [id, [...ids].sort(compare)]));
  const ordered = reduceAncestryCrossings(rows, parentsByChild);
  const { links, laneCounts } = assignLanes(ordered, parentsByChild);
  const rowOf = new Map(ordered.flatMap((row, index) => row.map(({ id }) => [id, index] as const)));
  // Lanes that start below a row or end above one share that row gap; the busiest gap sets the room needed.
  const gapUse = new Map<string, number>();
  for (const { parentId, childId, lane } of links) {
    if (lane === null) continue;
    for (const key of [`start-${rowOf.get(parentId)}`, `end-${rowOf.get(childId)}`]) gapUse.set(key, (gapUse.get(key) ?? 0) + 1);
  }
  const turnSlots = Math.max(0, ...gapUse.values());
  return { rows: ordered, links, parentsByChild, laneCounts, turnSlots };
}
