"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from "react";
import { Breadcrumb, LABEL_CHAR_WIDTH_RATIO, labelHaloColor } from "@behindthemusictree/ui";
import { LABEL_HALO_STROKE_EM } from "./label-halo-style";
import * as d3 from "d3";

import { createDeferredClick } from "./defer-click";
import { buildTreeHierarchyStructure } from "./NodeHelper";
import { GenreTreeRootGroup, groupNodesByRoot } from "./root-grouping";
import { useTreeIndex } from "./use-tree-index";
import { WheelBackdrop } from "./WheelBackdrop";
import { splitRootGroupBySide } from "./pop-core-split";
import {
  buildCoreHierarchy,
  calculateCoreSubtreeRadialExtent,
  computeCoreRadialLayout,
  computeRootChipOffsetDegrees,
  computeUndergroundSceneSpans,
} from "./core-radial-layout";
import {
  buildPopHierarchy,
  calculateMainstreamPopOuterCircleRadius,
  calculatePopSubtreeRadialExtent,
  computeCenterRadialLayout,
  computePopRadialLayout,
  coreRadiusOfDepth,
  getRadialPointOnCircle,
  createRadialLabelBoundsMeasurer,
  renderRootLabels,
  measureWedge,
  popRadiusOfDepth,
  POP_SUBTREE_OUTER_MARGIN,
  POP_WEDGE_SPAN_DEGREES,
  renderPopSubtree,
  type RootLabelDatum,
  collapsedRootLabelRadius,
} from "./pop-core-radial-layout";
import {
  computeRadialLayout,
  computeSectorWidths,
  findSectorAtAngle,
  pickEmptyLabelSpot,
  RadialSlot,
  solveRingRadius,
  computeRootWedgeAxes,
  subdivideWedge,
} from "./radial-wheel-geometry";
import { FloatingControls } from "./FloatingControls";
import { useExposeNodeStyleResolver } from "./use-expose-node-style";
import { mountRadialScreenLabels } from "./radial-screen-labels";
import { usePanZoom, type PanZoomView, type PanZoomViewListener } from "./use-pan-zoom";
import { useNodeInfoPanel } from "./use-node-info-panel";
import {
  isStrictRootDescendant,
  isZoomableNode,
  resolvePopCoreFrame,
  withoutRootDescendants,
} from "./pop-core-frame";
import { GenreTreeNode, GenreTreeProps } from "./types";
import {
  ACCENT_COLOR,
  calculateMaxNodeDotRadius,
  calculateNodeDotRadius,
  calculateSelectedNodeBorderWidth,
  CENTER_NODE_NAME,
  getGenreNodeColor,
  getGenreNodeStyle,
  getItemCountRange,
  getSceneWashFill,
  getSectorWashFill,
  isMainstreamPopLineage,
  NODE_DOT_MAX_RADIUS,
  NODE_LAYOUT_SLOT_RADIUS,
  POP_TREE_DEPTH_RADIAL_SPACING,
  LABEL_RELAYOUT_DEBOUNCE_MS,
  REGION_LABEL_MAX_PX,
  REGION_LABEL_MIN_PX,
  REGION_LABEL_TARGET_PX,
  WHEEL_POP_CORE_RADIUS,
  WHEEL_ROTATION_EASING,
  WHEEL_ROTATION_TRANSITION_MS,
  ZOOM_FOCUS_SCALE,
  shadeSurface,
  UNDERGROUND_DARKEN_RATIO,
} from "./constants";

/** Why `onFocusChange` fired: the info panel's "Zoom in" button or a node double-click, the parent ("back") /
 * root-view buttons and breadcrumb, a `selectedNodeId` outside the current zoom (e.g. a search result), or a
 * `focusNodeId` that isn't zoomable (see `isZoomableNode`). */
export type FocusChangeReason =
  | "zoom-in"
  | /** @deprecated no longer emitted */ "previous"
  | "back"
  | "root"
  | "search"
  | "rejected"
  | "collapse";

/** Focus is controlled-only: pass both props or neither, since the wheel never moves its own focus. */
export type PopCoreFocusProps =
  | { focusNodeId?: undefined; onFocusChange?: undefined }
  | {
      /** Renders this node's subtree as its own wheel instead of the whole tree (null) — its single
       * pop child (if any) becomes the center disc, its other children the ring roots. An id that
       * isn't zoomable (see `isZoomableNode`) renders the whole tree and fires
       * `onFocusChange(null, "rejected")` once. */
      focusNodeId: string | null;
      /** Fired with the node to focus and why: any zoomable node from its info panel's "Zoom in"
       * or a double-click on it or its label (`"zoom-in"`), the focus node's parent (`"back"`), null for the whole tree (`"root"`),
       * the selection's top-level root — or null when that root is Mainstream Pop or the selection
       * is itself a root — when `selectedNodeId` lies outside the zoom (`"search"`), and null when
       * `focusNodeId` isn't zoomable (`"rejected"`), and null when folding a collapsible root takes the focused subtree away (`"collapse"`). Omit both props to hide the zoom-in and back
       * controls and never refocus on an outside selection. */
      onFocusChange: (id: string | null, reason: FocusChangeReason) => void;
    };

export type WheelRadialPopCoreProps = Omit<GenreTreeProps, "nodes"> & {
  nodes: GenreTreeNode[];
  /** Places the zoom breadcrumb inside a host layout. Receives the ready-made, unpositioned trail and
   * returns what to render in its place; returning null hides it. Omitted: the default top-centre trail. */
  renderBreadcrumb?: (breadcrumb: ReactElement) => ReactNode;
  /** Decorative (`aria-hidden`) icon of the zoom breadcrumb's root crumb, sized by the host. Omitted: a house. */
  breadcrumbHomeIcon?: ReactNode;
  /** Fired whenever the top (just-clicked) root changes — on mount with the default selection,
   * and on every chip click. */
  onRootSelect?: (rootId: string) => void;
  /** When false, clicking a chip still fires `onRootSelect`, but the ring stays at its current
   * rotation instead of bringing the clicked root to the landing angle. Defaults to true. */
  allowWheelRotation?: boolean;
  /** Id of a ring root whose sector stays centered at the bottom (180deg): clicking its chip still
   * fires `onRootSelect`, but the ring does not rotate, and its chip stays on its sector's bisector.
   * Ignored when it isn't one of the ring's roots. */
  bottomRootId?: string;
  /** Id of a top-level root (World Music) whose subtree folds. Folded (the default): its chip and label
   * are drawn, its descendants are not. Unfolded: its chip is not drawn, its direct children sit on the
   * ring, and its name is drawn centered in its sector, clickable like its chip. Selecting or zooming
   * into a descendant unfolds it; folding clears such a selection or zoom. Ignored unless it is a
   * ring root: a top-level node of `nodes` other than the center ("Mainstream Pop"), which stays on the disc. */
  collapsibleRootId?: string;
  /** Controlled folded state. Pair it with `onCollapsibleRootCollapsedChange`; omit it to let the wheel
   * hold the state, seeded by `defaultCollapsibleRootCollapsed`. */
  collapsibleRootCollapsed?: boolean;
  /** Initial folded state when uncontrolled. Defaults to true. */
  defaultCollapsibleRootCollapsed?: boolean;
  /** Fired with `false` when a selection or zoom inside the root unfolds it. */
  onCollapsibleRootCollapsedChange?: (collapsed: boolean) => void;
} & PopCoreFocusProps;

// The wheel always lands the just-clicked root on the right (90 = right, see
// computeRadialLayout's doc comment).
const LANDING_ANGLE = 90;
// Bottom of the ring (6 h), where a `bottomRootId` root is anchored.
const BOTTOM_ANGLE = 180;

// Clearance (px) between neighbouring ring root chips along the ring.
const CHIP_GAP = 16;

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

// Unwraps computeRadialLayout's [0, 360)-wrapped angles into each root's own continuous
// (possibly >360 or negative) angle, nearest to its `previous` value, so each chip's CSS transition takes
// the shortest path instead of spinning the wrong way through the 360deg/0deg wraparound.
function computeContinuousAngles(
  groups: GenreTreeRootGroup[],
  layout: RadialSlot[],
  previous: Map<string, number>,
): Map<string, number> {
  const angles = new Map<string, number>();
  groups.forEach((group, index) => {
    const rawAngle = layout[index]?.angle ?? 0;
    const previousAngle = previous.get(group.root.id);
    const laps =
      previousAngle === undefined
        ? 0
        : Math.round((previousAngle - rawAngle) / 360);
    angles.set(group.root.id, rawAngle + 360 * laps);
  });
  return angles;
}

/**
 * All root genres distributed around a full circle centered in its container, each one's angular
 * width proportional to its own subtree (see `computeRadialLayout`), every one of them developed at
 * once. Clicking a chip re-lays-out the ring so that root lands on the right. Every root's outward
 * subtree renders only its *core* (non-pop) branch (`side !== "pop"`), and — if that root also has a pop
 * branch — that pop subtree renders as a full interactive tree fanned out *inside* the wheel's own
 * circle, in the root's own sector, instead of being hidden. The circle grows past its normal
 * chip-clearance floor as needed to fit the largest pop subtree (see
 * `calculatePopSubtreeRadialExtent`).
 */
