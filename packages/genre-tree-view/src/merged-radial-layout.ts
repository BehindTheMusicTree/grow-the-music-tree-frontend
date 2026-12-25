import type { GenreGraphLink, GenreGraphNode } from "./types";

export interface MergedRadialLayoutOptions {
  /** Drawn at the center with its descendants only; null draws every root on the first ring. */
  focusNodeId: string | null;
  /** Root whose outgoing links are removed. Ignored under a focus. */
  collapsedRootId?: string;
  /** Smallest arc between two nodes of a ring. */
  minArc: number;
  /** Smallest distance between two rings. */
  ringGap: number;
}

export interface MergedRadialLayoutNode {
  node: GenreGraphNode;
  /** Longest path from the center; 0 is the focus, 1 the first ring. */
  rank: number;
  /** Radians clockwise from the top, in [0, 2π). */
  angle: number;
  x: number;
  y: number;
}

export interface MergedRadialLayout {
  nodes: MergedRadialLayoutNode[];
  links: GenreGraphLink[];
  radius: number;
}

const TAU = 2 * Math.PI;
const SWEEPS = 2;
const BISECTIONS = 60;

const normalize = (angle: number) => ((angle % TAU) + TAU) % TAU;

/** `ids` and everything reachable from them, parents before children. Callers have ruled out cycles. */
function topologicalOrder(ids: readonly string[], childrenById: ReadonlyMap<string, readonly string[]>): string[] {
  const visited = new Set<string>();
  const postOrder: string[] = [];
  const stack: { id: string; next: number }[] = [];
  for (const start of ids) {
    if (visited.has(start)) continue;
    visited.add(start);
    stack.push({ id: start, next: 0 });
    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      const child = childrenById.get(frame.id)![frame.next++];
      if (child === undefined) {
        postOrder.push(frame.id);
        stack.pop();
      } else if (!visited.has(child)) {
        visited.add(child);
        stack.push({ id: child, next: 0 });
      }
    }
  }
  return postOrder.reverse();
}

function assertAcyclic(childrenById: ReadonlyMap<string, readonly string[]>, parentsById: ReadonlyMap<string, readonly string[]>) {
  const pending = new Map(Array.from(parentsById, ([id, parents]) => [id, parents.length]));
  const ready = Array.from(pending).flatMap(([id, count]) => (count === 0 ? [id] : []));
  while (ready.length > 0) {
    const id = ready.pop()!;
    pending.delete(id);
    for (const child of childrenById.get(id)!) {
      const count = pending.get(child)! - 1;
      pending.set(child, count);
      if (count === 0) ready.push(child);
    }
  }
  if (pending.size === 0) return;
  // What is left also holds the descendants of a cycle; drop those to name only the cycle.
  let trimmed = true;
  while (trimmed) {
    trimmed = false;
    for (const id of pending.keys()) {
      if (childrenById.get(id)!.some((child) => pending.has(child))) continue;
      pending.delete(id);
      trimmed = true;
    }
  }
  throw new Error(`Genre graph has a cycle through: ${Array.from(pending.keys()).join(", ")}`);
}

/** Circular mean, or when the directions cancel, the bisector clockwise from the first one. */
function meanAngle(angles: readonly number[]): number {
  let x = 0;
  let y = 0;
  for (const angle of angles) {
    x += Math.cos(angle);
    y += Math.sin(angle);
  }
  if (Math.hypot(x, y) > 1e-9) return normalize(Math.atan2(y, x));
  const [first, ...others] = angles;
  const gap = Math.min(...others.map((angle) => normalize(angle - first) || TAU));
  return normalize(first + gap / 2);
}

/**
 * Angles closest (least squares) to `desired`, in its order, at least `minAngle` apart all around
 * the circle. `desired` is sorted and `desired.length * minAngle <= 2π`.
 */
