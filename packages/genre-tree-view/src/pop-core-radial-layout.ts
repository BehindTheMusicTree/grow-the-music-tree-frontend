import { dotLabelCandidates, placeLabels, type Box, type DotLabelCandidate, type LabelPlacementItem } from "@behindthemusictree/ui";
import * as d3 from "d3";

import { createDeferredClick, type DeferredClick } from "./defer-click";
import { svgLabelHalo } from "./label-halo-style";
import { recordRadialLabel } from "./radial-label";
import { GenreTreeAction, GenreTreeNode, GenreTreePlayState } from "./types";
import {
  addReparentTargetOverlay,
  buildTreeHierarchyStructure,
} from "./NodeHelper";
import {
  ACCENT_COLOR,
  ItemCountRange,
  MAX_NODE_WIDTH,
  NODE_DOT_LABEL_GAP,
  NODE_LAYOUT_SLOT_RADIUS,
  POP_SECTOR_TINT_RATIO,
  POP_TREE_DEPTH_RADIAL_SPACING,
  RADIAL_CORE_LINK_TINT_RATIO,
  RADIAL_POP_LINK_TINT_RATIO,
  SURFACE_BORDER_COLOR,
  TEXT_COLOR,
  calculateRootLabelFontSize,
  TEXT_MUTED_COLOR,
  calculateLinkWidth,
  calculateNodeBorderWidth,
  calculateNodeDotRadius,
  calculateSelectedNodeBorderWidth,
  calculateLabelFontSizeAtZoom,
  calculateLabelRank,
  MUTED_LABEL_TIER,
  calculateNodeFontSize,
  getItemCountRange,
  isLabelRankedForZoom,
  LABEL_LOCAL_CELL_PX,
  LABEL_LOCAL_MIN_ZOOM,
  LABEL_LOCAL_QUOTA,
  grayscaleHex,
  linkStrokeOpacity,
  tintSurface,
} from "./constants";

type D3Node = d3.HierarchyNode<GenreTreeNode>;
type D3Selection = d3.Selection<SVGGElement, unknown, null, undefined>;

// Angular width of the wedge a pop subtree fans out into, centered on its own root's direction —
// narrower than the root's own full sector so it never touches a neighboring root's wedge,
// matching the gutter every other radial-wheel element keeps from its neighbors.
export const POP_WEDGE_SPAN_DEGREES = 80;

// Margin (px) added past POP_CORE_NODE_CLEARANCE, so a pop subtree's deepest node never sits
// flush against the circle it must clear.
export const POP_SUBTREE_OUTER_MARGIN = 24;

// Room (px) reserved for the deepest node of a pop branch or of the center subtree before the
// mainstream circle. Well under half the widest card: this wheel draws dots, so half a card
// width left a gap of several hundred pixels.
export const POP_CORE_NODE_CLEARANCE = MAX_NODE_WIDTH * 0.175;

// A pop hierarchy (per buildPopHierarchy/splitRootGroupBySide) is rooted at the pop child, which
// is always the ring root's direct child — i.e. always absolute depth 1 in the whole tree,
// regardless of which root it belongs to.
const POP_HIERARCHY_ROOT_ABSOLUTE_DEPTH = 1;
const DOT_RADIUS_TRANSITION_MS = 250;

/** The radius (px, from the wheel's true center) for a node at `depth` steps below the ring roots'
 * own circle (`coreRootCircleRadius`) — the single formula every radial depth (ring roots, their
 * pop branches, and the center "Mainstream Pop" subtree) shares, so that any two nodes at the same
 * absolute depth always land on the same circle regardless of which branch/subtree they belong to. */
export function getRadialDepthRadius(
  depth: number,
  coreRootCircleRadius: number,
  depthSpacing: number,
): number {
  return coreRootCircleRadius + depth * depthSpacing;
}

/** Builds the pop subtree's hierarchy, rooted at the pop child (root not included) — thin wrapper
 * over buildTreeHierarchyStructure so callers of this module don't need to import NodeHelper
 * directly just for this one call. */
// splitRootGroupBySide (pop-core-split.ts) returns the pop subtree rooted at the pop child, whose
// own parentId still points at the (excluded) root — d3.stratify requires every parentId to
// either be null or resolve within the given set, so that dangling reference is normalized to
// null here, making the pop child stratify's root. Each resulting hierarchy node's `.data` is then
// restored to its original (un-normalized) node so the real parentId still reaches
// renderers/click handlers/the info panel.
export function buildPopHierarchy(
  d3Lib: typeof import("d3"),
  popNodes: GenreTreeNode[],
): D3Node {
  const ids = new Set(popNodes.map((node) => node.id));
  const byId = new Map(popNodes.map((node) => [node.id, node]));
  const normalized = popNodes.map((node) =>
    node.parentId !== null && !ids.has(node.parentId)
      ? { ...node, parentId: null }
      : node,
  );
  const hierarchy = buildTreeHierarchyStructure(d3Lib, normalized);
  hierarchy.each((d) => {
    d.data = byId.get(d.data.id) ?? d.data;
  });
  return hierarchy;
}

/** The outer radius (px, from `coreRootCircleRadius`) a pop subtree needs to render without
 * overlapping the wheel's own edge — driven by its deepest node's ring (absolute depth
 * `POP_HIERARCHY_ROOT_ABSOLUTE_DEPTH + height`) plus `POP_CORE_NODE_CLEARANCE` and a fixed outer
 * margin. Used to grow the wheel's circle to fit whichever developed root's pop subtree
 * reaches furthest.
 *
 * `coreRootCircleRadius` shifts the whole subtree outward by that amount, mirroring
 * `computePopRadialLayout`'s own base radius — pass 0 to get the extent as a delta past the ring
 * roots' own circle (e.g. when that circle's own size is still being determined from this delta),
 * or the wheel's actual `coreRootCircleRadius` to get the subtree's true outer radius. */
export function calculatePopSubtreeRadialExtent(
  hierarchy: D3Node,
  coreRootCircleRadius = 0,
): number {
  return (
    getRadialDepthRadius(
      POP_HIERARCHY_ROOT_ABSOLUTE_DEPTH + hierarchy.height,
      coreRootCircleRadius,
      POP_TREE_DEPTH_RADIAL_SPACING,
    ) +
    POP_CORE_NODE_CLEARANCE +
    POP_SUBTREE_OUTER_MARGIN
  );
}