export function WheelRadialPopCoreCore({
  nodes,
  className,
  onRootSelect,
  reparentingNodeId = null,
  onReparent,
  onNodeClick,
  onNodeHover,
  onSelectedNodeChange,
  obscuredInset,
  centeringInset,
  centeringRevision,
  onNodeStyleResolverChange,
  itemCountScaleMax,
  nodeCountForSizing,
  wheelZoom,
  defaultViewport,
  viewportRestore,
  onViewportChange,
  showZoomControls = "auto",
  floatingControlsLeading,
  renderBreadcrumb,
  breadcrumbHomeIcon,
  busy,
  allowWheelRotation = true,
  bottomRootId,
  collapsibleRootId,
  collapsibleRootCollapsed,
  defaultCollapsibleRootCollapsed = true,
  onCollapsibleRootCollapsedChange,
  selectedNodeId,
  focusNodeId: requestedFocusNodeId = null,
  onFocusChange,
}: WheelRadialPopCoreProps) {
  const fullNodeCountForSizing = nodeCountForSizing ?? nodes.length;
  const index = useTreeIndex(nodes);
  // A focus the zoom buttons couldn't have produced (stale URL, deleted node, ...) renders the
  // unfocused wheel and asks the consumer to reset it, instead of letting resolvePopCoreFrame throw.
  const focusNodeId = useMemo(
    () => (requestedFocusNodeId !== null && isZoomableNode(nodes, requestedFocusNodeId) ? requestedFocusNodeId : null),
    [nodes, requestedFocusNodeId],
  );
  const isFocusRejected = requestedFocusNodeId !== null && focusNodeId === null;
  useEffect(() => {
    if (isFocusRejected) onFocusChange?.(null, "rejected");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- report each rejected id once, not on every new callback identity
  }, [isFocusRejected, requestedFocusNodeId]);
  // Only a ring root can fold: a top-level node other than the center. Any other id is ignored.
  const collapsibleRootNode = collapsibleRootId === undefined ? undefined : index.byId.get(collapsibleRootId);
  const collapsibleRootIdResolved =
    collapsibleRootNode?.parentId === null && collapsibleRootNode.name !== CENTER_NODE_NAME ? collapsibleRootId : undefined;
  // A selection or zoom inside the subtree unfolds it. The rising edge is handled during render, so the
  // first frame already shows the subtree; the flag clears when the consumer folds the root again.
  const collapsibleTargetActive =
    collapsibleRootIdResolved !== undefined &&
    ((selectedNodeId != null && isStrictRootDescendant(index.rootIdById, collapsibleRootIdResolved, selectedNodeId)) ||
      focusNodeId === collapsibleRootIdResolved ||
      (focusNodeId !== null && isStrictRootDescendant(index.rootIdById, collapsibleRootIdResolved, focusNodeId)));
  const [uncontrolledCollapsed, setUncontrolledCollapsed] = useState(defaultCollapsibleRootCollapsed);
  const requestedCollapsed = collapsibleRootCollapsed ?? uncontrolledCollapsed;
  const [prevTargetActive, setPrevTargetActive] = useState(false);
  const [autoExpanded, setAutoExpanded] = useState(false);
  const [prevRequestedCollapsed, setPrevRequestedCollapsed] = useState(requestedCollapsed);
  if (collapsibleTargetActive !== prevTargetActive) {
    setPrevTargetActive(collapsibleTargetActive);
    if (collapsibleTargetActive) {
      // Only a fold being undone counts as a change to report; an already expanded root stays as is.
      if (requestedCollapsed) setAutoExpanded(true);
      setUncontrolledCollapsed(false);
    }
  }
  if (requestedCollapsed !== prevRequestedCollapsed) {
    setPrevRequestedCollapsed(requestedCollapsed);
    if (requestedCollapsed) setAutoExpanded(false);
  }
  const collapsed = collapsibleRootIdResolved !== undefined && requestedCollapsed && !autoExpanded;

  const onCollapsibleRootCollapsedChangeRef = useRef(onCollapsibleRootCollapsedChange);
  useEffect(() => {
    onCollapsibleRootCollapsedChangeRef.current = onCollapsibleRootCollapsedChange;
  });
  useEffect(() => {
    if (autoExpanded) onCollapsibleRootCollapsedChangeRef.current?.(false);
  }, [autoExpanded]);

  const { center: layoutCenterNode, centerHasPopDisc, centerNodes: centerSubtreeNodes, ringNodes: frameRingNodes } = useMemo(
    () => resolvePopCoreFrame(nodes, focusNodeId),
    [nodes, focusNodeId],
  );
  // The fold applies only unfocused: a focus frame already shows the subtree it zooms into.
  const ringNodes = useMemo(
    () => (collapsed && focusNodeId === null ? withoutRootDescendants(frameRingNodes, collapsibleRootIdResolved!) : frameRingNodes),
    [collapsed, focusNodeId, frameRingNodes, collapsibleRootIdResolved],
  );
  // The frame rewrites a focused view's center/ring roots to parentId: null for layout only —
  // anything handed to the consumer or the info panel gets the original node instead.
  const centerNode = index.byId.get(layoutCenterNode.id)!;
  // A parent with several pop children can't be a focus, so Root view is the only way up from there.

  const centerSubtreeNodeIds = useMemo(
    () => new Set(centerSubtreeNodes.map((node) => node.id)),
    [centerSubtreeNodes],
  );

  // computeCenterRadialLayout spreads each depth-1 child's wedge proportional to its own subtree
  // size (d3.tree's default separation) — feeding it the center node's pop-side children too would
  // let their descendant counts inflate their core siblings' neighboring wedges, so they're
  // excluded here the same way splitRootGroupBySide excludes a ring root's pop branch from its core
  // one. Unlike the ring roots, the center node's own pop branch (if any) has no dedicated wedge
  // rendering path today, so excluding it here also drops it from view entirely.
  const centerCoreSubtreeNodes = useMemo(() => {
    if (!centerHasPopDisc) return [layoutCenterNode];
    const { childrenByParentId } = index;
    const coreChildren = (childrenByParentId.get(layoutCenterNode.id) ?? []).filter(
      (child) => child.side !== "pop",
    );
    const subtree: GenreTreeNode[] = [layoutCenterNode];
    const stack = [...coreChildren];
    while (stack.length > 0) {
      const current = stack.pop()!;
      subtree.push(current);
      stack.push(...(childrenByParentId.get(current.id) ?? []));
    }
    return subtree;
  }, [index, layoutCenterNode, centerHasPopDisc]);

  const centerSubtreeHierarchy = useMemo(
    () =>
      centerCoreSubtreeNodes.length > 1
        ? buildTreeHierarchyStructure(d3, centerCoreSubtreeNodes)
        : null,
    [centerCoreSubtreeNodes],
  );
  // The center "Mainstream Pop" node's own subtree is always shown when it has one; without one the
  // center chip stays a plain disc.
  const isPopExpanded = centerSubtreeHierarchy != null;

  const groups = useMemo(() => groupNodesByRoot(ringNodes), [ringNodes]);

  const splitByRootId = useMemo(
    () =>
      new Map(
        groups.map((group) => [group.root.id, splitRootGroupBySide(group)]),
      ),
    [groups],
  );
  const ringRootById = useMemo(
    () => new Map(groups.flatMap((group) => group.nodes.map((node) => [node.id, group.root]))),
    [groups],
  );
  // Every chip, dot and InfoPanel header takes this, so a genre looks the same in every zoom frame.
  const getNodeVisualStyle = useCallback(
    (node: GenreTreeNode) => getGenreNodeStyle(index, node.id),
    [index],
  );
  useExposeNodeStyleResolver(onNodeStyleResolverChange, getNodeVisualStyle);

  const [topRootId, setTopRootId] = useState<string | null>(
    groups[0]?.root.id ?? null,
  );
  // Tracks which root the ring is actually rotated to show at the landing angle — kept separate
  // from topRootId so a click can still fire onRootSelect (via topRootId) without moving the ring
  // when allowWheelRotation is false. Only updated on click when allowWheelRotation is true, so it
  // can lag behind topRootId until the next click after rotation is re-enabled.
  const [rotationTopRootId, setRotationTopRootId] = useState<string | null>(
    groups[0]?.root.id ?? null,
  );
  const [renderedFocusNodeId, setRenderedFocusNodeId] = useState(focusNodeId);
  if (renderedFocusNodeId !== focusNodeId) {
    setRenderedFocusNodeId(focusNodeId);
    setTopRootId(groups[0]?.root.id ?? null);
    setRotationTopRootId(groups[0]?.root.id ?? null);
  }
  const viewportRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dotRadiusMemoryRef = useRef(new Map<string, number>());
  const viewportFrame = useMemo(
    () => JSON.stringify([focusNodeId, collapsed, nodes.map(({ id, parentId, side }) => [id, parentId, side])]),
    [nodes, focusNodeId, collapsed],
  );
  // Pop-subtree node cards scale against the whole tree's item counts, not just their own subtree's
  // — a pop chain's few nodes can have a narrow itemCount spread that would otherwise get stretched
  // across the full size range and render wildly inconsistent card sizes next to core siblings.
  // Root counts included so root circles and node dots share one track-count scale.
  const wheelItemCountRange = useMemo(
    () =>
      getItemCountRange([
        ...nodes,
        ...groups.map((group) => ({ itemCount: group.root.itemCount, muted: group.root.muted })),
      ], { itemCountScaleMax, nodeCountForSizing: fullNodeCountForSizing }),
    [nodes, groups, itemCountScaleMax, fullNodeCountForSizing],
  );

  const popSvgRef = useRef<SVGSVGElement>(null);
  type LabelBoundsAtScale = ReturnType<ReturnType<typeof createRadialLabelBoundsMeasurer>>;
  const fitLabelCache = useRef(new WeakMap<SVGGElement, Map<string, LabelBoundsAtScale>>());
  const createFitLabels = useCallback((view: PanZoomView, viewport: DOMRect) => {
    const origin = popSvgRef.current?.querySelector<SVGGElement>(":scope > g");
    const matrix = origin?.getScreenCTM?.();
    if (!origin || !matrix) return undefined;
    // The owners are read once per fit solve, and only if a scale misses the cache below.
    let measure: ((scale: number) => LabelBoundsAtScale) | undefined;
    return (scale: number) => {
      // The origin is replaced whenever the label layout changes. Round away subpixel DOM
      // measurement noise so a settled pan can reuse the previous fit's candidate placements.
      let byScale = fitLabelCache.current.get(origin);
      if (!byScale) {
        byScale = new Map();
        fitLabelCache.current.set(origin, byScale);
      }
      const key = scale.toPrecision(6);
      if (!byScale.has(key)) {
        if (byScale.size >= 32) byScale.clear();
        measure ??= createRadialLabelBoundsMeasurer(d3, origin, wheelItemCountRange);
        byScale.set(key, measure(scale));
      }
      const bounds = byScale.get(key);
      if (!bounds) return undefined;
      const x = (matrix.e - viewport.left - view.x) / view.k;
      const y = (matrix.f - viewport.top - view.y) / view.k;
      return { x0: x + bounds.x0, y0: y + bounds.y0, x1: x + bounds.x1, y1: y + bounds.y1 };
    };
  }, [wheelItemCountRange]);
  // One deferred click for every node activation (chips, dots, labels), so a tap on a node pending
  // its selection can be cancelled by a double-tap on another node or the background. Double-click
  // mirrors the info panel's "Zoom in" button.
  const activationClickRef = useRef(createDeferredClick());
  useEffect(() => {
    const deferred = activationClickRef.current;
    return deferred.cancel;
  }, []);
  const panZoom = usePanZoom(viewportRef, wheelZoom, stageRef, { defaultViewport, viewportRestore, selectedNodeId: selectedNodeId, obscuredInset, centeringInset, centeringRevision, onViewportChange, createFitLabels, frameKey: viewportFrame, cancelPendingActivation: () => activationClickRef.current.cancel() });
  // Shared across every mounted sector (ring roots' pop/core branches, and the center subtree) —
  // exactly one hook instance for the whole component instance, so only one panel is ever open at
  // a time regardless of which sector's node was clicked.
  const { panel: openPanel, showNodeInfo, closeNodeInfo } = useNodeInfoPanel({ selectedNodeId, onSelectedNodeChange });
  // Folding takes away what the subtree held: a selected descendant leaves the URL with the panel, a
  // zoomed one resets the zoom. The root itself stays selected or zoomed.
  const collapsedRef = useRef(collapsed);
  useEffect(() => {
    if (collapsedRef.current === collapsed) return;
    collapsedRef.current = collapsed;
    if (!collapsed || collapsibleRootIdResolved === undefined) return;
    const shownNodeId = selectedNodeId !== undefined ? selectedNodeId : (openPanel?.node.id ?? null);
    if (shownNodeId && isStrictRootDescendant(index.rootIdById, collapsibleRootIdResolved, shownNodeId)) {
      closeNodeInfo({ reason: "collapse" });
    }
    if (
      focusNodeId !== null &&
      (focusNodeId === collapsibleRootIdResolved || isStrictRootDescendant(index.rootIdById, collapsibleRootIdResolved, focusNodeId))
    ) {
      onFocusChange?.(null, "collapse");
    }
  }, [collapsed, collapsibleRootIdResolved, selectedNodeId, openPanel, focusNodeId, index, closeNodeInfo, onFocusChange]);
  // Derived per frame, not closed by an effect: a focus change can leave the open (or selected)
  // node outside the drawn subtree, and nothing orders such an effect against the selection one.
  // The focus node itself counts: when it has a pop child that child is the drawn center, so the
  // node zoomed into from its panel isn't drawn but its panel should stay open.
  const isInFrame = (id: string) => id === focusNodeId || centerSubtreeNodeIds.has(id) || ringRootById.has(id);
  const panel = openPanel && isInFrame(openPanel.node.id) ? openPanel : null;
  // Read via a ref inside the D3 render effect below rather than depending on `panZoom` directly —
  // its identity changes every render, which would otherwise re-run (and re-mount the whole D3
  // tree) on every pan/zoom, exactly what that effect's own dependency list is designed to avoid.
  const centerOnElementRef = useRef(panZoom.centerOnElement);
  useEffect(() => {
    centerOnElementRef.current = panZoom.centerOnElement;
  });
  const showNodeInfoRef = useRef(showNodeInfo);
  useEffect(() => {
    showNodeInfoRef.current = showNodeInfo;
  });
  const focusOnNode = (id: string) => {
    activationClickRef.current.cancel();
    if (!onFocusChange || reparentingNodeId || id === focusNodeId || !isZoomableNode(nodes, id)) return;
    closeNodeInfo();
    onFocusChange(id, "zoom-in");
  };
  const focusOnNodeRef = useRef(focusOnNode);
  useEffect(() => {
    focusOnNodeRef.current = focusOnNode;
  });
  // Read via a ref so a consumer's fresh closure each render doesn't re-mount the D3 tree.
  const onNodeHoverRef = useRef(onNodeHover);
  useEffect(() => {
    onNodeHoverRef.current = onNodeHover;
  });
  // Same for the click and reparent handlers the D3 build calls: a fresh closure must not rebuild 18,934 rows.
  const onNodeClickRef = useRef(onNodeClick);
  useEffect(() => {
    onNodeClickRef.current = onNodeClick;
  });
  const onReparentRef = useRef(onReparent);
  useEffect(() => {
    onReparentRef.current = onReparent;
  });
  const { zoomScale } = panZoom;
  const screenLabelsRef = useRef<SVGSVGElement>(null);
  const releaseLabelViewRef = useRef<(() => void) | null>(null);
  const wheelCircleRef = useRef<HTMLDivElement>(null);
  // The pop/core content group rebuilt by the render effect; fit measures it as one box instead of every node.
  const originGroupRef = useRef<SVGGElement | null>(null);
  const centerChipRef = useRef<HTMLButtonElement>(null);
  const regionLabelRef = useRef<HTMLDivElement>(null);
  // Stage-space (pre pan/zoom) position and font size of the current root's name, so it pans and
  // scales with the tree between re-placements.
  const [regionLabel, setRegionLabel] = useState<{
    rootId: string;
    x: number;
    y: number;
    fontSize: number;
  } | null>(null);

  // Falls back to the first root without writing state back when the explicitly selected root
  // disappears from `nodes` — avoids a setState-in-effect cascading render for derived state.
  const effectiveTopRootId = groups.some((group) => group.root.id === topRootId)
    ? topRootId
    : (groups[0]?.root.id ?? null);
  const effectiveRotationTopRootId = groups.some(
    (group) => group.root.id === rotationTopRootId,
  )
    ? rotationTopRootId
    : (groups[0]?.root.id ?? null);
  const topIndex = Math.max(
    groups.findIndex((group) => group.root.id === effectiveRotationTopRootId),
    0,
  );

  const bottomIndex = bottomRootId === undefined ? -1 : groups.findIndex((group) => group.root.id === bottomRootId);

  const rootItemCountById = useMemo(
    () => new Map(groups.map((group) => [group.root.id, group.root.itemCount])),
    [groups],
  );
  const rootRadiusById = useMemo(
    () =>
      new Map(
        groups.map((group) => [
          group.root.id,
          group.root.forceMaxRootRadius
            ? calculateMaxNodeDotRadius(wheelItemCountRange)
            : calculateNodeDotRadius(group.root.itemCount, wheelItemCountRange),
        ]),
      ),
    [groups, wheelItemCountRange],
  );

  const isCenterMainstream = isMainstreamPopLineage(index, centerNode.id);
  const centerNodeColor = isCenterMainstream ? "#ffffff" : getGenreNodeStyle(index, centerNode.id).fill;
  const centerChipDiameter = 2 * calculateNodeDotRadius(centerNode.itemCount, wheelItemCountRange);

  const branchHierarchiesByRootId = useMemo(
    () =>
      new Map(
        groups.map((group) => {
          const split = splitByRootId.get(group.root.id);
          return [
            group.root.id,
            {
              pop: (split?.popBranches ?? []).map((branch) => buildPopHierarchy(d3, branch.nodes)),
              core: (split?.coreBranches ?? []).map((branch) => buildCoreHierarchy(d3, branch.nodes)),
            },
          ];
        }),
      ),
    [groups, splitByRootId],
  );

  // The unfolded root keeps its branches on the ring but draws no chip of its own.
  const hiddenRootIdResolved = useMemo(
    () =>
      focusNodeId === null && !collapsed && groups.some((group) => group.root.id === collapsibleRootIdResolved)
        ? collapsibleRootIdResolved
        : undefined,
    [focusNodeId, collapsed, groups, collapsibleRootIdResolved],
  );

  // How far past the ring roots' own circle the tallest developed root's pop wedge reaches —
  // computed as a delta (base radius 0) since the actual base (coreRootCircleRadius) isn't known
  // yet; folded into coreRootCircleRadius below, then re-applied at the real base for rendering.
  const maxPopExtentDelta = useMemo(() => {
    let extent = 0;
    branchHierarchiesByRootId.forEach(({ pop }) => {
      pop.forEach((hierarchy) => {
        extent = Math.max(extent, calculatePopSubtreeRadialExtent(hierarchy, 0));
      });
    });
    return extent;
  }, [branchHierarchiesByRootId]);

  // The mainstream circle's radius from the wheel's true center — how far the center node's own
  // subtree reaches, or the center chip's own disc when it has none. The deepest pop node must
  // clear this, not just some fixed distance past the ring roots' own circle.
  const mainstreamCircleRadius = useMemo(
    () =>
      centerSubtreeHierarchy
        ? calculateMainstreamPopOuterCircleRadius(
            centerSubtreeHierarchy,
            0,
            POP_TREE_DEPTH_RADIAL_SPACING,
          )
        : wheelItemCountRange.maxDotRadius ?? NODE_LAYOUT_SLOT_RADIUS,
    [centerSubtreeHierarchy, wheelItemCountRange.maxDotRadius],
  );

  // How far past the ring roots' own circle the deepest developed root's core branch reaches —
  // same idea as maxPopExtentDelta. Core branches render outward from coreRootCircleRadius
  // regardless of its value, so this doesn't belong in coreRootCircleRadius itself (that would
  // needlessly drag the visual outer circle and ring root chips outward with it) — it only feeds
  // svgCanvasRadius below, so the deepest core branch has enough SVG canvas to render into
  // without being clipped.
  const maxCoreExtentDelta = useMemo(() => {
    let extent = 0;
    branchHierarchiesByRootId.forEach(({ core }, rootId) => {
      core.forEach((hierarchy) => {
        extent = Math.max(
          extent,
          calculateCoreSubtreeRadialExtent(
            hierarchy,
            POP_TREE_DEPTH_RADIAL_SPACING,
            0,
            rootId !== hiddenRootIdResolved,
          ),
        );
      });
    });
    return extent;
  }, [branchHierarchiesByRootId, hiddenRootIdResolved]);

  // Pins coreRootCircleRadius so the deepest node of the deepest developed pop branch (which
  // climbs inward from coreRootCircleRadius by a fixed depthSpacing per depth step — see
  // computePopRadialLayout) has its card clear the mainstream circle by POP_CORE_NODE_CLEARANCE +
  // outer margin, rather than leaving that gap to whatever coreRootCircleRadius happens to be for
  // other reasons. Zero (dropped from the Math.max below) when no root has a pop branch at all.
  const popReachRequiredRadius = useMemo(
    () =>
      maxPopExtentDelta > 0 ? mainstreamCircleRadius + maxPopExtentDelta : 0,
    [mainstreamCircleRadius, maxPopExtentDelta],
  );

  // Angles (rad) each root's pop branches, core branches and chip need at ring radius `radius`.
  const measureBranchNeedsAt = useCallback(
    (radius: number) =>
      new Map(
        groups.map((group) => {
          const { pop, core } = branchHierarchiesByRootId.get(group.root.id)!;
          const dotRadius = wheelItemCountRange.maxDotRadius ?? NODE_LAYOUT_SLOT_RADIUS;
          const chipWidth = 2 * dotRadius;
          return [
            group.root.id,
            {
              pop: pop.map((hierarchy) =>
                measureWedge(
                  d3,
                  hierarchy,
                  popRadiusOfDepth(radius, POP_TREE_DEPTH_RADIAL_SPACING),
                  dotRadius,
                ),
              ),
              core: core.map((hierarchy) =>
                measureWedge(
                  d3,
                  hierarchy,
                  coreRadiusOfDepth(radius, POP_TREE_DEPTH_RADIAL_SPACING, group.root.id !== hiddenRootIdResolved),
                  dotRadius,
                  true,
                ),
              ),
              chip: 2 * Math.asin(Math.min(1, (chipWidth / 2 + CHIP_GAP) / radius)),
            },
          ];
        }),
      ),
    [groups, branchHierarchiesByRootId, wheelItemCountRange.maxDotRadius, hiddenRootIdResolved],
  );

  // The visual outer circle's radius (--gtv-wheel-radius) and, equally, where every ring root's
  // own chip sits — NOT the SVG canvas size (see svgCanvasRadius below). The smallest radius at
  // which every root's measured need fits the full circle, floored so ring root chips clear the
  // mainstream circle and the deepest pop branch clears it too. Deliberately excludes
  // maxCoreExtentDelta: a deep core branch needs canvas room, not a bigger ring.
  const coreRootCircleRadius = useMemo(
    () =>
      solveRingRadius(
        (radius) =>
          [...measureBranchNeedsAt(radius).values()].reduce(
            (total, needs) => total + Math.max(sum(needs.pop), sum(needs.core), needs.chip),
            0,
          ),
        Math.max(
          WHEEL_POP_CORE_RADIUS,
          mainstreamCircleRadius + (wheelItemCountRange.maxDotRadius ?? NODE_DOT_MAX_RADIUS) + POP_SUBTREE_OUTER_MARGIN,
          popReachRequiredRadius,
        ),
      ),
    [measureBranchNeedsAt, mainstreamCircleRadius, popReachRequiredRadius, wheelItemCountRange.maxDotRadius],
  );

  const branchNeedsByRootId = useMemo(
    () => measureBranchNeedsAt(coreRootCircleRadius),
    [measureBranchNeedsAt, coreRootCircleRadius],
  );

  // Each root's sector is the angle it measurably needs at the solved ring radius — the widest of
  // its pop wedge, its core wedge (disjoint radius bands) and its own chip — so slack is shared in
  // proportion to real need rather than node count.
  const rootWeights = useMemo(
    () =>
      groups.map((group) => {
        const needs = branchNeedsByRootId.get(group.root.id)!;
        return Math.max(sum(needs.pop), sum(needs.core), needs.chip);
      }),
    [groups, branchNeedsByRootId],
  );

  const layout = useMemo(
    () =>
      bottomIndex >= 0
        ? computeRadialLayout(rootWeights, bottomIndex, BOTTOM_ANGLE)
        : computeRadialLayout(rootWeights, topIndex, LANDING_ANGLE),
    [rootWeights, topIndex, bottomIndex],
  );

  // computeRadialLayout always returns angles wrapped to [0, 360) — re-rendering with a fresh
  // wrapped value on every selection change means a chip landing back near 0deg (top) has to
  // transition from e.g. 270deg down through 90/0, i.e. always counterclockwise, regardless of
  // which way the ring conceptually just turned. Track each chip's own last displayed (unwrapped)
  // angle and add/subtract full turns so its CSS transition always takes its own shortest path.
  const [angleMemo, setAngleMemo] = useState(() => ({
    layout,
    angles: computeContinuousAngles(groups, layout, new Map()),
  }));
  if (angleMemo.layout !== layout) {
    setAngleMemo({
      layout,
      angles: computeContinuousAngles(groups, layout, angleMemo.angles),
    });
  }
  const continuousAngleByRootId = angleMemo.angles;

  // Real angular sector each ring root owns, proportional to its own weight (rootWeights) out of
  // the total — same widths computeRadialLayout placed chips with, so a root's pop/core wedge below
  // is guaranteed to fit within its actual sector without spilling into a neighbor's.
  const sectorSpanByRootId = useMemo(() => {
    const map = new Map<string, number>();
    if (groups.length <= 1) return map;
    const widths = computeSectorWidths(rootWeights);
    groups.forEach((group, index) => {
      map.set(group.root.id, widths[index]);
    });
    return map;
  }, [groups, rootWeights]);

  const wedgeSpanForRoot = useCallback(
    (rootId: string) => sectorSpanByRootId.get(rootId) ?? POP_WEDGE_SPAN_DEGREES,
    [sectorSpanByRootId],
  );

  // Each root's own single angle on the ring — unlike a branch's sub-wedge angle (which fans that
  // branch's subtree out at its own position within the root's wedge), a link from the root down
  // to any of its branches must originate from the root's own unique chip position.
  const rootAngleByRootId = useMemo(() => {
    const map = new Map<string, number>();
    groups.forEach((group, index) => {
      map.set(group.root.id, layout[index]?.angle ?? 0);
    });
    return map;
  }, [groups, layout]);

  // A root's wedge is subdivided across its own pop (resp. core) branches by each branch's
  // measured need — mirrors how ring roots themselves share the full circle.
  const placeBranches = useCallback(
    (
      side: "pop" | "core",
      centerOf: (rootId: string) => number,
      spanOf: (rootId: string) => number,
    ) => {
      const map = new Map<
        string,
        { hierarchy: d3.HierarchyNode<GenreTreeNode>; angle: number; span: number }[]
      >();
      groups.forEach((group) => {
        const hierarchies = branchHierarchiesByRootId.get(group.root.id)![side];
        if (hierarchies.length === 0) return;
        const slices = subdivideWedge(
          centerOf(group.root.id),
          spanOf(group.root.id),
          branchNeedsByRootId.get(group.root.id)![side],
        );
        map.set(
          group.root.id,
          hierarchies.map((hierarchy, branchIndex) => ({
            hierarchy,
            angle: slices[branchIndex]!.centerDeg,
            span: slices[branchIndex]!.spanDeg,
          })),
        );
      });
      return map;
    },
    [groups, branchHierarchiesByRootId, branchNeedsByRootId],
  );
  const coreHierarchyByRootId = useMemo(
    () =>
      placeBranches(
        "core",
        (rootId) => rootAngleByRootId.get(rootId)!,
        wedgeSpanForRoot,
      ),
    [placeBranches, rootAngleByRootId, wedgeSpanForRoot],
  );

  // The SVG canvas's actual radius. Core branches render outward from the real coreRootCircleRadius
  // (see computeCoreRadialLayout's call below), so the canvas must extend maxCoreExtentDelta past
  // that actual base — not past the ring-radius floor, which can be smaller than coreRootCircleRadius
  // whenever pop reach or the center subtree is what's sizing it — or the deepest core
  // node gets clipped. Purely a rendering-surface concern: never feeds back into coreRootCircleRadius,
  // so it doesn't affect the visual outer circle or ring root chip placement.
  const svgCanvasRadius = useMemo(
    () => coreRootCircleRadius + maxCoreExtentDelta,
    [coreRootCircleRadius, maxCoreExtentDelta],
  );

  // Each core branch laid out once: the render effect draws it, and the backdrop's underground
  // scenes read their angular spans from the same layout.
  const coreLayoutsByRootId = useMemo(() => {
    const map = new Map<string, { laidOut: ReturnType<typeof computeCoreRadialLayout>; angle: number; span: number }[]>();
    coreHierarchyByRootId.forEach((branches, rootId) => {
      map.set(
        rootId,
        branches.map(({ hierarchy, angle, span }) => ({
          laidOut: computeCoreRadialLayout(
            d3,
            hierarchy,
            angle,
            span,
            coreRootCircleRadius,
            POP_TREE_DEPTH_RADIAL_SPACING,
            wheelItemCountRange.maxDotRadius ?? NODE_LAYOUT_SLOT_RADIUS,
            // World Music's direct children sit on the ring; its chip is inside it.
            rootId !== hiddenRootIdResolved,
          ),
          angle,
          span,
        })),
      );
    });
    return map;
  }, [coreHierarchyByRootId, coreRootCircleRadius, wheelItemCountRange.maxDotRadius, hiddenRootIdResolved]);

  // A root with a single core branch whose top node sits on an underground-zone boundary puts its
  // chip there instead of the sector's center, always reaching the boundary (clamped only by its
  // sector). Its pop wedge follows that axis only as far as its measured need allows
  // (computeRootWedgeAxes), so pop nodes are never crowded.
  const rootAxesByRootId = useMemo(() => {
    const map = new Map<string, { chipAngle: number; popAngle: number; popSpan: number }>();
    groups.forEach((group) => {
      const rootId = group.root.id;
      const base = rootAngleByRootId.get(rootId) ?? 0;
      const branches = coreLayoutsByRootId.get(rootId) ?? [];
      let requestedOffset = 0;
      if (branches.length === 1 && rootId !== bottomRootId) {
        const { laidOut, angle } = branches[0];
        requestedOffset = computeRootChipOffsetDegrees(laidOut, angle);
      }
      const chipRadius = rootRadiusById.get(rootId) ?? 0;
      const chipHalfDeg =
        (Math.asin(Math.min(1, (chipRadius + CHIP_GAP / 2) / Math.max(coreRootCircleRadius, 1))) * 180) / Math.PI;
      const axes = computeRootWedgeAxes({
        chipOffsetDeg: requestedOffset,
        sectorSpanDeg: wedgeSpanForRoot(rootId),
        chipHalfDeg,
        popNeedDeg: (sum(branchNeedsByRootId.get(rootId)!.pop) * 180) / Math.PI,
      });
      map.set(rootId, {
        chipAngle: base + axes.chipOffsetDeg,
        popAngle: base + axes.popOffsetDeg,
        popSpan: axes.popSpanDeg,
      });
    });
    return map;
  }, [
    groups,
    rootAngleByRootId,
    coreLayoutsByRootId,
    rootRadiusById,
    coreRootCircleRadius,
    wedgeSpanForRoot,
    bottomRootId,
    branchNeedsByRootId,
  ]);
  const rootChipAngleByRootId = useMemo(
    () => new Map([...rootAxesByRootId].map(([id, axes]) => [id, axes.chipAngle])),
    [rootAxesByRootId],
  );

  const popHierarchyByRootId = useMemo(
    () =>
      placeBranches(
        "pop",
        (rootId) => rootAxesByRootId.get(rootId)!.popAngle,
        (rootId) => rootAxesByRootId.get(rootId)!.popSpan,
      ),
    [placeBranches, rootAxesByRootId],
  );

  const { viewportSize, subscribeView } = panZoom;

  // Boundary the center Mainstream Pop node's subtree currently occupies, drawn as a cosmetic
  // marker — the subtree itself renders inside this circle (see computeCenterRadialLayout below),
  // while every root's pop wedges fan outward from it toward coreRootCircleRadius.
  const middleCircleFloor = mainstreamCircleRadius;

  const handleChipClick = (rootId: string) => {
    setTopRootId(rootId);
    if (allowWheelRotation && bottomIndex < 0) setRotationTopRootId(rootId);
  };

  // A root's chip click, shared with its centered label when the root has no chip.
  const activateRoot = (rootId: string, element: Element, nativeEvent: MouseEvent) => {
    // The deferred click runs after the double-click window: the consumer may have removed the root since.
    const root = index.byId.get(rootId);
    if (!root) return;
    panZoom.centerOnElement(element, ZOOM_FOCUS_SCALE);
    handleChipClick(rootId);
    if (!reparentingNodeId) {
      showNodeInfo(root, element, viewportRef.current);
      onNodeClick?.(root, nativeEvent);
    }
  };
  const activateRootRef = useRef(activateRoot);
  useEffect(() => {
    activateRootRef.current = activateRoot;
  });

  // Read via a ref rather than depending on `onRootSelect` directly — consumers commonly pass an
  // inline callback, which would otherwise re-fire this effect (and any state it sets) every render.
  const onRootSelectRef = useRef(onRootSelect);
  useEffect(() => {
    onRootSelectRef.current = onRootSelect;
  });

  useEffect(() => {
    if (effectiveTopRootId) onRootSelectRef.current?.(effectiveTopRootId);
  }, [effectiveTopRootId]);

  useEffect(() => {
    if (!popSvgRef.current || !screenLabelsRef.current) return;

    const svg = d3.select(popSvgRef.current);
    svg.selectAll("*").remove();
    const originGroup = svg
      .append("g")
      .attr("transform", `translate(${svgCanvasRadius}, ${svgCanvasRadius})`);

    popHierarchyByRootId.forEach((branches, rootId) => {
      // A hidden root draws no link: its direct children are the top of their branches.
      const rootLinkOrigin =
        rootId === hiddenRootIdResolved
          ? undefined
          : getRadialPointOnCircle(rootChipAngleByRootId.get(rootId) ?? 0, coreRootCircleRadius);

      const sectorGroup = originGroup
        .append("g")
        .attr("class", "gtv-wheel-pop-sector")
        .attr("data-gtv-root-id", rootId);

      branches.forEach(({ hierarchy, angle, span }, branchIndex) => {
        const laidOut = computePopRadialLayout(
          d3,
          hierarchy,
          angle,
          coreRootCircleRadius,
          span,
          POP_TREE_DEPTH_RADIAL_SPACING,
          wheelItemCountRange.maxDotRadius ?? NODE_LAYOUT_SLOT_RADIUS,
        );
        const reparentForbiddenIds = reparentingNodeId
          ? (laidOut
              .descendants()
              .find((d) => d.data.id === reparentingNodeId)
              ?.descendants()
              .map((d) => d.data.id) ?? [])
          : [];

        const branchGroup = sectorGroup
          .append("g")
          .attr("class", "gtv-wheel-pop-branch")
          .attr("data-gtv-branch-index", branchIndex);

        renderPopSubtree(
          d3,
          branchGroup,
          laidOut,
          getGenreNodeColor(index, rootId),
          reparentingNodeId,
          reparentForbiddenIds,
          {
            onReparentTargetSelect: (newParentId) => {
              if (reparentingNodeId)
                void onReparentRef.current?.(reparentingNodeId, newParentId);
            },
            onNodeClick: (data, event, clickedElement) => {
              centerOnElementRef.current(
                clickedElement,
                ZOOM_FOCUS_SCALE,
              );
              showNodeInfoRef.current(
                data,
                clickedElement,
                viewportRef.current,
              );
              onNodeClickRef.current?.(data, event);
            },
            onNodeDoubleClick: (data) => focusOnNodeRef.current(data.id),
            onNodeHover: (data) => onNodeHoverRef.current?.(data),
            deferredClick: activationClickRef.current,
          },
          wheelItemCountRange,
          {
            deferLabels: true,
            rootLinkOrigin,
            selectedNodeId: panel?.node.id ?? null,
            dotRadiusMemory: dotRadiusMemoryRef.current,
            nodeFillOf: (node) => getGenreNodeStyle(index, node.id).fill,
          },
        );
      });
    });

    coreHierarchyByRootId.forEach((branches, rootId) => {
      // A hidden root draws no link: its direct children are the top of their branches.
      const rootLinkOrigin =
        rootId === hiddenRootIdResolved
          ? undefined
          : getRadialPointOnCircle(rootChipAngleByRootId.get(rootId) ?? 0, coreRootCircleRadius);

      const sectorGroup = originGroup
        .append("g")
        .attr("class", "gtv-wheel-core-sector")
        .attr("data-gtv-root-id", rootId);

      const coreBranches = coreLayoutsByRootId.get(rootId) ?? [];
      branches.forEach(({ hierarchy }, branchIndex) => {
        const undergroundIds = new Set(
          hierarchy
            .descendants()
            .filter((d) => d.ancestors().some((a) => a.data.scene === "underground"))
            .map((d) => d.data.id),
        );
        const { laidOut } = coreBranches[branchIndex]!;
        const reparentForbiddenIds = reparentingNodeId
          ? (laidOut
              .descendants()
              .find((d) => d.data.id === reparentingNodeId)
              ?.descendants()
              .map((d) => d.data.id) ?? [])
          : [];

        const branchGroup = sectorGroup
          .append("g")
          .attr("class", "gtv-wheel-core-branch")
          .attr("data-gtv-branch-index", branchIndex);

        renderPopSubtree(
          d3,
          branchGroup,
          laidOut,
          getGenreNodeColor(index, rootId),
          reparentingNodeId,
          reparentForbiddenIds,
          {
            onReparentTargetSelect: (newParentId) => {
              if (reparentingNodeId)
                void onReparentRef.current?.(reparentingNodeId, newParentId);
            },
            onNodeClick: (data, event, clickedElement) => {
              centerOnElementRef.current(
                clickedElement,
                ZOOM_FOCUS_SCALE,
              );
              showNodeInfoRef.current(
                data,
                clickedElement,
                viewportRef.current,
              );
              onNodeClickRef.current?.(data, event);
            },
            onNodeDoubleClick: (data) => focusOnNodeRef.current(data.id),
            onNodeHover: (data) => onNodeHoverRef.current?.(data),
            deferredClick: activationClickRef.current,
          },
          wheelItemCountRange,
          {
            isCoreSector: true,
            deferLabels: true,
            rootLinkOrigin,
            selectedNodeId: panel?.node.id ?? null,
            dotRadiusMemory: dotRadiusMemoryRef.current,
            nodeFillOf: (node) => {
              const fill = getGenreNodeStyle(index, node.id).fill;
              return undergroundIds.has(node.id) ? shadeSurface(fill, UNDERGROUND_DARKEN_RATIO) : fill;
            },
          },
        );
      });
    });

    if (centerSubtreeHierarchy) {
      const laidOutCenter = computeCenterRadialLayout(
        d3,
        centerSubtreeHierarchy,
        0,
        POP_TREE_DEPTH_RADIAL_SPACING,
      );
      const reparentForbiddenIds = reparentingNodeId
        ? (laidOutCenter
            .descendants()
            .find((d) => d.data.id === reparentingNodeId)
            ?.descendants()
            .map((d) => d.data.id) ?? [])
        : [];

      const centerSectorGroup = originGroup
        .append("g")
        .attr("class", "gtv-wheel-center-sector");

      renderPopSubtree(
        d3,
        centerSectorGroup,
        laidOutCenter,
        centerNodeColor,
        reparentingNodeId,
        reparentForbiddenIds,
        {
          onReparentTargetSelect: (newParentId) => {
            if (reparentingNodeId)
              void onReparentRef.current?.(reparentingNodeId, newParentId);
          },
          onNodeClick: (data, event, clickedElement) => {
            centerOnElementRef.current(
              clickedElement,
              ZOOM_FOCUS_SCALE,
            );
            showNodeInfoRef.current(
              data,
              clickedElement,
              viewportRef.current,
            );
            onNodeClickRef.current?.(data, event);
          },
          onNodeDoubleClick: (data) => focusOnNodeRef.current(data.id),
          onNodeHover: (data) => onNodeHoverRef.current?.(data),
          deferredClick: activationClickRef.current,
        },
        wheelItemCountRange,
        {
          skipRootNode: true,
          deferLabels: true,
          isMainstreamSector: isCenterMainstream,
          selectedNodeId: panel?.node.id ?? null,
          dotRadiusMemory: dotRadiusMemoryRef.current,
          nodeFillOf: (node) => getGenreNodeStyle(index, node.id).fill,
        },
      );
    }

    // Each branch draws its own links, so a later branch's links would paint over earlier ones' labels.
    const linksLayer = originGroup.insert("g", ":first-child").attr("class", "gtv-wheel-links").node()!;
    originGroup.selectAll<SVGPathElement, unknown>("path.gtv-link").each(function () {
      linksLayer.appendChild(this);
    });

    renderRootLabels(originGroup, [
      {
        id: centerNode.id,
        name: centerNode.name,
        x: 0,
        y: 0,
        radius: centerChipDiameter / 2,
        itemCount: centerNode.itemCount,
        alwaysShown: true,
        muted: centerNode.muted,
      },
      ...groups.map((group) => {
        const itemCount = rootItemCountById.get(group.root.id)!;
        if (group.root.id === hiddenRootIdResolved) {
          const { x, y } = getRadialPointOnCircle(
            rootAngleByRootId.get(group.root.id) ?? 0,
            collapsedRootLabelRadius(mainstreamCircleRadius, coreRootCircleRadius),
          );
          return {
            id: group.root.id,
            name: group.root.name,
            x,
            y,
            radius: 0,
            itemCount,
            fill: getGenreNodeStyle(index, group.root.id).fill,
            muted: group.root.muted,
            centered: true,
          };
        }
        const { x, y } = getRadialPointOnCircle(
          rootChipAngleByRootId.get(group.root.id) ?? 0,
          coreRootCircleRadius,
        );
        return {
          id: group.root.id,
          name: group.root.name,
          x,
          y,
          radius: rootRadiusById.get(group.root.id)!,
          itemCount,
          fill: getGenreNodeStyle(index, group.root.id).fill,
          muted: group.root.muted,
        };
      }),
    ], wheelItemCountRange);
    // A root's name usually spills past its chip, so its label forwards clicks to the chip. The
    // overlay copies these handlers onto the label it mounts (see mountRadialScreenLabels).
    originGroup
      .selectAll<SVGGElement, RootLabelDatum>("g.gtv-root-label")
      .on("click", (event, d) => {
        if (d.centered) {
          // currentTarget is null once dispatch returns, so the deferred action needs the element now.
          const label = event.currentTarget as SVGGElement;
          activationClickRef.current.schedule(
            () => activateRootRef.current(d.id, label, event),
            () => focusOnNodeRef.current(d.id),
            d.id,
          );
          return;
        }
        const chip =
          d.id === centerNode.id
            ? centerChipRef.current
            : viewportRef.current?.querySelector<HTMLButtonElement>(`#group-${CSS.escape(d.id)}`);
        chip?.click();
      })
      .on("dblclick", (_event, d) => activationClickRef.current.doubleClick(() => focusOnNodeRef.current(d.id)));
    originGroupRef.current = originGroup.node();
    // The overlay's first placement waits for the fit effect below: a subscription replays the
    // pre-fit view synchronously, and placing labels there costs a full pass the fit replaces.
    // Release delivers the view as it is then, once per commit.
    let holdingView = true;
    let heldListener: PanZoomViewListener | undefined;
    const subscribeHeld = (listener: PanZoomViewListener) => {
      heldListener = listener;
      const unsubscribe = subscribeView((view, settled) => {
        if (!holdingView) listener(view, settled);
      });
      return () => {
        heldListener = undefined;
        unsubscribe();
      };
    };
    const unmountLabels = mountRadialScreenLabels(originGroup, screenLabelsRef.current, wheelItemCountRange, subscribeHeld);
    releaseLabelViewRef.current = () => {
      holdingView = false;
      const listener = heldListener;
      if (!listener) return;
      let current: PanZoomView | undefined;
      subscribeView((view) => {
        current = view;
      })();
      if (current) listener(current, true);
    };
    return () => {
      originGroupRef.current = null;
      releaseLabelViewRef.current = null;
      unmountLabels();
    };
  }, [
    subscribeView,
    centerNode,
    centerHasPopDisc,
    centerChipDiameter,
    groups,
    rootItemCountById,
    rootRadiusById,
    hiddenRootIdResolved,
    index,
    popHierarchyByRootId,
    coreHierarchyByRootId,
    coreLayoutsByRootId,
    coreRootCircleRadius,
    svgCanvasRadius,
    mainstreamCircleRadius,
    rootChipAngleByRootId,
    rootAngleByRootId,
    reparentingNodeId,
    centerSubtreeHierarchy,
    centerNodeColor,
    isCenterMainstream,
    wheelItemCountRange,
    panel?.node.id,
  ]);

  // Google Maps-style region label: once pan/zoom settles with the viewport center inside a ring
  // root's sector whose own chip is off-screen, names that root in an empty spot. Kept in place
  // until it leaves the viewport, its root changes, or zoom drifts its on-screen size out of range.
  const { panX, panY } = panZoom;
  // Primitive dependencies: hosts often pass a new inset object on every render, which must not restart the relayout.
  const insetLeft = obscuredInset?.left ?? 0;
  const insetRight = obscuredInset?.right ?? 0;
  const insetBottom = obscuredInset?.bottom ?? 0;
  useEffect(() => {
    const timeout = setTimeout(() => {
      const viewport = viewportRef.current;
      const wheel = wheelCircleRef.current;
      if (!viewport || !wheel) return;
      const vp = viewport.getBoundingClientRect();
      const wheelRect = wheel.getBoundingClientRect();
      const wheelX = wheelRect.left + wheelRect.width / 2;
      const wheelY = wheelRect.top + wheelRect.height / 2;
      const sectors = groups.map((group) => ({
        id: group.root.id,
        center: continuousAngleByRootId.get(group.root.id) ?? 0,
        span: sectorSpanByRootId.get(group.root.id) ?? 360,
      }));
      const rootIdAt = (x: number, y: number) =>
        Math.hypot(x - wheelX, y - wheelY) <= mainstreamCircleRadius * zoomScale
          ? null
          : findSectorAtAngle((Math.atan2(x - wheelX, wheelY - y) * 180) / Math.PI, sectors);
      const isOnScreen = (r: DOMRect) =>
        r.right > vp.left && r.left < vp.right && r.bottom > vp.top && r.top < vp.bottom;
      // The part of the viewport the host does not cover with its inset.
      const visible = { x0: vp.left + insetLeft, y0: vp.top, x1: vp.right - insetRight, y1: vp.bottom - insetBottom };

      const rootId = rootIdAt(vp.left + vp.width / 2, vp.top + vp.height / 2);
      const chip = rootId && viewport.querySelector(`#group-${CSS.escape(rootId)}`);
      if (!rootId || !chip || isOnScreen(chip.getBoundingClientRect())) {
        setRegionLabel(null);
        return;
      }

      const shown = regionLabelRef.current?.getBoundingClientRect();
      const shownPx = (regionLabel?.fontSize ?? 0) * zoomScale;
      if (
        regionLabel?.rootId === rootId &&
        shown &&
        shown.left >= visible.x0 &&
        shown.right <= visible.x1 &&
        shown.top >= visible.y0 &&
        shown.bottom <= visible.y1 &&
        shownPx >= REGION_LABEL_MIN_PX &&
        shownPx <= REGION_LABEL_MAX_PX
      )
        return;

      const name = index.byId.get(rootId)?.name ?? "";
      const obstacles = Array.from(
        viewport.querySelectorAll(
          ".gtv-node-dot, .gtv-node-label:not(.gtv-node-label--hidden), .gtv-root-label, .gtv-wheel-chip, .gtv-wheel-floating-controls",
        ),
      )
        .map((element) => element.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.height > 0)
        .map((r) => ({ x0: r.left, y0: r.top, x1: r.right, y1: r.bottom }));
      const inset = REGION_LABEL_TARGET_PX / 2;
      const spot = pickEmptyLabelSpot(
        {
          x0: visible.x0 + inset,
          y0: visible.y0 + inset,
          x1: visible.x1 - inset,
          y1: visible.y1 - inset,
        },
        name.length * REGION_LABEL_TARGET_PX * LABEL_CHAR_WIDTH_RATIO,
        REGION_LABEL_TARGET_PX,
        obstacles,
        (x, y) => rootIdAt(x, y) === rootId,
      );
      setRegionLabel(
        spot && {
          rootId,
          x: (spot.x - vp.left - panX) / zoomScale,
          y: (spot.y - vp.top - panY) / zoomScale,
          fontSize: REGION_LABEL_TARGET_PX / zoomScale,
        },
      );
    }, LABEL_RELAYOUT_DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [
    panX,
    panY,
    zoomScale,
    groups,
    continuousAngleByRootId,
    sectorSpanByRootId,
    mainstreamCircleRadius,
    index,
    regionLabel,
    insetLeft,
    insetRight,
    insetBottom,
  ]);

  // Starts the view fit to the wheel + rendered pop sectors instead of at scale 1 / pan (0, 0) —
  // guarded so it only fires once popSvgRef has actually rendered content, and never again
  // afterward so it doesn't fight the user's own pan/zoom on later selections/expansions.
  // Measures two boxes, and only when the group, wheel size or frame changes: a per-node union made every
  // zoom and rerender cost grow with the tree. Refits from ResizeObserver read the stored group as well.
  const fitKeyRef = useRef<{ group: SVGGElement | null; radius: number; frame: string } | null>(null);
  useEffect(() => {
    const group = originGroupRef.current;
    const last = fitKeyRef.current;
    if (last && last.group === group && last.radius === coreRootCircleRadius && last.frame === viewportFrame) return;
    const elements = [wheelCircleRef.current, group];
    if (!elements.some(Boolean)) return;
    fitKeyRef.current = { group, radius: coreRootCircleRadius, frame: viewportFrame };
    panZoom.fitToFrame(elements, { silent: true });
  });
  // Declared after the fit effect, so it runs once the commit's fit has been applied on every path.
  useEffect(() => {
    const release = releaseLabelViewRef.current;
    releaseLabelViewRef.current = null;
    release?.();
  });

  // The center (and the focus node, which isn't drawn when its pop child is the center) has no
  // `#group-` element: its chip stands in for it.
  // An unfolded root has no chip: its centered label stands in for it.
  const nodeElement = (id: string) =>
    id === centerNode.id || id === focusNodeId
      ? centerChipRef.current
      : viewportRef.current?.querySelector(`#group-${CSS.escape(id)}`) ??
        viewportRef.current?.querySelector(`#${CSS.escape("gtv-root-label-" + id)}`);

  // Centers the viewport on a drawn node and opens its info panel, as a direct click would.
  const selectNode = (id: string, { automatic = false, notify = true } = {}) => {
    const node = index.byId.get(id);
    const element = nodeElement(id);
    if (!node || !element) return;
    panZoom.centerOnElement(element, ZOOM_FOCUS_SCALE, automatic);
    showNodeInfo(node, element, viewportRef.current, { notify });
  };

  // Mirrors the onNodeClick/onSelectNode handling below: once the node's sector is mounted, center the viewport on the
  // externally-selected node and open its info panel exactly as a direct click would.
  useEffect(() => {
    if (!selectedNodeId || openPanel?.node.id === selectedNodeId) return;
    // A folded root hides the selection; the fold's own effect clears it, so nothing refocuses onto the root.
    if (collapsed && collapsibleRootIdResolved !== undefined && isStrictRootDescendant(index.rootIdById, collapsibleRootIdResolved, selectedNodeId)) return;
    if (onFocusChange && index.byId.has(selectedNodeId) && !isInFrame(selectedNodeId)) {
      // Outside the current zoom (e.g. a search result): refocus on its top-level root, whose frame
      // holds its whole subtree (the whole tree for Mainstream Pop's lineage or a root itself);
      // this effect re-runs once the new frame is drawn.
      const [root] = index.ancestorsOf(selectedNodeId);
      onFocusChange(root && root.name !== CENTER_NODE_NAME && isZoomableNode(nodes, root.id) ? root.id : null, "search");
      return;
    }
    selectNode(selectedNodeId, { automatic: true, notify: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- panZoom re-created on pan/zoom; guarded by the openPanel?.node.id check above
  }, [selectedNodeId, index, openPanel, showNodeInfo, centerSubtreeNodeIds, ringRootById, focusNodeId, collapsed, collapsibleRootIdResolved]);

  // One divider per boundary between two angularly-adjacent ring roots — each root's own
  // continuous angle plus half its weight-proportional width (sectorSpanByRootId) lands exactly on
  // the boundary with its next neighbor, since computeRadialLayout tiles the roots' widths
  // contiguously around the circle.
  const dividers = useMemo(() => {
    if (groups.length <= 1) return [];
    return groups.map((group) => {
      const angle = continuousAngleByRootId.get(group.root.id) ?? 0;
      const width = sectorSpanByRootId.get(group.root.id) ?? 0;
      return { key: group.root.id, angleDeg: angle + width / 2 };
    });
  }, [groups, continuousAngleByRootId, sectorSpanByRootId]);

  // One tinted sector fan per root, bounded by its own weight-proportional width — rather
  // than bisected neighbor angles (see computeSectorWidths's doc comment).
  // A lone root has no sector wash, but still owns the whole circle its underground rings are cut from.
  const backdropSectors = useMemo(() => {
    const single = groups.length <= 1;
    return groups.map((group) => {
      const angle = continuousAngleByRootId.get(group.root.id) ?? 0;
      const width = single ? 360 : (sectorSpanByRootId.get(group.root.id) ?? 0);
      const color = getGenreNodeColor(index, group.root.id);
      const sceneFill = getSceneWashFill(color, group.root.muted);
      return {
        key: group.root.id,
        startDeg: angle - width / 2,
        endDeg: angle + width / 2,
        fill: single ? "transparent" : getSectorWashFill(color, group.root.muted),
        scenes: (coreLayoutsByRootId.get(group.root.id) ?? []).flatMap(({ laidOut, angle: branchAngle, span }) =>
          computeUndergroundSceneSpans(laidOut, branchAngle, span).map(({ id, startDeg, endDeg }) => ({
            key: `${group.root.id}-${id}`,
            startDeg,
            endDeg,
            fill: sceneFill,
          })),
        ),
      };
    });
  }, [groups, continuousAngleByRootId, sectorSpanByRootId, index, coreLayoutsByRootId]);

  const zoomBreadcrumb = onFocusChange && focusNodeId !== null ? (className?: string) => (
    <Breadcrumb
      className={className}
      home={{
        label: "All genres",
        icon: breadcrumbHomeIcon,
        onSelect: () => {
          closeNodeInfo();
          onFocusChange(null, "root");
        },
      }}
      items={[
        ...index.ancestorsOf(focusNodeId).filter((ancestor) => isZoomableNode(nodes, ancestor.id)),
        ...(index.byId.has(focusNodeId) ? [index.byId.get(focusNodeId)!] : []),
      ].map(({ id, name }) => ({ id, label: name }))}
      onSelect={(id) => {
        closeNodeInfo();
        onFocusChange(id, "back");
      }}
      onSelectCurrent={reparentingNodeId ? undefined : () => selectNode(focusNodeId)}
    />
  ) : undefined;

  return (
    <div
      ref={viewportRef}
      aria-busy={busy}
      className={[
        "gtv-wheel-container",
        "gtv-wheel-container--radial",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      style={
        {
          "--gtv-wheel-radius": `${coreRootCircleRadius}px`,
          "--gtv-wheel-svg-radius": `${svgCanvasRadius}px`,
          "--gtv-wheel-rotation-transition-ms": `${WHEEL_ROTATION_TRANSITION_MS}ms`,
          "--gtv-wheel-rotation-easing": WHEEL_ROTATION_EASING,
          touchAction: panZoom.touchAction,
        } as React.CSSProperties
      }
      onPointerDown={panZoom.handlePointerDown}
    >
      <div
        ref={stageRef}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: "100%",
          height: "100%",
          transform: panZoom.transform,
          transformOrigin: "0 0",
        }}
      >
        <div className="gtv-wheel-stage">
          <WheelBackdrop
            subscribeView={subscribeView}
            viewportSize={viewportSize}
            sectors={backdropSectors}
            innerSceneRadius={coreRootCircleRadius}
            dividers={dividers}
            layoutKey={coreRootCircleRadius}
          />
          <div className="gtv-wheel-circle" ref={wheelCircleRef} />

          {isPopExpanded && (
            <div
              className="gtv-wheel-middle-circle"
              style={
                {
                  "--gtv-wheel-middle-radius": `${middleCircleFloor}px`,
                } as React.CSSProperties
              }
            />
          )}

          {/* Inner/middle tints sit in their own .gtv-wheel layer, rendered before the node svg
              below, so they paint under the developed nodes instead of dulling them. The sector
              washes, underground rings and dividers are the WheelBackdrop, first in the stage. */}
          <div className="gtv-wheel">
            <div className="gtv-wheel-inner-tint" />

            {isPopExpanded && (
              <div
                className="gtv-wheel-middle-tint"
                style={
                  {
                    "--gtv-wheel-middle-radius": `${middleCircleFloor}px`,
                  } as React.CSSProperties
                }
              />
            )}
          </div>

          <svg
            ref={popSvgRef}
            className="gtv-wheel-pop-layer"
            width={svgCanvasRadius * 2}
            height={svgCanvasRadius * 2}
          />

          <div className="gtv-wheel-center-node">
            <div className="gtv-wheel-chip-anchor">
              <button
                ref={centerChipRef}
                data-gtv-node-id={centerNode.id}
                type="button"
                className={[
                  "gtv-wheel-chip",
                  centerHasPopDisc && "gtv-wheel-chip--center",
                  "gtv-wheel-chip--circle",
                  centerNode.muted && "gtv-wheel-chip--muted",
                ]
                  .filter(Boolean)
                  .join(" ")}
                style={
                  {
                    width: centerChipDiameter,
                    "--gtv-wheel-chip-base-height": `${centerChipDiameter}px`,
                    "--gtv-chip-color": centerNodeColor,
                    ...((panel?.node.id === centerNode.id || panel?.node.id === focusNodeId) && {
                      borderColor: ACCENT_COLOR,
                      borderWidth: calculateSelectedNodeBorderWidth(centerChipDiameter / 2),
                    }),
                  } as React.CSSProperties
                }
                onClick={(event) => {
                  const chip = event.currentTarget;
                  const nativeEvent = event.nativeEvent;
                  activationClickRef.current.schedule(() => {
                    panZoom.centerOnElement(
                      chip,
                      ZOOM_FOCUS_SCALE,
                    );
                    if (!reparentingNodeId) {
                      showNodeInfo(centerNode, chip, viewportRef.current);
                      onNodeClick?.(centerNode, nativeEvent);
                    }
                  }, () => focusOnNode(centerNode.id), centerNode.id);
                }}
                onDoubleClick={() => activationClickRef.current.doubleClick(() => focusOnNode(centerNode.id))}
                aria-label={centerNode.name}
              />
            </div>
          </div>

          <div className="gtv-wheel">
            {groups.map((group, groupIndex) => {
              if (group.root.id === hiddenRootIdResolved) return null;
              const slot = layout[groupIndex];
              const root = index.byId.get(group.root.id)!;
              const angle =
                (continuousAngleByRootId.get(group.root.id) ?? slot?.angle ?? 0) +
                ((rootChipAngleByRootId.get(group.root.id) ?? 0) - (rootAngleByRootId.get(group.root.id) ?? 0));
              const chipColor = getGenreNodeStyle(index, group.root.id).fill;
              const diameter = 2 * rootRadiusById.get(group.root.id)!;
              return (
                <div
                  key={group.root.id}
                  className="gtv-wheel-slot"
                  style={
                    { "--gtv-chip-angle": `${angle}deg` } as React.CSSProperties
                  }
                >
                  <div className="gtv-wheel-chip-anchor">
                    <button
                      type="button"
                      id={`group-${group.root.id}`}
                      className={[
                        "gtv-wheel-chip gtv-wheel-chip--selected gtv-wheel-chip--circle",
                        group.root.muted && "gtv-wheel-chip--muted",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      style={
                        {
                          width: diameter,
                          "--gtv-wheel-chip-base-height": `${diameter}px`,
                          "--gtv-chip-color": chipColor,
                          ...(panel?.node.id === group.root.id && {
                            borderColor: ACCENT_COLOR,
                            borderWidth: calculateSelectedNodeBorderWidth(diameter / 2),
                          }),
                        } as React.CSSProperties
                      }
                      aria-label={group.root.name}
                      onPointerEnter={() => onNodeHover?.(root)}
                      onClick={(event) => {
                        const chip = event.currentTarget;
                        const nativeEvent = event.nativeEvent;
                        activationClickRef.current.schedule(
                          () => activateRootRef.current(group.root.id, chip, nativeEvent),
                          () => focusOnNode(group.root.id),
                          group.root.id,
                        );
                      }}
                      onDoubleClick={() => activationClickRef.current.doubleClick(() => focusOnNode(group.root.id))}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        {regionLabel && index.byId.has(regionLabel.rootId) && (
          <div
            ref={regionLabelRef}
            className="gtv-wheel-region-label"
            aria-hidden="true"
            style={
              {
                "--gtv-region-label-x": `${regionLabel.x}px`,
                "--gtv-region-label-y": `${regionLabel.y}px`,
                "--gtv-region-label-size": `${regionLabel.fontSize}px`,
                "--gtv-region-label-color": getGenreNodeColor(index, regionLabel.rootId),
                "--gtv-region-label-halo-width": LABEL_HALO_STROKE_EM,
                "--gtv-region-label-halo": labelHaloColor(getGenreNodeColor(index, regionLabel.rootId)),
              } as React.CSSProperties
            }
          >
            {index.byId.get(regionLabel.rootId)!.name}
          </div>
        )}
      </div>


      <svg ref={screenLabelsRef} className="gtv-wheel-screen-labels" />

      {zoomBreadcrumb && (renderBreadcrumb ? renderBreadcrumb(zoomBreadcrumb()) : zoomBreadcrumb("gtv-wheel-breadcrumb"))}

      <FloatingControls
        panZoom={panZoom}
        zoomControls={showZoomControls}
        leading={floatingControlsLeading}
        busy={busy}
        onFit={() => panZoom.fitToFrame([wheelCircleRef.current, originGroupRef.current])}
      />
    </div>
  );
}