function separate(desired: readonly number[], minAngle: number): number[] {
  const count = desired.length;
  // Cutting the circle at its largest gap turns it into a line starting after that gap.
  let start = 0;
  let largest = -1;
  for (let i = 0; i < count; i++) {
    const gap = i === 0 ? desired[0] + TAU - desired[count - 1] : desired[i] - desired[i - 1];
    if (gap > largest) {
      largest = gap;
      start = i;
    }
  }
  const targets = desired.map((_, i) => {
    const index = (start + i) % count;
    return desired[index] + (index < start ? TAU : 0) - i * minAngle;
  });

  // Pool adjacent violators: isotonic regression of the targets.
  const blocks: { sum: number; size: number }[] = [];
  for (const target of targets) {
    let block = { sum: target, size: 1 };
    while (blocks.length > 0 && blocks[blocks.length - 1].sum / blocks[blocks.length - 1].size >= block.sum / block.size) {
      const previous = blocks.pop()!;
      block = { sum: previous.sum + block.sum, size: previous.size + block.size };
    }
    blocks.push(block);
  }
  let fitted = blocks.flatMap(({ sum, size }) => Array<number>(size).fill(sum / size));

  // Keeps the last node minAngle before the first one, one turn later.
  const window = Math.max(0, TAU - count * minAngle);
  if (fitted[count - 1] - fitted[0] > window) {
    let low = fitted[0] - window;
    let high = fitted[count - 1];
    for (let step = 0; step < BISECTIONS; step++) {
      const from = (low + high) / 2;
      let slope = 0;
      fitted.forEach((value, i) => {
        if (value < from) slope += from - targets[i];
        else if (value > from + window) slope += from + window - targets[i];
      });
      if (slope > 0) high = from;
      else low = from;
    }
    fitted = fitted.map((value) => Math.min(Math.max(value, low), low + window));
  }

  const result = new Array<number>(count);
  fitted.forEach((value, i) => {
    result[(start + i) % count] = normalize(value + i * minAngle);
  });
  return result;
}

/**
 * Radial layered layout of a genre DAG: every genre once, its rank the longest path from the center,
 * its angle drawn from all its parents, so no parent is preferred.
 */
