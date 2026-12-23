import { assignTurnSlots, type GenreAncestryLink } from "./ancestry-layout";

export const LANE_WIDTH = 12;
export const LANE_TURN = 6;
export const LANE_STEP = 4;
const CARD_CLEARANCE = 2;
const PORT_MARGIN = 8;

export interface AncestryAnchor {
  left: number;
  right: number;
  x: number;
  top: number;
  bottom: number;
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
    // Ports spread over the card's width so that many parents stay distinguishable.
    const spacing = Math.min(12, (child.right - child.left - 2 * PORT_MARGIN) / Math.max(1, group.length - 1));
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
    if (link.lane === null) {
      const bend = (parent.bottom + child.top) / 2;
      return `M${parent.x},${parent.bottom} C${parent.x},${bend} ${x},${bend} ${x},${child.top}`;
    }
    const { blocked, laneX } = routes.get(link)!;
    const turnY = child.top - (LANE_TURN + endSlot.get(keyOf(link))! * LANE_STEP);
    if (!blocked) return `M${parent.x},${parent.bottom} V${turnY} H${x} V${child.top}`;
    const startTurn = LANE_TURN + startSlot.get(keyOf(link))! * LANE_STEP;
    return `M${parent.x},${parent.bottom} v${startTurn} H${laneX} V${turnY} H${x} V${child.top}`;
  });
}