/**
 * Lays a pop subtree's hierarchy out in polar coordinates within a wedge centered on
 * `wedgeCenterAngleDegrees` (CSS `rotate()` convention: 0 = top, clockwise — same convention as
 * radial-wheel-geometry.ts's angles), then projects each node onto cartesian (x, y) relative to
 * the wheel's own center — writes the result directly onto each node's `.x`/`.y`, overwriting the
 * d3 hierarchy's laid-out coordinates in place.
 *
 * Angle spread across siblings/cousins uses d3's tidy-tree balancing (`d3.tree()`), with each
 * neighbour gap measured from the two dots' real arc length on their ring (see `measureWedge`). Radius is NOT taken from that layout's own y — every node's radius climbs INWARD from
 * `coreRootCircleRadius` (the ring roots' own circle, where this branch's ring root chip sits) by
 * `POP_TREE_DEPTH_RADIAL_SPACING` per depth step, so the branch's own root (absolute depth
 * `POP_HIERARCHY_ROOT_ABSOLUTE_DEPTH`) always lands exactly one depth step inside that circle
 * regardless of how deep the branch grows — anchoring outward from the mainstream circle instead
 * would leave shallower branches stranded partway to the ring roots' circle while only the single
 * deepest developed branch actually reached it. Any slack this leaves between the branch's own
 * deepest node and the mainstream circle is absorbed there, not by moving the branch's own root
 * off the ring roots' circle.
 *
 * `wedgeSpanDegrees` defaults to `POP_WEDGE_SPAN_DEGREES`; the wheel passes each branch's slice of
 * its root's sector, sized from `measureWedge`; the layout fills it up to `MAX_WEDGE_STRETCH` (see layoutWedge).
 *
 * `depthSpacing` defaults to `POP_TREE_DEPTH_RADIAL_SPACING` — kept constant per depth step
 * regardless of how far out the wheel's own outer circle ends up sitting; it's the outer circle's
 * own radius (`coreRootCircleRadius`, sized off the deepest developed pop branch's reach — see
 * `popReachRequiredRadius` in the wheel component) that adapts to fit the pop branches, not the
 * spacing between their depths. */
export function computePopRadialLayout(
  d3Lib: typeof import("d3"),
  hierarchy: D3Node,
  wedgeCenterAngleDegrees: number,
  coreRootCircleRadius: number,
  wedgeSpanDegrees: number = POP_WEDGE_SPAN_DEGREES,
  depthSpacing: number = POP_TREE_DEPTH_RADIAL_SPACING,
  dotRadius: number = NODE_LAYOUT_SLOT_RADIUS,
): D3Node {
  return layoutWedge(
    d3Lib,
    hierarchy,
    wedgeCenterAngleDegrees,
    wedgeSpanDegrees,
    popRadiusOfDepth(coreRootCircleRadius, depthSpacing),
    "center",
    dotRadius,
  );
}

export const MIN_DOT_GAP = 5.6;

/** Radius of a pop hierarchy's node at `depth`, climbing inward from the ring roots' circle. */
export function popRadiusOfDepth(coreRootCircleRadius: number, depthSpacing: number) {
  return (depth: number) =>
    getRadialDepthRadius(-(POP_HIERARCHY_ROOT_ABSOLUTE_DEPTH + depth), coreRootCircleRadius, depthSpacing);
}

/** Radius of a core hierarchy's node at `depth`, fanning outward from the ring roots' circle. Pass
 * `firstStepOutward: false` when the hierarchy's top nodes sit on that circle themselves (World Music). */
export function coreRadiusOfDepth(coreRootCircleRadius: number, depthSpacing: number, firstStepOutward = true) {
  const firstStep = firstStepOutward ? 1 : 0;
  return (depth: number) => getRadialDepthRadius(depth + firstStep, coreRootCircleRadius, depthSpacing);
}

/** A top-most underground-scene node: `scene: "underground"` with no underground ancestor. Its subtree
 * gets its own darker backdrop zone (see `computeUndergroundSceneSpans`). */
export function isUndergroundRoot(d: D3Node): boolean {
  return (
    d.data.scene === "underground" &&
    !d
      .ancestors()
      .slice(1)
      .some((a) => a.data.scene === "underground")
  );
}

/** True when some adjacent pair of `children` differs on `isUndergroundRoot`: a scene boundary. */
export function hasSceneBoundary(children: D3Node[]): boolean {
  for (let i = 0; i + 1 < children.length; i++) {
    if (isUndergroundRoot(children[i]) !== isUndergroundRoot(children[i + 1])) return true;
  }
  return false;
}

/** Where a parent sits across its `children` (same unit as `rangeOf`, in child order): on the
 * boundary of the backdrop zone between an underground child subtree and its non-underground
 * neighbour — the midpoint of their ranges, the same edge `computeUndergroundSceneSpans` draws — so
 * the parent straddles the two backgrounds. With several such boundaries, the one closest to
 * `center` (the plain centered position) wins; with none, `center` itself. */
export function sceneBoundaryAnchor(
  children: D3Node[],
  rangeOf: (index: number) => { min: number; max: number },
  center: number,
): number {
  let anchor = center;
  let closest = Infinity;
  for (let i = 0; i + 1 < children.length; i++) {
    if (isUndergroundRoot(children[i]) === isUndergroundRoot(children[i + 1])) continue;
    const boundary = (rangeOf(i).max + rangeOf(i + 1).min) / 2;
    const distance = Math.abs(boundary - center);
    if (distance < closest) {
      closest = distance;
      anchor = boundary;
    }
  }
  return anchor;
}

type ContourEdge = { x: number; dotRadius: number };
type Contour = { left: ContourEdge; right: ContourEdge }[];

/** Lays `hierarchy` out angularly with each pair of same-depth neighbours just far enough apart for
 * their dots not to overlap on their own ring — a deeper (pop) ring is smaller, so its nodes need
 * more angle each. Leaves each node's `.x` as its angle (rad) from the wedge's leading edge and
 * returns the wedge's minimal span (rad). Without `itemCountRange` every dot is assumed max size.
 *
 * Packs each node's children left to right, each one shifted just far enough to clear the
 * accumulated contour of its earlier siblings, parent centered over its first and last child — or,
 * where an underground subtree meets a non-underground sibling, on the boundary between them (see
 * `sceneBoundaryAnchor`, only with `anchorOnSceneBoundaries`, i.e. core wedges — pop hierarchies draw
 * no zones). Not d3.tree: its Reingold–Tilford pass spreads the push between two wide subtrees evenly across every
 * small sibling between them, which on deep rings leaves leaf siblings far apart. */