export function computeMergedRadialLayout(
  nodes: readonly GenreGraphNode[],
  links: readonly GenreGraphLink[],
  { focusNodeId, collapsedRootId, minArc, ringGap }: MergedRadialLayoutOptions,
): MergedRadialLayout {
  const order = new Map(nodes.map((node, i) => [node.id, i]));
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const byInputOrder = (a: string, b: string) => order.get(a)! - order.get(b)!;

  const parentSets = new Map(nodes.map((node) => [node.id, new Set<string>()]));
  for (const { parentId, childId } of links) {
    const unknown = [parentId, childId].filter((id) => !byId.has(id));
    if (unknown.length > 0) throw new Error(`Genre link ${parentId} > ${childId} has unknown node ${unknown.join(", ")}`);
    parentSets.get(childId)!.add(parentId);
  }
  const allParents = new Map(Array.from(parentSets, ([id, parents]) => [id, Array.from(parents).sort(byInputOrder)]));
  const allChildren = new Map(nodes.map((node) => [node.id, [] as string[]]));
  for (const node of nodes) for (const parentId of allParents.get(node.id)!) allChildren.get(parentId)!.push(node.id);
  assertAcyclic(allChildren, allParents);

  if (focusNodeId !== null && !byId.has(focusNodeId)) throw new Error(`Unknown merged focus node "${focusNodeId}"`);
  const childrenById =
    focusNodeId === null && collapsedRootId !== undefined && allParents.get(collapsedRootId)?.length === 0
      ? new Map(allChildren).set(collapsedRootId, [])
      : allChildren;
  const starts =
    focusNodeId === null ? nodes.filter((node) => allParents.get(node.id)!.length === 0).map((node) => node.id) : [focusNodeId];
  const visible = topologicalOrder(starts, childrenById);
  const visibleIds = new Set(visible);

  const parentsById = new Map(visible.map((id) => [id, [] as string[]]));
  for (const id of visible.slice().sort(byInputOrder)) {
    for (const child of childrenById.get(id)!) parentsById.get(child)!.push(id);
  }

  const ranks = new Map<string, number>();
  for (const id of visible) {
    const parents = parentsById.get(id)!;
    ranks.set(id, parents.length === 0 ? (id === focusNodeId ? 0 : 1) : 1 + Math.max(...parents.map((p) => ranks.get(p)!)));
  }
  const rings: string[][] = [];
  for (const id of visible) {
    const rank = ranks.get(id)!;
    if (rank > 0) (rings[rank - 1] ??= []).push(id);
  }
  const radii: number[] = [];
  for (const ring of rings) radii.push(Math.max((radii[radii.length - 1] ?? 0) + ringGap, (ring.length * minArc) / TAU));

  const angles = new Map<string, number>();
  const byName = (a: string, b: string) => byId.get(a)!.name.localeCompare(byId.get(b)!.name) || a.localeCompare(b);
  const place = (ringIndex: number, desired: (id: string) => number) => {
    const wanted = new Map(rings[ringIndex].map((id) => [id, desired(id)]));
    const sorted = rings[ringIndex].slice().sort((a, b) => wanted.get(a)! - wanted.get(b)! || byName(a, b));
    separate(
      sorted.map((id) => wanted.get(id)!),
      minArc / radii[ringIndex],
    ).forEach((angle, i) => angles.set(sorted[i], angle));
  };

  if (rings.length > 0) {
    // The first ring anchors the others: each node takes a sector proportional to what it reaches,
    // a genre reached from k of them counting 1/k for each.
    const anchors = rings[0].slice().sort(byInputOrder);
    const reached = anchors.map((id) => topologicalOrder([id], childrenById));
    const reachCount = new Map<string, number>();
    for (const ids of reached) for (const id of ids) reachCount.set(id, (reachCount.get(id) ?? 0) + 1);
    const weights = reached.map((ids) => ids.reduce((sum, id) => sum + 1 / reachCount.get(id)!, 0));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    const sectors = new Map<string, number>();
    let from = 0;
    anchors.forEach((id, i) => {
      const span = (TAU * weights[i]) / total;
      sectors.set(id, from + span / 2);
      from += span;
    });
    place(0, (id) => sectors.get(id)!);
  }

  // The focus is at the center, so it has no angle to give its children.
  const fromParents = (id: string) =>
    meanAngle(parentsById.get(id)!.flatMap((parent) => (parent === focusNodeId ? [] : [angles.get(parent)!])));
  const fromChildren = (id: string) => {
    const children = childrenById.get(id)!.filter((child) => visibleIds.has(child));
    return children.length === 0 ? angles.get(id)! : meanAngle(children.map((child) => angles.get(child)!));
  };
  const down = () => {
    for (let i = 1; i < rings.length; i++) place(i, fromParents);
  };
  down();
  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    for (let i = rings.length - 2; i > 0; i--) place(i, fromChildren);
    down();
  }

  const laidOut = nodes.flatMap((node): MergedRadialLayoutNode[] => {
    if (!visibleIds.has(node.id)) return [];
    const rank = ranks.get(node.id)!;
    if (rank === 0) return [{ node, rank, angle: 0, x: 0, y: 0 }];
    const angle = angles.get(node.id)!;
    const radius = radii[rank - 1];
    return [{ node, rank, angle, x: radius * Math.sin(angle), y: -radius * Math.cos(angle) }];
  });
  const drawnLinks = laidOut.flatMap(({ node }) =>
    parentsById.get(node.id)!.map((parentId) => ({ parentId, childId: node.id })),
  );
  return { nodes: laidOut, links: drawnLinks, radius: radii[radii.length - 1] ?? 0 };
}
