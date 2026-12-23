"use client";

import { useEffect, useRef, useMemo } from "react";
import * as d3 from "d3";

import { GenreTreeProps } from "./types";
import { buildTreeHierarchyStructure } from "./NodeHelper";
import {
  calculateSvgDimensions,
  createTreeLayout,
  setupTreeLayout,
  renderTree,
} from "./tree-renderer";
import {
  getGenreTreeColorByTmtId,
  getTextColorOnFill,
  TEXT_COLOR,
  tintSurface,
  ZOOM_FOCUS_SCALE,
  getItemCountRange,
} from "./constants";
import { FloatingControls } from "./FloatingControls";
import { useExposeNodeStyleResolver } from "./use-expose-node-style";
import { usePanZoom } from "./use-pan-zoom";
import { queryTreeContentElements } from "./zoom-pan";
import { useNodeInfoPanel } from "./use-node-info-panel";
import { useTreeIndex } from "./use-tree-index";

/**
 * Renders one connected hierarchy of `GenreTreeNode`s as an interactive D3/SVG tree.
 * Purely presentational: fetching, mutations, and popups are the consumer's responsibility,
 * wired through the callback props.
 */
export function GenreTree({
  nodes,
  className,
  rootColor,
  orientation = "horizontal",
  hideRoot = false,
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
  interactive = true,
  depthSpacingScale = 1,
  selectedNodeId: selectedNodeIdProp,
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
  busy,
}: GenreTreeProps) {
  const index = useTreeIndex(nodes);
  const svgRef = useRef<SVGSVGElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const viewportFrame = useMemo(() => JSON.stringify([orientation, nodes.map(({ id, parentId, side }) => [id, parentId, side])]), [nodes, orientation]);
  const panZoom = usePanZoom(viewportRef, wheelZoom, stageRef, { defaultViewport, viewportRestore, selectedNodeId: selectedNodeIdProp, obscuredInset, centeringInset, centeringRevision, onViewportChange, frameKey: viewportFrame });
  const { panel, showNodeInfo } = useNodeInfoPanel({ selectedNodeId: selectedNodeIdProp, onSelectedNodeChange });
  const itemCountRange = useMemo(
    () => getItemCountRange(nodes, { itemCountScaleMax, nodeCountForSizing: nodeCountForSizing ?? nodes.length }),
    [nodes, itemCountScaleMax, nodeCountForSizing],
  );
  const showNodeInfoRef = useRef(showNodeInfo);
  useEffect(() => {
    showNodeInfoRef.current = showNodeInfo;
  });
  // Read via a ref inside the D3 render effect below rather than depending on `panZoom` directly —
  // its identity changes every render, which would otherwise re-run (and re-mount the whole D3
  // tree) on every pan/zoom, exactly what that effect's own dependency list is designed to avoid.
  const centerOnElementRef = useRef(panZoom.centerOnElement);
  useEffect(() => {
    centerOnElementRef.current = panZoom.centerOnElement;
  });

  const { treeData, resolvedRootColor, svgWidth, svgHeight } = useMemo(() => {
    const root = buildTreeHierarchyStructure(d3, nodes);
    const originalTreeData = createTreeLayout(
      d3,
      root,
      orientation,
      depthSpacingScale,
      itemCountRange,
    );
    const {
      svgWidth: width,
      svgHeight: height,
      highestVerticalCoordinate,
      rootDepthOffset,
    } = calculateSvgDimensions(
      d3,
      originalTreeData,
      orientation,
      hideRoot,
      depthSpacingScale,
      itemCountRange,
    );
    const reshapedTreeData = setupTreeLayout(
      d3,
      originalTreeData,
      highestVerticalCoordinate,
      orientation,
      rootDepthOffset,
      width,
      depthSpacingScale,
      itemCountRange,
    );

    return {
      treeData: reshapedTreeData,
      resolvedRootColor: rootColor ?? getGenreTreeColorByTmtId(root.data.tmtId),
      svgWidth: width,
      svgHeight: height,
    };
  }, [nodes, rootColor, orientation, hideRoot, depthSpacingScale, itemCountRange]);
  useExposeNodeStyleResolver(onNodeStyleResolverChange, () => ({
    fill: hideRoot ? resolvedRootColor : tintSurface(resolvedRootColor),
    textColor: hideRoot ? getTextColorOnFill(resolvedRootColor) : TEXT_COLOR,
  }));

  // A reparent-in-progress node can belong to a *different* GenreTree instance (a different
  // root). Only the tree that actually contains it needs to block self/descendants as targets.
  const reparentForbiddenIds = useMemo(() => {
    if (!reparentingNodeId) return [];
    const reparentingHierarchyNode = treeData
      .descendants()
      .find((d) => d.data.id === reparentingNodeId);
    if (!reparentingHierarchyNode) return [];
    return reparentingHierarchyNode.descendants().map((d) => d.data.id);
  }, [treeData, reparentingNodeId]);

  const effectiveSelectedNodeId =
    selectedNodeIdProp !== undefined ? selectedNodeIdProp : (panel?.node.id ?? null);

  useEffect(() => {
    if (!svgRef.current) return;

    d3.select(svgRef.current).selectAll("*").remove();

    renderTree(
      d3,
      svgRef,
      treeData,
      svgWidth,
      svgHeight,
      reparentingNodeId,
      reparentForbiddenIds,
      resolvedRootColor,
      {
        onPlayPause,
        onAddChild,
        onRenameRequest,
        onDeleteRequest,
        onReparentRequest,
        onReparentTargetSelect: (newParentId) => {
          if (reparentingNodeId) {
            void onReparent?.(reparentingNodeId, newParentId);
          }
        },
        onNodeClick: (data, event) => {
          const clickedElement = event.currentTarget as Element | null;
          centerOnElementRef.current(
            clickedElement,
            ZOOM_FOCUS_SCALE,
          );
          showNodeInfoRef.current(
            data,
            event.currentTarget as Element | null,
            viewportRef.current,
          );
          onNodeClick?.(data, event);
        },
        additionalActions,
        playingNodeId,
        playState,
      },
      orientation,
      hideRoot,
      effectiveSelectedNodeId,
      itemCountRange,
    );
  }, [
    treeData,
    svgWidth,
    svgHeight,
    reparentingNodeId,
    reparentForbiddenIds,
    resolvedRootColor,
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
    orientation,
    hideRoot,
    effectiveSelectedNodeId,
    itemCountRange,
  ]);

  // Mirrors the onNodeClick/onSelectNode handling: an externally-controlled selection (e.g. from a
  // search result) centers the viewport on that node and opens its info panel exactly as a direct
  // click would. Declared after the draw effect above so the node's group element already exists,
  // and skipped when `interactive` is false since the panel then belongs to an ancestor.
  useEffect(() => {
    if (!interactive || !selectedNodeIdProp) return;
    if (panel?.node.id === selectedNodeIdProp) return;
    const targetNode = index.byId.get(selectedNodeIdProp);
    const element = svgRef.current?.querySelector(
      `#group-${CSS.escape(selectedNodeIdProp)}`,
    );
    if (!targetNode || !element) return;
    centerOnElementRef.current(
      element,
      ZOOM_FOCUS_SCALE,
      true,
    );
    showNodeInfoRef.current(targetNode, element, viewportRef.current, { notify: false });
  }, [interactive, selectedNodeIdProp, index, panel]);

  useEffect(() => {
    const svgElement = svgRef.current;
    return () => {
      if (svgElement) {
        d3.select(svgElement).selectAll("*").remove();
      }
    };
  }, []);

  // Starts the view fit to the whole tree instead of at scale 1 / pan (0, 0) — runs once the
  // tree's own draw effect above has populated svgRef, guarded so it never re-fires afterward
  // (e.g. on a subsequent nodes/layout change) and fights the user's own pan/zoom.
  useEffect(() => {
    if (!interactive) return;
    const elements = queryTreeContentElements(svgRef.current);
    if (elements.length === 0) return;
    panZoom.fitToFrame(elements, { silent: true });
  });

  const svg = (
    <svg
      ref={svgRef}
      width={svgWidth}
      height={svgHeight}
      style={{ overflow: "visible", display: "block" }}
    />
  );

  if (!interactive) {
    // No own viewport, transform, or controls — an ancestor (e.g. GenreTreeWheel's shared stage)
    // supplies the entire pan/zoom transform for this tree and whatever else it's paired with.
    return <div className={className}>{svg}</div>;
  }

  return (
    <div
      ref={viewportRef}
      className={className}
      aria-busy={busy}
      style={
        {
          position: "relative",
          overflow: "hidden",
          containerType: "inline-size",
          width: "100%",
          height: "100%",
          // Everything inside this div (the tree stage, the info panel, the floating zoom controls)
          // is absolutely positioned, so nothing in-flow gives it a size of its own — it requires an
          // explicit-sized ancestor for width/height: 100% to resolve, and without one collapses to
          // 0 height, below ZOOM_FIT_PADDING. usePanZoom's fitToFrame already no-ops
          // rather than fit into a viewport that small (see ZOOM_FIT_PADDING guard in use-pan-zoom.ts),
          // so no minWidth/minHeight floor is applied here — flooring at the tree's own size used to
          // force this div larger than a smaller explicit-sized ancestor for any tree bigger than it,
          // which broke fitToFrame's viewport measurement and left content clipped against that
          // ancestor's actual (smaller) visible bounds.
          // Never "auto": a touchscreen two-finger pinch would otherwise never reach JS at all — the
          // browser consumes it as native page zoom before usePanZoom's pointer handlers see it.
          touchAction: panZoom.touchAction,
        } as React.CSSProperties
      }
      onPointerDown={panZoom.handlePointerDown}
    >
      {/* transform-origin: 0 0 so panX/panY/zoomScale compose in one consistent coordinate
          system — see use-pan-zoom.ts. */}
      <div
        ref={stageRef}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          transform: panZoom.transform,
          transformOrigin: "0 0",
        }}
      >
        {svg}
      </div>
      <FloatingControls
        panZoom={panZoom}
        zoomControls={showZoomControls}
        leading={floatingControlsLeading}
        busy={busy}
        onFit={() => panZoom.fitToFrame(queryTreeContentElements(svgRef.current))}
      />
    </div>
  );
}