export function measureWedge(
  _d3Lib: typeof import("d3"),
  hierarchy: D3Node,
  radiusOfDepth: (depth: number) => number,
  dotRadius = NODE_LAYOUT_SLOT_RADIUS,
  anchorOnSceneBoundaries = false,
): number {
  const slotRadius = () => dotRadius;
  const offsetFromParent = new Map<D3Node, number>();
  const shiftLevel = (level: Contour[number], by: number) => ({
    left: { ...level.left, x: level.left.x + by },
    right: { ...level.right, x: level.right.x + by },
  });

  const pack = (node: D3Node): Contour => {
    const own = { x: 0, dotRadius: slotRadius() };
    if (!node.children) return [{ left: own, right: own }];
    const below: Contour = [];
    const childOffsets: number[] = [];
    const childRanges: { min: number; max: number }[] = [];
    for (const child of node.children) {
      const contour = pack(child);
      let offset = 0;
      if (childOffsets.length > 0) {
        offset = -Infinity;
        for (let k = 0; k < Math.min(below.length, contour.length); k++) {
          const gap =
            (below[k].right.dotRadius + contour[k].left.dotRadius + MIN_DOT_GAP) / radiusOfDepth(child.depth + k);
          offset = Math.max(offset, below[k].right.x - contour[k].left.x + gap);
        }
      }
      childOffsets.push(offset);
      childRanges.push({
        min: offset + Math.min(...contour.map((level) => level.left.x)),
        max: offset + Math.max(...contour.map((level) => level.right.x)),
      });
      contour.forEach((level, k) => {
        const shifted = shiftLevel(level, offset);
        if (k < below.length) below[k].right = shifted.right;
        else below.push(shifted);
      });
    }
    const centered = (childOffsets[0] + childOffsets[childOffsets.length - 1]) / 2;
    const center = anchorOnSceneBoundaries
      ? sceneBoundaryAnchor(node.children, (i) => childRanges[i], centered)
      : centered;
    node.children.forEach((child, i) => offsetFromParent.set(child, childOffsets[i] - center));
    return [{ left: own, right: own }, ...below.map((level) => shiftLevel(level, -center))];
  };

  pack(hierarchy);
  hierarchy.eachBefore((d) => {
    d.x = d.parent ? d.parent.x! + offsetFromParent.get(d)! : 0;
  });
  let min = Infinity;
  let max = -Infinity;
  hierarchy.each((d) => {
    const inset = (slotRadius() + MIN_DOT_GAP / 2) / radiusOfDepth(d.depth);
    min = Math.min(min, d.x! - inset);
    max = Math.max(max, d.x! + inset);
  });
  hierarchy.each((d) => {
    d.x = d.x! - min;
  });
  return max - min;
}

// Cap on how far a wedge's measured layout may stretch to use slack in its slice: a uniform angular
// stretch grows outer rings' arc gaps with their radius, so stretching to fill pushes deep siblings
// far apart. Unused slack stays as empty gutter around the centered layout.
export const MAX_WEDGE_STRETCH = 1.42;

/** What `layoutWedge` does with the angle left over once the layout is stretched to
 * `MAX_WEDGE_STRETCH`: `"center"` leaves it as an empty gutter on both sides of the wedge;
 * `"between-children"` spreads it into even gaps between the first branching node's children, so
 * the layout reaches both edges of its wedge. */
export type WedgeSlack = "center" | "between-children";

export function splitAtBranching(hierarchy: D3Node): { chain: D3Node[]; branching: D3Node; children: D3Node[] } | null {
  let branching: D3Node = hierarchy;
  const chain: D3Node[] = [];
  while (branching.children?.length === 1) {
    chain.push(branching);
    branching = branching.children[0];
  }
  const children = branching.children;
  return children && children.length > 1 ? { chain, branching, children } : null;
}

/** Measures `hierarchy` (see measureWedge), squeezes it to fit `wedgeSpanDegrees` or stretches it
 * by at most `MAX_WEDGE_STRETCH`, places it per `slack`, and projects each node to cartesian x/y
 * around the wheel's center at its depth's radius. */
export function layoutWedge(
  d3Lib: typeof import("d3"),
  hierarchy: D3Node,
  wedgeCenterAngleDegrees: number,
  wedgeSpanDegrees: number,
  radiusOfDepth: (depth: number) => number,
  slack: WedgeSlack = "center",
  dotRadius = NODE_LAYOUT_SLOT_RADIUS,
  anchorOnSceneBoundaries = false,
): D3Node {
  const neededRad = measureWedge(d3Lib, hierarchy, radiusOfDepth, dotRadius, anchorOnSceneBoundaries);
  const wedgeSpanRad = (wedgeSpanDegrees * Math.PI) / 180;
  const scale = Math.min(MAX_WEDGE_STRETCH, wedgeSpanRad / neededRad);
  const wedgeCenterRad = (wedgeCenterAngleDegrees * Math.PI) / 180;
  const centeredStartRad = wedgeCenterRad - (neededRad * scale) / 2;

  const branchingSplit = slack === "between-children" ? splitAtBranching(hierarchy) : null;
  if (!branchingSplit) {
    hierarchy.each((d) => {
      const angleRad = centeredStartRad + d.x! * scale;
      const radius = radiusOfDepth(d.depth);
      d.x = radius * Math.sin(angleRad);
      d.y = -radius * Math.cos(angleRad);
    });
    return hierarchy;
  }

  const { chain, branching, children } = branchingSplit;
  const gap = Math.max(0, wedgeSpanRad - neededRad * scale) / (children.length - 1);
  const wedgeStartRad = wedgeCenterRad - wedgeSpanRad / 2;
  const angleOffsetRad = new Map<D3Node, number>();
  hierarchy.each((d) => angleOffsetRad.set(d, d.x! * scale));
  children.forEach((child, i) => {
    child.each((d) => angleOffsetRad.set(d, angleOffsetRad.get(d)! + i * gap));
  });
  const recenter = (gap * (children.length - 1)) / 2;
  const centered = angleOffsetRad.get(branching)! + recenter;
  const anchor = anchorOnSceneBoundaries
    ? sceneBoundaryAnchor(
        children,
        (i) => {
          const offsets = children[i].descendants().map((d) => angleOffsetRad.get(d)!);
          return { min: Math.min(...offsets), max: Math.max(...offsets) };
        },
        centered,
      )
    : centered;
  [...chain, branching].forEach((d) => angleOffsetRad.set(d, anchor));

  hierarchy.each((d) => {
    const angleRad = wedgeStartRad + angleOffsetRad.get(d)!;
    const radius = radiusOfDepth(d.depth);
    d.x = radius * Math.sin(angleRad);
    d.y = -radius * Math.cos(angleRad);
  });
  return hierarchy;
}

/**
 * Lays out the center "Mainstream Pop" node's own subtree in polar coordinates, full-circle
 * (unlike `computePopRadialLayout`'s 80deg wedge — the center node has no single ring-root
 * direction to anchor to). `hierarchy` must be rooted at the center node itself: depth 0 (the
 * center node) is pinned to the wheel's true origin and excluded from angular layout; depth 1 (its
 * direct children) land exactly one `depthSpacing` step past `coreRootCircleRadius` — the same
 * circle every ring root's pop hierarchy's absolute-depth-1 node lands on too, so the center
 * subtree's rings coincide with the ring roots' own absolute depth circles — spread around the
 * full circle proportional to each child's own subtree size (d3.tree's default separation, unlike
 * the wedge layout's measured one); each deeper generation steps outward by
 * `depthSpacing`.
 */
