import { assignTurnSlots, type GenreAncestryLink } from "./ancestry-layout";

import { MINI_NODE_DIAMETER } from "./constants";

export const LANE_WIDTH = 12;
export const LANE_TURN = 12;
export const LANE_STEP = 4;
const CARD_CLEARANCE = 2;
const RADIUS = MINI_NODE_DIAMETER / 2;

export interface AncestryAnchor {
  left: number;
  right: number;
  x: number;
  top: number;
  bottom: number;
}

/** An outer link can take the same S shape as adjacent-row links, finished high enough to pass beside the
 * intervening nodes, then drop straight. Returns where that S ends, or null when a node is in the way of the drop. */
function outerSweepEnd(parent: AncestryAnchor, x: number, y: number, cards: AncestryAnchor[]) {
  if (x === parent.x) return null;
  const direction = Math.sign(x - parent.x);
  let end = y;
  for (const card of cards) {
    if (card.top < parent.bottom || card.bottom > y) continue;
    const near = direction > 0 ? card.left - CARD_CLEARANCE : card.right + CARD_CLEARANCE;
    // Past the destination column, neither the S nor the drop can reach it.
    if (direction * (near - x) > 0) continue;
    const edge = direction > 0 ? card.right + CARD_CLEARANCE : card.left - CARD_CLEARANCE;
    // Share of the horizontal travel needed to pass the card.
    const across = (edge - parent.x) / (x - parent.x);
    if (across >= 1) return null;
    if (across <= 0) continue;
    // With both controls at mid height, x progresses as 3t² - 2t³ (inverted here) and y as 1.5t(1 - t) + t³.
    const t = 0.5 - Math.sin(Math.asin(1 - 2 * across) / 3);
    end = Math.min(end, parent.bottom + (card.top - parent.bottom) / (1.5 * t * (1 - t) + t ** 3));
  }
  return end;
}

/**
 * Turns measured card boxes into one SVG path per link. Pure, so the routing is testable without a layout engine.
 * `lanePadding` is the canvas padding that holds each side's lanes and `canvasWidth` its client width.
 */
export function routeAncestryLinks(
  links: readonly GenreAncestryLink[],
  anchors: ReadonlyMap<string, AncestryAnchor>,
  lanePadding: { left: number; right: number },
  canvasWidth: number,
): string[] {
  type Link = GenreAncestryLink;
  const cards = [...anchors.values()];
  const keyOf = ({ parentId, childId }: Link) => `${parentId}>${childId}`;
  const routes = new Map(links.map((link) => {
    const parent = anchors.get(link.parentId)!;
    const { lane } = link;
    if (lane === null) return [link, { blocked: false, laneX: parent.x, approachX: parent.x }] as const;
    // Only cards between the parent's row and the child's row can block the straight descent.
    const child = anchors.get(link.childId)!;
    const blocked = cards.some((card) =>
      card.top >= parent.bottom && card.bottom <= child.top &&
      parent.x >= card.left - CARD_CLEARANCE && parent.x <= card.right + CARD_CLEARANCE,
    );
    const inset = lanePadding[lane.side] - (lane.index + 1) * LANE_WIDTH;
    const laneX = lane.side === "left" ? inset : canvasWidth - inset;
    return [link, { blocked, laneX, approachX: blocked ? laneX : parent.x }] as const;
  }));

  const incoming = new Map<string, Link[]>();
  for (const link of links) {
    const group = incoming.get(link.childId);
    if (group) group.push(link);
    else incoming.set(link.childId, [link]);
  }
  const targetX = new Map<Link, number>();
  for (const [childId, group] of incoming) {
    group.sort((a, b) => routes.get(a)!.approachX - routes.get(b)!.approachX || a.parentId.localeCompare(b.parentId));
    const child = anchors.get(childId)!;
    // Spread incoming branches along the upper arc, leaving the sides clear.
    const spacing = Math.min(10, (MINI_NODE_DIAMETER - 4) / Math.max(1, group.length - 1));
    group.forEach((link, index) => targetX.set(link, child.x + (index - (group.length - 1) / 2) * spacing));
  }

  // Runs turning in the same row gap get distinct heights so that none is drawn over another.
  const endGroups = new Map<string, { key: string; from: number; to: number }[]>();
  const startGroups = new Map<string, { key: string; from: number; to: number }[]>();
  const addRun = (groups: typeof endGroups, rowTop: number, run: { key: string; from: number; to: number }) => {
    const group = groups.get(String(rowTop));
    if (group) group.push(run);
    else groups.set(String(rowTop), [run]);
  };
  for (const link of links) {
    if (link.lane === null) continue;
    const { blocked, laneX, approachX } = routes.get(link)!;
    const key = keyOf(link);
    addRun(endGroups, anchors.get(link.childId)!.top, { key, from: approachX, to: targetX.get(link)! });
    if (blocked) addRun(startGroups, anchors.get(link.parentId)!.bottom, { key, from: anchors.get(link.parentId)!.x, to: laneX });
  }
  const endSlot = new Map([...endGroups.values()].flatMap((group) => [...assignTurnSlots(group)]));
  const startSlot = new Map([...startGroups.values()].flatMap((group) => [...assignTurnSlots(group)]));

  return links.map((link) => {
    const parent = anchors.get(link.parentId)!;
    const child = anchors.get(link.childId)!;
    const x = targetX.get(link)!;
    const y = child.top + RADIUS - Math.sqrt(RADIUS ** 2 - (x - child.x) ** 2);
    const start = `M${parent.x},${parent.bottom}`;
    if (link.lane === null) {
      const bend = (parent.bottom + child.top) / 2;
      return `${start} C${parent.x},${bend} ${x},${bend} ${x},${y}`;
    }
    const { blocked, approachX } = routes.get(link)!;
    const sweepEnd = blocked ? outerSweepEnd(parent, x, y, cards) : null;
    if (sweepEnd !== null) {
      const bend = (parent.bottom + sweepEnd) / 2;
      return `${start} C${parent.x},${bend} ${x},${bend} ${x},${sweepEnd} V${y}`;
    }
    const turnY = child.top - (LANE_TURN + endSlot.get(keyOf(link))! * LANE_STEP);
    const finish = `V${turnY - LANE_TURN} C${approachX},${turnY} ${x},${turnY} ${x},${y}`;
    if (!blocked) return `${start} ${finish}`;
    const startY = parent.bottom + LANE_TURN + startSlot.get(keyOf(link))! * LANE_STEP;
    return `${start} C${parent.x},${startY} ${approachX},${startY} ${approachX},${startY + LANE_TURN} ${finish}`;
  });
}
