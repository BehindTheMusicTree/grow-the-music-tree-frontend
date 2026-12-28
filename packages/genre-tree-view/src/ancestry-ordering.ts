import type { GenreAncestryLink, GenreAncestryNode } from "./ancestry-layout";

type Rows = readonly (readonly GenreAncestryNode[])[];
type Point = readonly [x: number, y: number];

const MAX_SWEEPS = 8;
const MAX_TRANSPOSE_PASSES = 4;
// Fraction of a row gap at which a horizontal run turns.
const TURN = 0.25;

const columnsOf = (rows: Rows) => new Map(rows.flatMap((row) => row.map(({ id }, index) => [id, index - (row.length - 1) / 2] as const)));
const rowsOf = (rows: Rows) => new Map(rows.flatMap((row, index) => row.map(({ id }) => [id, index] as const)));

/** A centred parent fans out around the intervening row, in destination order. */
export function assignLanes(rows: Rows, parentsByChild: ReadonlyMap<string, readonly string[]>) {
  const column = columnsOf(rows);
  const rowOf = rowsOf(rows);
  const laneCounts = { left: 0, right: 0 };
  const links = rows.flatMap((row, rowIndex) => {
    const direct = row.filter(({ id }) => parentsByChild.get(id)!.some((parent) => rowOf.get(parent) === rowIndex - 1));
    const axis = direct.length ? (column.get(direct[0].id)! + column.get(direct[direct.length - 1].id)!) / 2 : 0;
    const leftStart = laneCounts.left;
    const rowLinks = row.flatMap(({ id: childId }) => parentsByChild.get(childId)!.map((parentId): GenreAncestryLink => {
      if (rowIndex - rowOf.get(parentId)! === 1) return { parentId, childId, lane: null };
      const position = column.get(parentId)! || column.get(childId)! - axis;
      const side = position < 0 || (position === 0 && laneCounts.left < laneCounts.right) ? "left" : "right";
      return { parentId, childId, lane: { side, index: laneCounts[side]++ } };
    }));
    // Lane zero is innermost on either side, but destinations are visited left to right.
    return rowLinks.map((link) => link.lane?.side === "left"
      ? { ...link, lane: { ...link.lane, index: leftStart + laneCounts.left - 1 - link.lane.index } }
      : link);
  });
  return { links, laneCounts };
}

const orient = (a: Point, b: Point, c: Point) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));

function segmentsCross(a: Point, b: Point, c: Point, d: Point) {
  if (a[1] === b[1] && c[1] === d[1] && a[1] === c[1]) {
    return Math.min(Math.max(a[0], b[0]), Math.max(c[0], d[0])) - Math.max(Math.min(a[0], b[0]), Math.min(c[0], d[0])) > 1e-9;
  }
  return orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0;
}

/**
 * Counts pairs of drawn links that cross, in card columns and row indexes. It follows the way `routeAncestryLinks`
 * draws a link: a lane is blocked when a card of a row in between is within half a column of the parent, and
 * runs that share a height in one row gap count as crossing because they get distinct heights that then intersect.
 */