export function computeCenterRadialLayout(
  d3Lib: typeof import("d3"),
  hierarchy: D3Node,
  coreRootCircleRadius: number,
  depthSpacing: number,
): D3Node {
  const treeLayout = d3Lib.tree<GenreTreeNode>().size([2 * Math.PI, 1]);
  treeLayout(hierarchy);

  hierarchy.each((d) => {
    if (d.depth === 0) {
      d.x = 0;
      d.y = 0;
      return;
    }
    const angleRad = d.x!;
    const radius = getRadialDepthRadius(
      d.depth,
      coreRootCircleRadius,
      depthSpacing,
    );
    d.x = radius * Math.sin(angleRad);
    d.y = -radius * Math.cos(angleRad);
  });

  return hierarchy;
}

/** The "mainstream pop outer circle" radius (px, from the wheel's center) the center "Mainstream
 * Pop" node's own subtree needs to render without overlapping the wheel's own edge (the "core
 * root circle") — driven by its deepest node's ring plus `POP_CORE_NODE_CLEARANCE` and a fixed
 * outer margin. Only meaningful when the center node actually has children (`hierarchy.height >=
 * 1`). */
export function calculateMainstreamPopOuterCircleRadius(
  hierarchy: D3Node,
  coreRootCircleRadius: number,
  depthSpacing: number,
): number {
  return (
    getRadialDepthRadius(hierarchy.height, coreRootCircleRadius, depthSpacing) +
    POP_CORE_NODE_CLEARANCE +
    POP_SUBTREE_OUTER_MARGIN
  );
}

/** Cartesian (x, y) position on the circle of the given radius, at the given angle in the CSS
 * `rotate()` convention (0 = top, clockwise) — the same convention `computePopRadialLayout` and
 * `computeCoreRadialLayout` project their own nodes with, and the one `.gtv-wheel-slot`'s
 * `rotate(...) translateY(-radius)` (styles.css) positions the root's own JSX-rendered chip with.
 * Used to find where that chip sits in the D3 hierarchy's coordinate space, so the root->depth1
 * link can be drawn even though the root itself isn't part of the hierarchy. */
export function getRadialPointOnCircle(
  angleDegrees: number,
  radius: number,
): { x: number; y: number } {
  const angleRad = (angleDegrees * Math.PI) / 180;
  return { x: radius * Math.sin(angleRad), y: -radius * Math.cos(angleRad) };
}

/** A radial dot node's label placement and boxes, local to the node's own center. `candidates` are
 * the label's possible spots in preference order (see hideCollidingLabels): beside the dot facing
 * away from the wheel's vertical axis (right of the dot when `x >= 0`, left otherwise, so it never
 * reads across the wheel's center), then the other side, then centered above, then below.
 * `labelX`/`anchor`/`label` are the first candidate. With `zoomScale`, the font size is the one that
 * renders at the label's fixed on-screen size under that zoom (see calculateLabelFontSizeAtZoom). */
export function getDotLabelGeometry(
  x: number,
  name: string,
  itemCount: number,
  itemCountRange: ItemCountRange,
  zoomScale?: number,
): {
  dotRadius: number;
  fontSize: number;
  labelX: number;
  anchor: "start" | "end";
  label: Box;
  dot: Box;
  hitArea: Box;
  candidates: DotLabelCandidate[];
} {
  const dotRadius = calculateNodeDotRadius(itemCount, itemCountRange);
  const fontSize =
    zoomScale === undefined
      ? calculateNodeFontSize(itemCount, itemCountRange)
      : calculateLabelFontSizeAtZoom(itemCount, itemCountRange, zoomScale);
  const candidates = dotLabelCandidates(name, dotRadius, fontSize, { gap: NODE_DOT_LABEL_GAP, preferRight: x >= 0 });
  const { x: labelX, box: label } = candidates[0];
  const dot = { x0: -dotRadius, x1: dotRadius, y0: -dotRadius, y1: dotRadius };
  const halfHeight = Math.max(dotRadius, fontSize / 2);
  return {
    dotRadius,
    fontSize,
    labelX,
    anchor: x >= 0 ? "start" : "end",
    label,
    dot,
    hitArea: {
      x0: Math.min(dot.x0, label.x0),
      x1: Math.max(dot.x1, label.x1),
      y0: -halfHeight,
      y1: halfHeight,
    },
    candidates,
  };
}

/** A root chip's label. renderRootLabels records it and its hit area; the screen-label overlay mounts its
 * text, so it shares the dot labels' look and collision placement. `x`/`y` are the chip's center, `itemCount` its subtree total. */
export interface RootLabelDatum {
  id: string;
  name: string;
  x: number;
  y: number;
  radius: number;
  itemCount: number;
  /** Named even when no candidate spot is free (the wheel's center); other roots hide like dot labels. */
  alwaysShown?: boolean;
  /** The chip's color: the label takes it, with its contrast halo, on hover like a dot label does. */
  fill?: string;
  /** Greys the label out like its muted chip. */
  muted?: boolean;
  /** A label with no chip (the collapsible root expanded): its text is centered on `x`/`y`, which sit
   * in the sector's bisector, and it has no dot obstacle. */
  centered?: boolean;
}

/** Radius of an expanded collapsible root's centered label: two thirds of the way from the Pop circle out to the Core circle. */
export function collapsedRootLabelRadius(rPop: number, rCore: number): number {
  return rPop + (2 / 3) * (rCore - rPop);
}

/** A label candidate whose box is centered on the origin: the "above" spot of a zero-radius dot, shifted so its box straddles (0, 0). */
export function centeredRootLabelCandidate(text: string, fontSize: number): DotLabelCandidate {
  const above = dotLabelCandidates(text, 0, fontSize, { gap: 0, preferRight: true }).find((candidate) => candidate.anchor === "middle")!;
  const dx = -(above.box.x0 + above.box.x1) / 2;
  const dy = -(above.box.y0 + above.box.y1) / 2;
  return {
    x: above.x + dx,
    y: above.y + dy,
    anchor: "middle",
    box: { x0: above.box.x0 + dx, y0: above.box.y0 + dy, x1: above.box.x1 + dx, y1: above.box.y1 + dy },
  };
}

