"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as d3 from "d3";

import { GenreTreeRootGroup, groupNodesByRoot } from "./root-grouping";
import { useTreeIndex } from "./use-tree-index";
import {
  buildCoreHierarchy,
  calculateCoreSubtreeRadialExtent,
  computeCoreRadialLayout,
} from "./core-radial-layout";
import {
  getRadialPointOnCircle,
  POP_WEDGE_SPAN_DEGREES,
  renderPopSubtree,
} from "./pop-core-radial-layout";
import { splitRootGroupBySide } from "./pop-core-split";
import {
  calculateWheelRadiusForAngles,
  computeRadialLayout,
  computeSectorWidths,
  RadialSlot,
  subdivideWedge,
} from "./radial-wheel-geometry";
import { FloatingControls } from "./FloatingControls";
import { useExposeNodeStyleResolver } from "./use-expose-node-style";
import { queryTreeContentElements } from "./zoom-pan";
import { usePanZoom } from "./use-pan-zoom";
import { WheelBackdrop } from "./WheelBackdrop";
import { useNodeInfoPanel } from "./use-node-info-panel";
import { GenreTreeNode, GenreTreeProps } from "./types";
import {
  calculateNodeDimensions,
  calculateNodeFontSize,
  getGenreTreeColor,
  getItemCountRange,
  getTextColorOnFill,
  getWheelChipVars,
  getSectorWashFill,
  isWhiteFill,
  MAX_NODE_WIDTH,
  PER_TREE_ACCENT_DOT,
  POP_TREE_DEPTH_RADIAL_SPACING,
  WHEEL_RADIUS,
  WHEEL_ROTATION_EASING,
  WHEEL_ROTATION_TRANSITION_MS,
  ZOOM_FOCUS_SCALE,
} from "./constants";

export interface WheelRadialCoreProps
  extends Omit<GenreTreeProps, "nodes" | "rootColor" | "orientation"> {
  nodes: GenreTreeNode[];
  /** Fired whenever the top (just-clicked) root changes — on mount with the default selection,
   * and on every chip click. */
  onRootSelect?: (rootId: string) => void;
  /** Optional label centered on the wheel's pivot point, e.g. a brand name. */
  centerLabel?: string;
}

// The wheel always lands the just-clicked root on the right (matches GenreTreeWheelRight's own
// landingAngle=90 convention) — see computeRadialLayout's doc comment for why.
const LANDING_ANGLE = 90;

// Unwraps computeRadialLayout's [0, 360)-wrapped angles into each root's own continuous
// (possibly >360 or negative) angle, nearest to its `previous` value — see the doc comment where
// this is used in WheelRadialCore for why plain wrapped angles cause a wrong-direction transition.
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
 * width proportional to its own subtree's node count (see `computeRadialLayout`), every one of
 * them fully developed (full subtree mounted) at once. Clicking any chip re-lays-out the whole
 * ring so that root lands on the right and recalculates every other root's angle from scratch.
 * Unlike `WheelCore`, there's no single wheel-wide rotation to animate — every root's angle is
 * recomputed fresh from `(rootWeights, topIndex, LANDING_ANGLE)` each render, then unwrapped
 * per chip (see `continuousAngleByRootId`) so each chip's own CSS transition always takes its own
 * shortest path instead of snapping through a 360deg/0deg wraparound.
 *
 * Each root's own subtree fans outward from the wheel's circle in polar coordinates (see
 * `computeCoreRadialLayout`), within an 80deg wedge centered on the root's angle — the same wedge
 * geometry and shared `<svg>` layer used by the pop/core wheel.
 */