export function countAncestryCrossings(rows: Rows, parentsByChild: ReadonlyMap<string, readonly string[]>): number {
  const column = columnsOf(rows);
  const rowOf = rowsOf(rows);
  const { links } = assignLanes(rows, parentsByChild);
  const half = Math.max(...rows.map((row) => row.length)) / 2;
  const build = (link: GenreAncestryLink, points: Point[]) => {
    const xs = points.map(([x]) => x);
    return { link, points, left: Math.min(...xs), right: Math.max(...xs), top: points[0][1], bottom: points[points.length - 1][1] };
  };
  const paths = links.map((link) => {
    const { parentId, childId, lane } = link;
    const [px, py, cx, cy] = [column.get(parentId)!, rowOf.get(parentId)!, column.get(childId)!, rowOf.get(childId)!];
    if (lane === null) return build(link, [[px, py], [cx, cy]]);
    const blocked = rows.slice(py + 1, cy).some((row) => row.some(({ id }) => Math.abs(column.get(id)! - px) <= 0.5));
    // An outer link whose own column is free below the parent turns in the first gap and drops straight.
    const drops = cx !== px && !rows.slice(py + 1, cy).some((row) => row.some(({ id }) => Math.abs(column.get(id)! - cx) <= 0.5));
    if (blocked && drops) return build(link, [[px, py], [cx, py + TURN], [cx, cy]]);
    const end: Point[] = [[cx, cy - TURN], [cx, cy]];
    if (!blocked) return build(link, [[px, py], [px, cy - TURN], ...end]);
    const laneX = (lane.side === "left" ? -1 : 1) * (half + TURN * (lane.index + 1));
    return build(link, [[px, py], [px, py + TURN], [laneX, py + TURN], [laneX, cy - TURN], ...end]);
  });
  let crossings = 0;
  for (let i = 0; i < paths.length; i += 1) {
    for (let j = i + 1; j < paths.length; j += 1) {
      const [a, b] = [paths[i].link, paths[j].link];
      if (a.parentId === b.parentId || a.childId === b.childId || a.parentId === b.childId || a.childId === b.parentId) continue;
      const [p, q] = [paths[i], paths[j]];
      if (p.right < q.left || q.right < p.left || p.bottom < q.top || q.bottom < p.top) continue;
      for (let s = 0; s + 1 < paths[i].points.length; s += 1) {
        for (let t = 0; t + 1 < paths[j].points.length; t += 1) {
          if (segmentsCross(paths[i].points[s], paths[i].points[s + 1], paths[j].points[t], paths[j].points[t + 1])) crossings += 1;
        }
      }
    }
  }
  return crossings;
}

/** Reorders each row to reduce link crossings, starting from the given order, which also settles ties. */
export function reduceAncestryCrossings(initial: Rows, parentsByChild: ReadonlyMap<string, readonly string[]>): GenreAncestryNode[][] {
  const childrenByParent = new Map<string, string[]>();
  for (const [childId, parentIds] of parentsByChild) {
    for (const parentId of parentIds) childrenByParent.set(parentId, [...(childrenByParent.get(parentId) ?? []), childId]);
  }
  const count = (rows: Rows) => countAncestryCrossings(rows, parentsByChild);
  const signature = (rows: Rows) => rows.map((row) => row.map(({ id }) => id).join(",")).join("|");

  const current = initial.map((row) => [...row]);
  let best = current.map((row) => [...row]);
  let bestCount = count(best);
  const seen = new Set([signature(current)]);
  for (let sweep = 0; sweep < MAX_SWEEPS && bestCount > 0; sweep += 1) {
    const down = sweep % 2 === 0;
    const neighbours = down ? parentsByChild : childrenByParent;
    const order = current.map((_, index) => index).filter((index) => (down ? index > 0 : index < current.length - 1));
    if (!down) order.reverse();
    for (const index of order) {
      const column = columnsOf(current);
      const key = (id: string) => {
        const ids = neighbours.get(id) ?? [];
        return ids.length ? ids.reduce((sum, other) => sum + column.get(other)!, 0) / ids.length : column.get(id)!;
      };
      current[index] = [...current[index]].sort((a, b) => key(a.id) - key(b.id));
    }
    const sweepCount = count(current);
    if (sweepCount < bestCount) [best, bestCount] = [current.map((row) => [...row]), sweepCount];
    if (seen.has(signature(current))) break;
    seen.add(signature(current));
  }

  for (let pass = 0; pass < MAX_TRANSPOSE_PASSES && bestCount > 0; pass += 1) {
    let improved = false;
    for (const row of best) {
      for (let i = 0; i + 1 < row.length && bestCount > 0; i += 1) {
        [row[i], row[i + 1]] = [row[i + 1], row[i]];
        const swapped = count(best);
        if (swapped < bestCount) [bestCount, improved] = [swapped, true];
        else [row[i], row[i + 1]] = [row[i + 1], row[i]];
      }
    }
    if (!improved) break;
  }
  return best;
}