export function renderRootLabels<E extends SVGElement>(
  container: d3.Selection<E, unknown, null, undefined>,
  roots: RootLabelDatum[],
  itemCountRange: ItemCountRange = getItemCountRange(roots),
): void {
  container
    .append("g")
    .attr("class", "gtv-wheel-root-labels")
    .selectAll<SVGGElement, RootLabelDatum>("g.gtv-root-label")
    .data(roots)
    .join("g")
    .attr("class", (d) => "gtv-root-label" + (d.muted ? " gtv-root-label--muted" : ""))
    .attr("id", (d) => "gtv-root-label-" + d.id)
    .attr("data-gtv-root-id", (d) => (d.centered ? d.id : null))
    .style("--gtv-node-fill", (d) => d.fill ?? TEXT_COLOR)
    .style("--gtv-node-hover-halo", (d) => svgLabelHalo(d.fill ?? TEXT_COLOR).stroke)
    .each(function (d) {
      recordRadialLabel(this, { text: d.name });
      const fontSize = calculateNodeFontSize(d.itemCount, itemCountRange);
      const { box } = d.centered
        ? centeredRootLabelCandidate(d.name, fontSize)
        : dotLabelCandidates(d.name, d.radius, fontSize, { gap: NODE_DOT_LABEL_GAP, preferRight: d.x >= 0 })[0];
      d3.select(this).append("rect")
        .attr("class", "gtv-radial-fit-bounds")
        .attr("x", d.x + Math.min(-d.radius, box.x0))
        .attr("y", d.y + Math.min(-d.radius, box.y0))
        .attr("width", Math.max(d.radius, box.x1) - Math.min(-d.radius, box.x0))
        .attr("height", Math.max(d.radius, box.y1) - Math.min(-d.radius, box.y0))
        .attr("fill", "none")
        .attr("pointer-events", "none");
    });
}

export interface RenderPopSubtreeCallbacks {
  onPlayPause?: (nodeId: string) => void;
  onAddChild?: (parentId: string) => void;
  onRenameRequest?: (node: GenreTreeNode) => void;
  onDeleteRequest?: (node: GenreTreeNode) => void;
  onReparentRequest?: (node: GenreTreeNode) => void;
  onReparentTargetSelect: (newParentId: string) => void;
  onNodeClick?: (node: GenreTreeNode, event: MouseEvent, element: Element) => void;
  onNodeDoubleClick?: (node: GenreTreeNode) => void;
  onNodeHover?: (node: GenreTreeNode) => void;
  /** Shared by the caller across every subtree so a tap on one node cancels another's pending click. */
  deferredClick?: DeferredClick;
  additionalActions?: (node: GenreTreeNode) => GenreTreeAction[];
  playingNodeId?: string | null;
  playState?: GenreTreePlayState;
}

/**
 * Renders an already polar-laid-out pop subtree (see computePopRadialLayout) into `svg`, a `<g>`
 * already translated to the wheel's own center — every node's `.x`/`.y` is that node's true
 * rendered center. Links are radial curves following the wheel's own rings.
 */