export function WheelRadialCore({
  nodes,
  className,
  onRootSelect,
  centerLabel,
  playingNodeId = null,
  playState,
  reparentingNodeId = null,
  onPlayPause,
  onAddChild,
  onRenameRequest,
  onDeleteRequest,
  onReparentRequest,
  onReparent,
  onNodeClick,
  additionalActions,
  onSelectedNodeChange,
  obscuredInset,
  onNodeStyleResolverChange,
  itemCountScaleMax,
  nodeCountForSizing,
  wheelZoom,
  defaultViewport,
  viewportRestore,
  onViewportChange,
  showZoomControls = "auto",
  floatingControlsLeading,
  busy,
  selectedNodeId,
}: WheelRadialCoreProps) {
  const fullNodeCountForSizing = nodeCountForSizing ?? nodes.length;
  const index = useTreeIndex(nodes);
  const groups = useMemo(() => groupNodesByRoot(nodes), [nodes]);
  const rootColorOf = (node: GenreTreeNode) =>
    getGenreTreeColor(index.byId.get(index.rootIdById.get(node.id) ?? node.id)?.wikidataId, index.byId.get(index.rootIdById.get(node.id) ?? node.id)?.tmtId);
  useExposeNodeStyleResolver(onNodeStyleResolverChange, (node) => ({
    fill: rootColorOf(node),
    textColor: getTextColorOnFill(rootColorOf(node)),
  }));

  const [topRootId, setTopRootId] = useState<string | null>(
    groups[0]?.root.id ?? null,
  );
  const viewportRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const viewportFrame = useMemo(() => JSON.stringify(nodes.map(({ id, parentId, side }) => [id, parentId, side])), [nodes]);
  const panZoom = usePanZoom(viewportRef, wheelZoom, stageRef, { defaultViewport, viewportRestore, selectedNodeId: selectedNodeId, obscuredInset, onViewportChange, frameKey: viewportFrame });
  const { panel, showNodeInfo } = useNodeInfoPanel({ selectedNodeId, onSelectedNodeChange });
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
  const wheelCircleRef = useRef<HTMLDivElement>(null);
  const coreSvgRef = useRef<SVGSVGElement>(null);

  // Falls back to the first root without writing state back when the explicitly selected root
  // disappears from `nodes` — avoids a setState-in-effect cascading render for derived state.
  const effectiveTopRootId = groups.some((group) => group.root.id === topRootId)
    ? topRootId
    : (groups[0]?.root.id ?? null);
  const topIndex = Math.max(
    groups.findIndex((group) => group.root.id === effectiveTopRootId),
    0,
  );

  // Weighted by each root's own rendered core branch (splitRootGroupBySide), not group.nodes.length
  // — group.nodes also includes the root's pop branch (see coreHierarchyByRootId below), which this
  // component never renders, so weighting by it would inflate a root's slice past what it actually
  // draws whenever it has a large hidden pop branch.
  const rootWeights = useMemo(
    () => groups.map((group) => splitRootGroupBySide(group).coreNodes.length),
    [groups],
  );

  const layout = useMemo(
    () => computeRadialLayout(rootWeights, topIndex, LANDING_ANGLE),
    [rootWeights, topIndex],
  );

  // computeRadialLayout always returns angles wrapped to [0, 360) — re-rendering with a fresh
  // wrapped value on every selection change means a chip landing back near 0deg (top) has to
  // transition from e.g. 270deg down through 90/0, i.e. always counterclockwise, regardless of
  // which way the ring conceptually just turned. Track each chip's own last displayed (unwrapped)
  // angle and add/subtract full turns so its CSS transition always takes its own shortest path.
  // Recomputed by comparing against `layout` right in the render body (React's sanctioned
  // "adjusting state during render" pattern — see the React docs on storing info from previous
  // renders) rather than in an effect, so there's no extra committed frame with stale angles.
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

  const rootItemCountById = useMemo(
    () => new Map(groups.map((group) => [group.root.id, group.root.itemCount])),
    [groups],
  );

  const rootItemCountRange = useMemo(
    () =>
      getItemCountRange(
        groups.map((group) => ({
          itemCount: rootItemCountById.get(group.root.id)!,
        })),
        { itemCountScaleMax, nodeCountForSizing: fullNodeCountForSizing },
      ),
    [groups, rootItemCountById, itemCountScaleMax, fullNodeCountForSizing],
  );

  // Node cards scale against the whole tree's item counts, not just their own subtree's — a
  // shallow root's few nodes can have a narrow itemCount spread that would otherwise get stretched
  // across the full size range and render wildly inconsistent card sizes next to deeper siblings.
  const wheelItemCountRange = useMemo(
    () => getItemCountRange(nodes, { itemCountScaleMax, nodeCountForSizing: fullNodeCountForSizing }),
    [nodes, itemCountScaleMax, fullNodeCountForSizing],
  );

  // Real angular sector each ring root owns, proportional to its own weight (rootWeights) out of
  // the total — same widths computeRadialLayout placed chips with, so a root's wedge below is
  // guaranteed to fit within its actual sector without spilling into a neighbor's, regardless of
  // how uneven neighboring roots' weights are (see computeSectorWidths's doc comment).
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
    (rootId: string) =>
      Math.min(
        POP_WEDGE_SPAN_DEGREES,
        sectorSpanByRootId.get(rootId) ?? POP_WEDGE_SPAN_DEGREES,
      ),
    [sectorSpanByRootId],
  );

  // Each root's own single angle on the ring — a link from the root down to any of its branches
  // must originate from the root's own unique chip position, not a branch's sub-wedge angle.
  const rootAngleByRootId = useMemo(() => {
    const map = new Map<string, number>();
    groups.forEach((group, index) => {
      map.set(group.root.id, layout[index]?.angle ?? 0);
    });
    return map;
  }, [groups, layout]);

  // Only roots that actually have children get a hierarchy built — a childless root has nothing
  // to fan outward. A root's pop-side branch (splitRootGroupBySide) is excluded here the same way
  // GenreTreeWheelRadialPopCoreBase excludes it, since this component has no separate pop
  // rendering path and mixing both branches' direct children into buildCoreHierarchy would leave
  // more than one node with no in-set parent — d3.stratify() rejects that as "multiple roots". A
  // root's wedge (capped at POP_WEDGE_SPAN_DEGREES) is subdivided across its own core branches,
  // weighted by each branch's node count — mirrors how ring roots themselves share the full circle.
  const coreHierarchyByRootId = useMemo(() => {
    const map = new Map<
      string,
      { hierarchy: d3.HierarchyNode<GenreTreeNode>; angle: number; span: number }[]
    >();
    groups.forEach((group) => {
      const { coreBranches } = splitRootGroupBySide(group);
      if (coreBranches.length === 0) return;
      const rootAngle = rootAngleByRootId.get(group.root.id)!;
      const wedgeSpan = wedgeSpanForRoot(group.root.id);
      const slices = subdivideWedge(
        rootAngle,
        wedgeSpan,
        coreBranches.map((branch) => branch.nodes.length),
      );
      map.set(
        group.root.id,
        coreBranches.map((branch, branchIndex) => ({
          hierarchy: buildCoreHierarchy(d3, branch.nodes),
          angle: slices[branchIndex]!.centerDeg,
          span: slices[branchIndex]!.spanDeg,
        })),
      );
    });
    return map;
  }, [groups, rootAngleByRootId, wedgeSpanForRoot]);

  // Floor every ring root sits on, driven purely by chip clearance — the base every root's
  // core wedge measures outward from, before the deepest developed subtree's extent is folded in.
  const chipClearanceFloor = useMemo(
    () =>
      calculateWheelRadiusForAngles(
        layout.map((slot) => slot.angle),
        wheelItemCountRange.maxNodeWidth ?? MAX_NODE_WIDTH,
        WHEEL_RADIUS,
      ),
    [layout, wheelItemCountRange.maxNodeWidth],
  );

  // How far past the ring roots' own circle the deepest developed root's subtree reaches —
  // computed as a delta (base radius 0) since the actual base (wheelRadius) isn't known yet;
  // folded into wheelRadius below, then re-applied at the real base for rendering.
  const maxCoreExtentDelta = useMemo(() => {
    let extent = 0;
    coreHierarchyByRootId.forEach((branches) => {
      branches.forEach(({ hierarchy }) => {
        extent = Math.max(
          extent,
          calculateCoreSubtreeRadialExtent(
            hierarchy,
            POP_TREE_DEPTH_RADIAL_SPACING,
            0,
          ),
        );
      });
    });
    return extent;
  }, [coreHierarchyByRootId]);

  const wheelRadius = useMemo(
    () => Math.max(chipClearanceFloor, chipClearanceFloor + maxCoreExtentDelta),
    [chipClearanceFloor, maxCoreExtentDelta],
  );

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
    if (!coreSvgRef.current) return;

    const svg = d3.select(coreSvgRef.current);
    svg.selectAll("*").remove();
    const originGroup = svg
      .append("g")
      .attr("transform", `translate(${wheelRadius}, ${wheelRadius})`);

    coreHierarchyByRootId.forEach((branches, rootId) => {
      const rootLinkOrigin = getRadialPointOnCircle(
        rootAngleByRootId.get(rootId) ?? 0,
        wheelRadius,
      );

      const sectorGroup = originGroup
        .append("g")
        .attr("class", "gtv-wheel-core-sector")
        .attr("data-gtv-root-id", rootId);

      branches.forEach(({ hierarchy, angle, span }, branchIndex) => {
        const laidOut = computeCoreRadialLayout(
          d3,
          hierarchy,
          angle,
          span,
          wheelRadius,
          POP_TREE_DEPTH_RADIAL_SPACING,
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
          .attr("class", "gtv-wheel-core-branch")
          .attr("data-gtv-branch-index", branchIndex);

        const rootColor = getGenreTreeColor(index.byId.get(rootId)?.wikidataId, index.byId.get(rootId)?.tmtId);
        renderPopSubtree(
          d3,
          branchGroup,
          laidOut,
          rootColor,
          reparentingNodeId,
          reparentForbiddenIds,
          {
            onPlayPause,
            onAddChild,
            onRenameRequest,
            onDeleteRequest,
            onReparentRequest,
            onReparentTargetSelect: (newParentId) => {
              if (reparentingNodeId)
                void onReparent?.(reparentingNodeId, newParentId);
            },
            onNodeClick: (data, event) => {
              const clickedElement = event.currentTarget as Element | null;
              centerOnElementRef.current(
                clickedElement,
                ZOOM_FOCUS_SCALE,
              );
              showNodeInfoRef.current(
                data,
                clickedElement,
                viewportRef.current,
              );
              onNodeClick?.(data, event);
            },
            additionalActions,
            playingNodeId,
            playState,
          },
          wheelItemCountRange,
          {
            isCoreSector: true,
            rootLinkOrigin,
            isMainstreamSector: isWhiteFill(rootColor),
            selectedNodeId: panel?.node.id ?? null,
          },
        );
      });
    });
  }, [
    index.byId,
    coreHierarchyByRootId,
    wheelRadius,
    rootAngleByRootId,
    reparentingNodeId,
    playingNodeId,
    playState,
    onPlayPause,
    onAddChild,
    onRenameRequest,
    onDeleteRequest,
    onReparentRequest,
    onReparent,
    onNodeClick,
    additionalActions,
    wheelItemCountRange,
    panel?.node.id,
  ]);

  // Starts the view fit to the wheel + rendered subtrees instead of at scale 1 / pan (0, 0) —
  // guarded so it only fires once anchored content has actually rendered, and never again
  // afterward so it doesn't fight the user's own pan/zoom on later selections.
  useEffect(() => {
    const elements = [wheelCircleRef.current, ...queryTreeContentElements(coreSvgRef.current)];
    if (!elements.some(Boolean)) return;
    panZoom.fitToFrame(elements, { silent: true });
  });

  const handleChipClick = (rootId: string) => {
    setTopRootId(rootId);
  };

  // Every root's core subtree is always mounted (see the SVG-building effect above), so an
  // externally-controlled selection (e.g. from a search result) never needs a root swap — just
  // locate its element and open the panel exactly as a direct click would.
  useEffect(() => {
    if (!selectedNodeId || panel?.node.id === selectedNodeId) return;
    const targetNode = index.byId.get(selectedNodeId);
    const element = viewportRef.current?.querySelector(
      `#group-${CSS.escape(selectedNodeId)}`,
    );
    if (!targetNode || !element) return;
    panZoom.centerOnElement(
      element,
      ZOOM_FOCUS_SCALE,
      true,
    );
    showNodeInfo(targetNode, element, viewportRef.current, { notify: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- panZoom re-created on pan/zoom; guarded by the panel?.node.id check above
  }, [selectedNodeId, index, panel, showNodeInfo]);

  // One divider per boundary between two angularly-adjacent roots — each root's own continuous
  // (unwrapped) angle plus half its weight-proportional width (sectorSpanByRootId) lands exactly on
  // the boundary with its next neighbor, since computeRadialLayout tiled the roots' widths
  // contiguously around the circle in the first place.
  const dividers = useMemo(() => {
    if (groups.length <= 1) return [];
    return groups.map((group) => {
      const angle = continuousAngleByRootId.get(group.root.id) ?? 0;
      const width = sectorSpanByRootId.get(group.root.id) ?? 0;
      return { key: group.root.id, angleDeg: angle + width / 2 };
    });
  }, [groups, continuousAngleByRootId, sectorSpanByRootId]);

  // One tinted sector fan per root, bounded by its own weight-proportional width rather than
  // bisected neighbor angles — see computeSectorWidths's doc comment for why bisection
  // under/over-shoots a root's true sector when its neighbors' weights differ a lot from its own.
  const backdropSectors = useMemo(() => {
    if (groups.length <= 1) return [];
    return groups.map((group) => {
      const angle = continuousAngleByRootId.get(group.root.id) ?? 0;
      const width = sectorSpanByRootId.get(group.root.id) ?? 0;
      return {
        key: group.root.id,
        startDeg: angle - width / 2,
        endDeg: angle + width / 2,
        fill: getSectorWashFill(getGenreTreeColor(group.root.wikidataId, group.root.tmtId), group.root.muted),
      };
    });
  }, [groups, continuousAngleByRootId, sectorSpanByRootId]);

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
          "--gtv-wheel-radius": `${wheelRadius}px`,
          "--gtv-wheel-rotation-transition-ms": `${WHEEL_ROTATION_TRANSITION_MS}ms`,
          "--gtv-wheel-rotation-easing": WHEEL_ROTATION_EASING,
          touchAction: panZoom.touchAction,
        } as React.CSSProperties
      }
      onPointerDown={panZoom.handlePointerDown}
    >
      {/* height: 100% (not just width) so this is the containing block the radial stage's own
          top/left: 50% measure against — see the equivalent comment on GenreTreeWheelBase. */}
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
            subscribeView={panZoom.subscribeView}
            viewportSize={panZoom.viewportSize}
            sectors={backdropSectors}
            dividers={dividers}
          />
          <div className="gtv-wheel-circle" ref={wheelCircleRef} />

          <svg
            ref={coreSvgRef}
            className="gtv-wheel-pop-layer"
            width={wheelRadius * 2}
            height={wheelRadius * 2}
          />

          {centerLabel && (
            <div className="gtv-wheel-center-label">{centerLabel}</div>
          )}

          <div className="gtv-wheel">
            {groups.map((group, index) => {
              const slot = layout[index];
              const angle =
                continuousAngleByRootId.get(group.root.id) ?? slot?.angle ?? 0;
              const chipColor = getGenreTreeColor(group.root.wikidataId, group.root.tmtId);
              const rootItemCount = rootItemCountById.get(group.root.id)!;
              const dimensions = calculateNodeDimensions(
                rootItemCount,
                rootItemCountRange,
              );
              const fontSize = calculateNodeFontSize(
                rootItemCount,
                rootItemCountRange,
              );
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
                        "gtv-wheel-chip gtv-wheel-chip--selected",
                        group.root.muted && "gtv-wheel-chip--muted",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      style={
                        {
                          width: dimensions.WIDTH,
                          // Height comes from --gtv-wheel-chip-base-height (see .gtv-wheel-chip in
                          // styles.css), not an inline `height`/`minHeight` — an inline `height` always
                          // wins the cascade over the CSS class's `height: calc(...)` hover override
                          // (inline style beats any stylesheet rule), silently pinning the box and
                          // breaking the hover growth again, same failure mode as before.
                          "--gtv-wheel-chip-base-height": `${dimensions.HEIGHT}px`,
                          ...getWheelChipVars(chipColor),
                        } as React.CSSProperties
                      }
                      onClick={(event) => {
                        panZoom.centerOnElement(
                          event.currentTarget,
                          ZOOM_FOCUS_SCALE,
                        );
                        handleChipClick(group.root.id);
                        if (!reparentingNodeId) {
                          showNodeInfo(
                            group.root,
                            event.currentTarget,
                            viewportRef.current,
                          );
                          onNodeClick?.(group.root, event.nativeEvent);
                        }
                      }}
                    >
                      {PER_TREE_ACCENT_DOT && (
                        <span className="gtv-wheel-chip-dot" />
                      )}
                      <span
                        className="gtv-node-label gtv-node-label--root"
                        style={{ fontSize }}
                      >
                        {group.root.name}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>


      <FloatingControls
        panZoom={panZoom}
        zoomControls={showZoomControls}
        leading={floatingControlsLeading}
        busy={busy}
        onFit={() => panZoom.fitToFrame([wheelCircleRef.current, ...queryTreeContentElements(coreSvgRef.current)])}
      />
    </div>
  );
}