export function renderPopSubtree(
  d3Lib: typeof import("d3"),
  svg: D3Selection,
  hierarchy: D3Node,
  rootColor: string,
  reparentingNodeId: string | null,
  reparentForbiddenIds: string[],
  callbacks: RenderPopSubtreeCallbacks,
  itemCountRange: ItemCountRange,
  options: {
    skipRootNode?: boolean;
    // The wheel's screen-label overlay mounts these labels (see mountRadialScreenLabels), so the
    // owner records its label spec instead of drawing the text. Other renderers keep inline text.
    deferLabels?: boolean;
    // Core nodes continue the root chip's own solid-color style (matches every other renderer's
    // treatment of a root); pop nodes keep the lighter tint that sets the pop wedge apart from core.
    isCoreSector?: boolean;
    // Where the hierarchy's own root (depth 0) connects to, when that root ISN'T part of the
    // hierarchy but instead rendered separately as its own JSX wheel chip (every per-root core/pop
    // subtree — buildCoreHierarchy/buildPopHierarchy both exclude the ring root itself, unlike the
    // center "Mainstream Pop" subtree, whose hierarchy still includes its own root at depth 0). When
    // given, one extra gtv-link is drawn per depth-0 node from this point to that node, since
    // hierarchy.links() has no edge for it (a hierarchy root has no incoming link).
    rootLinkOrigin?: { x: number; y: number };
    // The center "Mainstream Pop" subtree is white: it keeps dark label/toolbar text, grey links and
    // black dot borders; every other pop sector reads light against its tinted fill instead,
    // matching core sectors' solid-color treatment.
    isMainstreamSector?: boolean;
    // The node whose info panel is currently open (see use-node-info-panel.ts) — gets a heavier
    // accent-colored border while every other node in the subtree dims.
    selectedNodeId?: string | null;
    // Per-node fill overriding the sector-wide one derived from rootColor, for a caller whose node
    // colors must not depend on which sector they happen to render in.
    nodeFillOf?: (node: GenreTreeNode) => string;
    // Last rendered dot radius per node id, read to animate a size change (e.g. the size-metric
    // toggle) from the old radius and overwritten with the new ones.
    dotRadiusMemory?: Map<string, number>;
  } = {},
): void {
  const {
    skipRootNode = false,
    isCoreSector = false,
    rootLinkOrigin,
    isMainstreamSector = false,
    selectedNodeId = null,
    nodeFillOf,
    dotRadiusMemory,
  } = options;
  const { onReparentTargetSelect, onNodeClick, onNodeDoubleClick, onNodeHover } = callbacks;
  const isForbidden = (d: D3Node) => reparentForbiddenIds.includes(d.data.id);
  const isSelected = (d: D3Node) => d.data.id === selectedNodeId;
  // A node is "related" to the selected node when it's the selected node's own parent or one of
  // its children — these dim less than the rest of the tree.
  const isRelatedNode = (d: D3Node) =>
    d.parent?.data.id === selectedNodeId ||
    (d.children ?? []).some((c) => c.data.id === selectedNodeId);
  const sectorFill = isCoreSector
    ? rootColor
    : tintSurface(rootColor, POP_SECTOR_TINT_RATIO);
  // A node's fill is read by its style, halo and dot; resolving it once avoids repeating the genre lookup.
  const fillByNode = new Map<D3Node, string>();
  const nodeFill = (d: D3Node) => {
    let fill = fillByNode.get(d);
    if (fill === undefined) {
      fill = nodeFillOf?.(d.data) ?? sectorFill;
      fillByNode.set(d, fill);
    }
    return fill;
  };
  // The center's white rootColor would tint its links and dot borders to white, invisible on the
  // white wheel.
  const linkColor = isMainstreamSector
    ? TEXT_MUTED_COLOR
    : tintSurface(
        rootColor,
        isCoreSector ? RADIAL_CORE_LINK_TINT_RATIO : RADIAL_POP_LINK_TINT_RATIO,
      );
  const mutedLinkColor = grayscaleHex(linkColor);
  // skipRootNode omits the hierarchy's own depth-0 node from the drawn cards — used for the center
  // "Pop" node's subtree, whose depth-0 node already renders as its own dedicated wheel chip.
  const drawnNodes = skipRootNode
    ? hierarchy.descendants().filter((d) => d.depth > 0)
    : hierarchy.descendants();
  const rootLinks = rootLinkOrigin
    ? hierarchy
        .descendants()
        .filter((d) => d.depth === 0)
        .map((d) => ({
          source: rootLinkOrigin,
          target: { x: d.x!, y: d.y! },
          sourceId: null,
          targetId: d.data.id,
          targetItemCount: d.data.itemCount,
          targetMuted: d.data.muted === true,
        }))
    : [];
  const links: {
    source: { x?: number; y?: number };
    target: { x?: number; y?: number };
    sourceId: string | null;
    targetId: string | null;
    targetItemCount: number;
    targetMuted: boolean;
  }[] = [
    ...hierarchy.links().map((d) => ({
      source: d.source,
      target: d.target,
      sourceId: d.source.data.id,
      targetId: d.target.data.id,
      targetItemCount: d.target.data.itemCount,
      targetMuted: d.target.data.muted === true,
    })),
    ...rootLinks,
  ];
  // A link is "related" to the selected node when the selected node is one of its two endpoints
  // (its parent link, or a link to one of its children) — every other link in this subtree dims.
  const isRelatedLink = (d: (typeof links)[number]) =>
    d.sourceId === selectedNodeId || d.targetId === selectedNodeId;

  // Cartesian (x, y) here is always a point on a circle centered on the wheel's own center (see
  // computePopRadialLayout/computeCenterRadialLayout), so it's exactly invertible back to the
  // (angle, radius) polar pair d3.linkRadial expects — recovering that lets links curve smoothly
  // along the wheel's rings instead of cutting straight chords across them.
  const toPolar = (p: { x?: number; y?: number }) => {
    const x = p.x ?? 0;
    const y = p.y ?? 0;
    return { x: Math.atan2(x, -y), y: Math.hypot(x, y) };
  };
  const radialLinkGenerator = d3Lib
    .linkRadial<
      { source: { x: number; y: number }; target: { x: number; y: number } },
      { x: number; y: number }
    >()
    .angle((d) => d.x)
    .radius((d) => d.y);

  svg
    .selectAll("path.gtv-link")
    .data(links)
    .enter()
    .append("path")
    .attr(
      "class",
      (d) =>
        "gtv-link" +
        (d.targetMuted ? " gtv-link--muted" : "") +
        (selectedNodeId && !isRelatedLink(d) ? " gtv-link--dimmed" : ""),
    )
    .attr("d", (d) =>
      radialLinkGenerator({
        source: toPolar(d.source),
        target: toPolar(d.target),
      }),
    )
    .style("fill", "none")
    .style("stroke", (d) => (d.targetMuted ? mutedLinkColor : linkColor))
    .style("stroke-width", (d) =>
      calculateLinkWidth(d.targetItemCount, itemCountRange),
    )
    .style("stroke-opacity", (d) =>
      linkStrokeOpacity(1, Boolean(d.targetMuted), Boolean(selectedNodeId && !isRelatedLink(d))),
    )
    .style("stroke-linecap", "round");

  const nodes = svg
    .selectAll<SVGGElement, D3Node>("g.node")
    .data(drawnNodes)
    .enter()
    .append("g")
    .attr(
      "class",
      (d) =>
        "node" +
        (isForbidden(d) ? " gtv-node--forbidden" : "") +
        (d.data.muted ? " gtv-node--muted" : "") +
        (selectedNodeId && !isSelected(d)
          ? isRelatedNode(d)
            ? " gtv-node--dimmed-related"
            : " gtv-node--dimmed"
          : ""),
    )
    .attr("id", (d) => "group-" + d.data.id)
    // Levels below the nearest root chip (1 = its direct child), for hideCollidingLabels' ranking:
    // with skipRootNode, depth 0 is that chip itself.
    .attr("data-gtv-depth", (d) => d.depth + (skipRootNode ? 0 : 1))
    .style("--gtv-node-fill", nodeFill)
    .style("--gtv-node-hover-halo", (d) => svgLabelHalo(nodeFill(d)).stroke);

  nodes
    .append("rect")
    .attr("class", "gtv-hover-hit-area gtv-radial-fit-bounds")
    .each(function (d) {
      const { hitArea } = getDotLabelGeometry(
        d.x!,
        d.data.name,
        d.data.itemCount,
        itemCountRange,
      );
      d3Lib
        .select(this)
        .attr("x", d.x! + hitArea.x0)
        .attr("y", d.y! + hitArea.y0)
        .attr("width", hitArea.x1 - hitArea.x0)
        .attr("height", hitArea.y1 - hitArea.y0);
    })
    .attr("fill", "transparent")
    .attr("pointer-events", "all");

  const targetDotRadius = (d: D3Node) => calculateNodeDotRadius(d.data.itemCount, itemCountRange);
  const animateDots =
    dotRadiusMemory !== undefined &&
    !(typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  const startDotRadius = (d: D3Node) =>
    (animateDots ? dotRadiusMemory?.get(d.data.id) : undefined) ?? targetDotRadius(d);

  nodes
    .append("circle")
    .attr("class", "gtv-node-dot")
    .attr("cx", (d) => d.x!)
    .attr("cy", (d) => d.y!)
    .attr("r", startDotRadius)
    .attr("fill", nodeFill)
    .attr("stroke", (d) =>
      isSelected(d)
        ? ACCENT_COLOR
        : isMainstreamSector
          ? TEXT_COLOR
          : SURFACE_BORDER_COLOR,
    )
    .attr("stroke-width", (d) =>
      isSelected(d)
        ? calculateSelectedNodeBorderWidth(calculateNodeDotRadius(d.data.itemCount, itemCountRange))
        : calculateNodeBorderWidth(d.data.itemCount, itemCountRange),
    )
    .style("pointer-events", "none")
    .filter((d) => startDotRadius(d) !== targetDotRadius(d))
    .transition()
    .duration(DOT_RADIUS_TRANSITION_MS)
    .ease(d3Lib.easeCubicOut)
    .attr("r", targetDotRadius);

  nodes.each((d) => dotRadiusMemory?.set(d.data.id, targetDotRadius(d)));

  // Smallest dots painted last so a big dot never hides a small one it overlaps.
  nodes.sort((a, b) => targetDotRadius(b) - targetDotRadius(a));

  if (options.deferLabels) {
    nodes.each(function (d) {
      recordRadialLabel(this, { text: d.data.name, pointerEvents: "all" });
    });
  } else {
    nodes
      .append("text")
      .attr(
        "class",
        "gtv-node-label",
      )
      .attr("data-gtv-radial-label", "")
      .each(function (d) {
        const { labelX, anchor, fontSize } = getDotLabelGeometry(
          d.x!,
          d.data.name,
          d.data.itemCount,
          itemCountRange,
        );
        d3Lib
          .select(this)
          .attr("x", d.x! + labelX)
          .attr("y", d.y!)
          .attr("text-anchor", anchor)
          .style("font-size", `${fontSize}px`);
      })
      .attr("dominant-baseline", "middle")
      .attr("fill", TEXT_COLOR)
      .attr("stroke", svgLabelHalo(TEXT_COLOR).stroke)
      .style("stroke-width", svgLabelHalo(TEXT_COLOR).strokeWidth)
      // Opts back in past .gtv-wheel-pop-layer's inherited pointer-events: none — the hit area is
      // sized for the label's initial spot, and hideCollidingLabels may move the label elsewhere.
      .attr("pointer-events", "all")
      .text((d) => d.data.name);
  }

  nodes.each(function (d: D3Node) {
    const group = d3Lib.select<SVGGElement, unknown>(this);
    let leaveTimeoutId: ReturnType<typeof setTimeout> | null = null;

    group.on("mouseenter", function () {
      if (leaveTimeoutId !== null) {
        clearTimeout(leaveTimeoutId);
        leaveTimeoutId = null;
      }

      if (reparentingNodeId && d.data.actionable !== false && !isForbidden(d)) {
        addReparentTargetOverlay(
          d3Lib,
          group as unknown as d3.Selection<
            SVGGElement,
            unknown,
            HTMLElement,
            unknown
          >,
          onReparentTargetSelect,
          itemCountRange,
          { x: d.x!, y: d.y! },
        );
      }
    });

    group.on("pointerenter", () => onNodeHover?.(d.data));

    group.on("mouseleave", function () {
      leaveTimeoutId = setTimeout(() => {
        leaveTimeoutId = null;
        d3Lib
          .select<
            SVGGElement,
            unknown
          >("#select-as-new-parent-group-" + d.data.id)
          .remove();
      }, 100);
    });

    // Toolbar/menu buttons stopPropagation, so this only fires for a click that actually landed
    // on the card body itself (the reparent-target overlay doesn't stopPropagation, but its click
    // only exists while reparentingNodeId is set, which the guard below already suppresses).
    const deferredClick = callbacks.deferredClick ?? createDeferredClick();
    group.on("click", (event: MouseEvent) => {
      if (reparentingNodeId) return;
      // Keyed by node so a click on another node never runs this node's double-click.
      deferredClick.schedule(
        () => onNodeClick?.(d.data, event, this),
        () => onNodeDoubleClick?.(d.data),
        d.data.id,
      );
    });

    group.on("dblclick", () => deferredClick.doubleClick(() => onNodeDoubleClick?.(d.data)));
  });
}

/** Label-placement item of a dot node. Muted nodes are faded context: no dot obstacle, so their dots
 * never hide a focused label, and a lower tier, so their labels yield to every focused one. */
export function nodeLabelPlacementItem({
  id,
  labels,
  dot,
  rank,
  muted,
}: {
  id: string;
  labels: Box[];
  dot: Box;
  rank: number;
  muted: boolean;
}): LabelPlacementItem {
  return muted ? { id, labels, priority: rank, tier: MUTED_LABEL_TIER } : { id, labels, dot, priority: rank };
}

function offset(box: Box, x: number, y: number): Box {
  return { x0: box.x0 + x, x1: box.x1 + x, y0: box.y0 + y, y1: box.y1 + y };
}

/** DOM reads and ranks that do not depend on the zoom scale. A fit solves many scales against the
 * same owners, so these are read once per container (see createRadialLabelBoundsMeasurer). */
interface RadialLabelInputs {
  nodes: { element: SVGGElement; datum: D3Node; rank: number }[];
  roots: { element: SVGGElement; datum: RootLabelDatum }[];
  /** locallyRankedIds results by zoom level. */
  locallyRankedByLevel: Map<number, Set<string>>;
}

function collectRadialLabelInputs<E extends SVGElement>(
  d3Lib: typeof import("d3"),
  container: d3.Selection<E, unknown, null, undefined>,
  itemCountRange: ItemCountRange,
): RadialLabelInputs {
  const nodes = container.selectAll<SVGGElement, D3Node>("g.node").nodes().map((element) => {
    const datum = d3Lib.select<SVGGElement, D3Node>(element).datum();
    return {
      element,
      datum,
      rank: calculateLabelRank(datum.data.itemCount, itemCountRange, Number(element.dataset.gtvDepth)),
    };
  });
  const roots = container.selectAll<SVGGElement, RootLabelDatum>("g.gtv-root-label, g.gtv-root-label-anchor")
    .nodes()
    .map((element) => ({ element, datum: d3Lib.select<SVGGElement, RootLabelDatum>(element).datum() }));
  return { nodes, roots, locallyRankedByLevel: new Map() };
}

type RankedNode = RadialLabelInputs["nodes"][number];

/** Whether `a` comes before `b` in a cell's quota: non-muted genres first, then rank. */
function outranksInCell(a: RankedNode, b: RankedNode): boolean {
  const aMuted = a.datum.data.muted === true;
  return aMuted === (b.datum.data.muted === true) ? a.rank > b.rank : !aMuted;
}

/** Ids of the LABEL_LOCAL_QUOTA best nodes of each grid cell at `zoomScale`'s level, computed once per
 * level since a fit solves many scales against the same inputs. */
export function locallyRankedIds(
  inputs: Pick<RadialLabelInputs, "nodes" | "locallyRankedByLevel">,
  zoomScale: number,
): ReadonlySet<string> {
  if (zoomScale < LABEL_LOCAL_MIN_ZOOM) return new Set();
  const level = Math.floor(Math.log2(zoomScale));
  const known = inputs.locallyRankedByLevel.get(level);
  if (known) return known;
  const cellSize = LABEL_LOCAL_CELL_PX / 2 ** level;
  const cells = new Map<string, RankedNode[]>();
  for (const node of inputs.nodes) {
    const key = `${Math.floor(node.datum.x! / cellSize)},${Math.floor(node.datum.y! / cellSize)}`;
    let best = cells.get(key);
    if (!best) cells.set(key, (best = []));
    let at = best.length;
    while (at > 0 && outranksInCell(node, best[at - 1])) at--;
    best.splice(at, 0, node);
    if (best.length > LABEL_LOCAL_QUOTA) best.pop();
  }
  const ids = new Set([...cells.values()].flatMap((best) => best.map(({ datum }) => datum.data.id)));
  inputs.locallyRankedByLevel.set(level, ids);
  return ids;
}

function layoutRadialLabels(
  inputs: RadialLabelInputs,
  itemCountRange: ItemCountRange,
  zoomScale: number,
) {
  const locallyRanked = locallyRankedIds(inputs, zoomScale);
  const geometryById = new Map(
    inputs.nodes.map(({ datum: d }) => [
      d.data.id,
      getDotLabelGeometry(d.x!, d.data.name, d.data.itemCount, itemCountRange, zoomScale),
    ]),
  );
  const rootGeometryById = new Map(
    inputs.roots.map(({ datum: d }) => {
      const fontSize = calculateRootLabelFontSize(
        calculateLabelFontSizeAtZoom(d.itemCount, itemCountRange, zoomScale),
        zoomScale,
      );
      const candidates = d.centered
        ? [centeredRootLabelCandidate(d.name, fontSize)]
        : dotLabelCandidates(d.name, d.radius, fontSize, { gap: NODE_DOT_LABEL_GAP, preferRight: d.x >= 0 });
      return [d.id, { fontSize, candidates }];
    }),
  );
  const items = [
    ...inputs.roots.map(({ datum: d }) => ({
      id: `root:${d.id}`,
      labels: rootGeometryById.get(d.id)!.candidates.map((candidate) => offset(candidate.box, d.x, d.y)),
      dot: d.centered ? undefined : { x0: d.x - d.radius, x1: d.x + d.radius, y0: d.y - d.radius, y1: d.y + d.radius },
      // Ring roots outrank every dot label (ranks are <= 1), bigger roots first.
      priority: d.alwaysShown || d.centered ? Infinity : 1 + calculateLabelRank(d.itemCount, itemCountRange, 1),
      forced: d.alwaysShown || d.centered,
    })),
    ...inputs.nodes.map(({ datum: d, rank }) => {
      const { candidates, dot } = geometryById.get(d.data.id)!;
      return nodeLabelPlacementItem({
        id: d.data.id,
        // An unranked node still keeps its dot as an obstacle for every other label.
        labels: isLabelRankedForZoom(rank, zoomScale) || locallyRanked.has(d.data.id)
          ? candidates.map((candidate) => offset(candidate.box, d.x!, d.y!))
          : [],
        dot: offset(dot, d.x!, d.y!),
        rank,
        muted: d.data.muted === true,
      });
    }),
  ];
  // The collision grid uses fixed-size cells. Index screen coordinates so a fixed-size
  // label cannot span millions of cells when the wheel fits at a very small scale.
  const toScreen = ({ x0, y0, x1, y1 }: Box): Box => ({
    x0: x0 * zoomScale,
    y0: y0 * zoomScale,
    x1: x1 * zoomScale,
    y1: y1 * zoomScale,
  });
  const placement = placeLabels(items.map((item) => ({
    ...item,
    labels: item.labels.map(toScreen),
    dot: item.dot && toScreen(item.dot),
  })));
  return { geometryById, rootGeometryById, items, placement };
}

/** Returns the union of the placed label boxes under `origin` at a given zoom scale (see
 * computeFitFrame). The owners are read once here, so the returned function is only valid while
 * `origin`'s label layout is unchanged; the caller drops it when a fit completes. */
export function createRadialLabelBoundsMeasurer(
  d3Lib: typeof import("d3"),
  origin: SVGGElement,
  itemCountRange: ItemCountRange,
): (zoomScale: number) => Box | undefined {
  const inputs = collectRadialLabelInputs(d3Lib, d3Lib.select(origin), itemCountRange);
  return (zoomScale) => {
    const { items, placement } = layoutRadialLabels(inputs, itemCountRange, zoomScale);
    let bounds: Box | undefined;
    for (const item of items) {
      const candidate = placement.get(item.id) ?? -1;
      if (candidate < 0) continue;
      const box = item.labels[candidate];
      bounds = bounds ? {
        x0: Math.min(bounds.x0, box.x0),
        y0: Math.min(bounds.y0, box.y0),
        x1: Math.max(bounds.x1, box.x1),
        y1: Math.max(bounds.y1, box.y1),
      } : box;
    }
    return bounds;
  };
}

/** Places every dot label under `container` (across all rendered subtrees, so labels of
 * neighboring branches/sectors are checked against each other) on its first candidate spot (see
 * getDotLabelGeometry) that overlaps no higher-ranked label (see calculateLabelRank) and no dot, else marks it
 * hidden (the wheel's overlay mounts a hidden label only while its owner is hovered). Labels below the zoom's importance
 * threshold (see isLabelRankedForZoom) are hidden outright unless they are among the best of their
 * grid cell (see locallyRankedIds). Labels are sized for `zoomScale`: zoomed
 * out they are bigger in layout units and collide more, so fewer of them show. */
export function hideCollidingLabels<E extends SVGElement>(
  d3Lib: typeof import("d3"),
  container: d3.Selection<E, unknown, null, undefined>,
  itemCountRange: ItemCountRange,
  zoomScale: number,
  paint: (owner: SVGGElement, x: number, y: number, anchor: string, fontSize: number, hidden: boolean, box: Box) => void =
    (owner, dx, dy, anchor, fontSize, hidden) => {
      const { x, y } = d3Lib.select<SVGGElement, { x: number; y: number }>(owner).datum();
      d3Lib.select(owner).select(".gtv-node-label")
        .attr("x", x + dx).attr("y", y + dy).attr("text-anchor", anchor)
        .style("font-size", `${fontSize}px`)
        .classed("gtv-node-label--hidden", hidden);
    },
): void {
  const inputs = collectRadialLabelInputs(d3Lib, container, itemCountRange);
  const { geometryById, rootGeometryById, placement } = layoutRadialLabels(inputs, itemCountRange, zoomScale);
  for (const { element, datum: d } of inputs.roots) {
    const { candidates, fontSize } = rootGeometryById.get(d.id)!;
    const index = placement.get(`root:${d.id}`)!;
    const candidate = candidates[Math.max(index, 0)];
    paint(element, candidate.x, candidate.y, candidate.anchor, fontSize, index < 0 && !d.alwaysShown, offset(candidate.box, d.x, d.y));
  }
  for (const { element, datum: d } of inputs.nodes) {
    const { candidates, fontSize } = geometryById.get(d.data.id)!;
    const index = placement.get(d.data.id) ?? -1;
    const candidate = candidates[Math.max(index, 0)];
    paint(element, candidate.x, candidate.y, candidate.anchor, fontSize, index < 0, offset(candidate.box, d.x!, d.y!));
  }
}
