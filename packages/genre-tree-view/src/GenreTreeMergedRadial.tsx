"use client";

import { useCallback, useEffect, useMemo, useRef, type ReactElement, type ReactNode } from "react";
import { Breadcrumb } from "@behindthemusictree/ui";
import * as d3 from "d3";

import {
  ACCENT_COLOR,
  ACCENT_TEXT_COLOR,
  calculateLinkWidth,
  calculateNodeBorderWidth,
  calculateNodeDotRadius,
  calculateSelectedNodeBorderWidth,
  CENTER_NODE_NAME,
  FALLBACK_ROOT_COLOR,
  getGenreTreeColorByTmtId,
  getItemCountRange,
  grayscaleHex,
  linkStrokeOpacity,
  NODE_LAYOUT_SLOT_RADIUS,
  POP_SECTOR_TINT_RATIO,
  POP_TREE_DEPTH_RADIAL_SPACING,
  RADIAL_CORE_LINK_TINT_RATIO,
  shadeSurface,
  SURFACE_BORDER_COLOR,
  TEXT_COLOR,
  TEXT_MUTED_COLOR,
  tintSurface,
  UNDERGROUND_DARKEN_RATIO,
  ZOOM_FOCUS_SCALE,
} from "./constants";
import { createDeferredClick } from "./defer-click";
import { FloatingControls } from "./FloatingControls";
import type { FocusChangeReason, PopCoreFocusProps } from "./GenreTreeWheelRadialPopCoreBase";
import { svgLabelHalo } from "./label-halo-style";
import { computeMergedRadialLayout, type MergedRadialLayoutNode } from "./merged-radial-layout";
import { getDotLabelGeometry, MIN_DOT_GAP } from "./pop-core-radial-layout";
import { recordRadialLabel } from "./radial-label";
import { mountHeldRadialScreenLabels } from "./radial-screen-labels";
import type { GenreGraphLink, GenreGraphNode, GenreTreeProps, SelectedNodeChangeDetails } from "./types";
import { useClearOnFold, useCollapsibleFold } from "./use-collapsible-root";
import { useExposeNodeStyleResolver } from "./use-expose-node-style";
import { useFitLabels } from "./use-fit-labels";
import { useNodeInfoPanel } from "./use-node-info-panel";
import { usePanZoom } from "./use-pan-zoom";

type SharedProps = Pick<
  GenreTreeProps,
  | "className"
  | "busy"
  | "itemCountScaleMax"
  | "selectedNodeId"
  | "wheelZoom"
  | "showZoomControls"
  | "floatingControlsLeading"
  | "defaultViewport"
  | "viewportRestore"
  | "onViewportChange"
  | "obscuredInset"
  | "centeringInset"
  | "centeringRevision"
  | "onNodeStyleResolverChange"
>;

/** The pop/core wheel's props that apply to a graph, with the same names and meaning. */
export type GenreTreeMergedRadialProps = SharedProps & {
  /** Every genre once, however many parents it has. */
  nodes: GenreGraphNode[];
  /** Parent to child, acyclic; all parents of a genre are equal. */
  links: GenreGraphLink[];
  onSelectedNodeChange?: (node: GenreGraphNode | null, details?: SelectedNodeChangeDetails) => void;
  onNodeHover?: (node: GenreGraphNode) => void;
  /** Places the zoom breadcrumb (home and focus only, as a genre may have several parents) inside a
   * host layout; returning null hides it. */
  renderBreadcrumb?: (breadcrumb: ReactElement) => ReactNode;
  breadcrumbHomeIcon?: ReactNode;
  /** A root whose outgoing links fold, hiding what no other root reaches. Ignored unless it has no parent. */
  collapsibleRootId?: string;
  collapsibleRootCollapsed?: boolean;
  defaultCollapsibleRootCollapsed?: boolean;
  onCollapsibleRootCollapsedChange?: (collapsed: boolean) => void;
} & PopCoreFocusProps;

const toPolar = ({ x, y }: { x: number; y: number }) => [Math.atan2(x, -y), Math.hypot(x, y)] as const;

const radialLink = d3.linkRadial<unknown, { source: readonly [number, number]; target: readonly [number, number] }, readonly [number, number]>()
  .source((d) => d.source)
  .target((d) => d.target)
  .angle((d) => d[0])
  .radius((d) => d[1]);

function linkPath(source: MergedRadialLayoutNode, target: MergedRadialLayoutNode): string {
  const end = toPolar(target);
  // The center has no angle of its own: a link from it runs straight to its target.
  const start = source.rank === 0 ? ([end[0], 0] as const) : toPolar(source);
  return radialLink({ source: start, target: end })!;
}

/**
 * A genre graph on concentric rings: every genre once, linked to all its parents, without choosing
 * one. `GenreTreeWheelRadialPopCore` is the tree layout, which repeats such a genre under each parent.
 */
export function GenreTreeMergedRadial({
  nodes,
  links,
  className,
  busy,
  itemCountScaleMax,
  selectedNodeId,
  onSelectedNodeChange,
  onNodeHover,
  wheelZoom,
  showZoomControls = "auto",
  floatingControlsLeading,
  renderBreadcrumb,
  breadcrumbHomeIcon,
  defaultViewport,
  viewportRestore,
  onViewportChange,
  obscuredInset,
  centeringInset,
  centeringRevision,
  onNodeStyleResolverChange,
  collapsibleRootId,
  collapsibleRootCollapsed,
  defaultCollapsibleRootCollapsed = true,
  onCollapsibleRootCollapsedChange,
  focusNodeId: requestedFocusNodeId = null,
  onFocusChange,
}: GenreTreeMergedRadialProps) {
  const graph = useMemo(() => {
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const parentsById = new Map(nodes.map((node) => [node.id, [] as string[]]));
    const childrenById = new Map(nodes.map((node) => [node.id, [] as string[]]));
    // computeMergedRadialLayout rejects a link to an unknown node.
    for (const { parentId, childId } of links) {
      parentsById.get(childId)?.push(parentId);
      childrenById.get(parentId)?.push(childId);
    }
    return { byId, parentsById, childrenById };
  }, [nodes, links]);
  const isZoomable = (id: string) => (graph.childrenById.get(id)?.length ?? 0) > 0;

  const focusNodeId = requestedFocusNodeId !== null && isZoomable(requestedFocusNodeId) ? requestedFocusNodeId : null;
  const isFocusRejected = requestedFocusNodeId !== null && focusNodeId === null;
  useEffect(() => {
    if (isFocusRejected) onFocusChange?.(null, "rejected");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- report each rejected id once, not on every new callback identity
  }, [isFocusRejected, requestedFocusNodeId]);

  const foldRootId =
    collapsibleRootId !== undefined && graph.parentsById.get(collapsibleRootId)?.length === 0 ? collapsibleRootId : undefined;
  // What only the fold root reaches: everything the other roots do not.
  const hiddenByFold = useMemo(() => {
    if (foldRootId === undefined) return new Set<string>();
    const reached = new Set(Array.from(graph.parentsById).flatMap(([id, parents]) => (parents.length === 0 ? [id] : [])));
    // A Set iterates what is added to it during the iteration.
    for (const id of reached) {
      if (id === foldRootId) continue;
      for (const child of graph.childrenById.get(id) ?? []) reached.add(child);
    }
    return new Set(nodes.flatMap(({ id }) => (reached.has(id) ? [] : [id])));
  }, [graph, nodes, foldRootId]);
  const collapsed = useCollapsibleFold({
    foldable: foldRootId !== undefined,
    targetActive:
      foldRootId !== undefined &&
      ((selectedNodeId != null && hiddenByFold.has(selectedNodeId)) ||
        focusNodeId === foldRootId ||
        (focusNodeId !== null && hiddenByFold.has(focusNodeId))),
    collapsed: collapsibleRootCollapsed,
    defaultCollapsed: defaultCollapsibleRootCollapsed,
    onCollapsedChange: onCollapsibleRootCollapsedChange,
  });

  const itemCountRange = useMemo(
    () => getItemCountRange(nodes, { itemCountScaleMax, nodeCountForSizing: nodes.length }),
    [nodes, itemCountScaleMax],
  );
  const minArc = 2 * (itemCountRange.maxDotRadius ?? NODE_LAYOUT_SLOT_RADIUS) + MIN_DOT_GAP;
  const layout = useMemo(
    () =>
      computeMergedRadialLayout(nodes, links, {
        focusNodeId,
        collapsedRootId: collapsed ? foldRootId : undefined,
        minArc,
        ringGap: POP_TREE_DEPTH_RADIAL_SPACING,
      }),
    [nodes, links, focusNodeId, collapsed, foldRootId, minArc],
  );
  const placedById = useMemo(() => new Map(layout.nodes.map((placed) => [placed.node.id, placed])), [layout]);

  // Shading reads the full graph, so a genre looks the same in every zoom; the layout above has
  // already rejected cycles, which ends the recursion.
  const styleById = useMemo(() => {
    const shaded = new Map<string, boolean>();
    const isShaded = (id: string): boolean => {
      let result = shaded.get(id);
      if (result === undefined) {
        const parents = graph.parentsById.get(id)!;
        result = graph.byId.get(id)!.scene === "underground" || (parents.length > 0 && parents.every(isShaded));
        shaded.set(id, result);
      }
      return result;
    };
    return new Map(
      nodes.map(({ id, colorRootId }) => {
        const root = colorRootId === null ? null : graph.byId.get(colorRootId);
        if (root === undefined) throw new Error(`Genre ${id} takes its color from unknown node ${colorRootId}`);
        const mainstream = root?.name === CENTER_NODE_NAME;
        const base = mainstream
          ? tintSurface("#ffffff", POP_SECTOR_TINT_RATIO)
          : root
            ? getGenreTreeColorByTmtId(root.tmtId)
            : FALLBACK_ROOT_COLOR;
        const fill = isShaded(id) ? shadeSurface(base, UNDERGROUND_DARKEN_RATIO) : base;
        // Grey links under the white Mainstream Pop, as in the wheel.
        const link = mainstream ? TEXT_MUTED_COLOR : tintSurface(fill, RADIAL_CORE_LINK_TINT_RATIO);
        return [id, { fill, link, mainstream, textColor: mainstream ? TEXT_COLOR : ACCENT_TEXT_COLOR }];
      }),
    );
  }, [graph, nodes]);
  useExposeNodeStyleResolver(onNodeStyleResolverChange, (node) => {
    const { fill, textColor } = styleById.get(node.id)!;
    return { fill, textColor };
  });

  const viewportRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const screenLabelsRef = useRef<SVGSVGElement>(null);
  const originGroupRef = useRef<SVGGElement | null>(null);
  const elementByIdRef = useRef(new Map<string, SVGGElement>());
  const releaseLabelViewRef = useRef<(() => void) | null>(null);
  const activationClickRef = useRef(createDeferredClick());
  useEffect(() => activationClickRef.current.cancel, []);

  const viewportFrame = useMemo(
    () => JSON.stringify([focusNodeId, collapsed, nodes.map(({ id }) => id), links]),
    [nodes, links, focusNodeId, collapsed],
  );
  const createFitLabels = useFitLabels(svgRef, itemCountRange);
  const panZoom = usePanZoom(viewportRef, wheelZoom, stageRef, {
    defaultViewport,
    viewportRestore,
    selectedNodeId,
    obscuredInset,
    centeringInset,
    centeringRevision,
    onViewportChange,
    createFitLabels,
    frameKey: viewportFrame,
    cancelPendingActivation: () => activationClickRef.current.cancel(),
  });
  const { subscribeView } = panZoom;

  const { panel: openPanel, showNodeInfo, closeNodeInfo } = useNodeInfoPanel<GenreGraphNode>({
    selectedNodeId,
    onSelectedNodeChange,
  });
  useClearOnFold({
    collapsed,
    rootId: foldRootId,
    isHidden: (id) => hiddenByFold.has(id),
    shownNodeId: selectedNodeId !== undefined ? selectedNodeId : (openPanel?.node.id ?? null),
    focusNodeId,
    closeNodeInfo,
    onFocusChange,
  });
  const selectedDrawnId = openPanel && placedById.has(openPanel.node.id) ? openPanel.node.id : null;

  // Centers the viewport on a drawn genre and opens its info panel, as a direct click does.
  const selectNode = (id: string, { automatic = false, notify = true } = {}) => {
    const node = graph.byId.get(id);
    const element = elementByIdRef.current.get(id);
    if (!node || !element) return;
    panZoom.centerOnElement(element, ZOOM_FOCUS_SCALE, automatic);
    showNodeInfo(node, element, viewportRef.current, { notify });
  };
  const focusOnNode = (id: string) => {
    activationClickRef.current.cancel();
    if (!onFocusChange || id === focusNodeId || !isZoomable(id)) return;
    closeNodeInfo();
    onFocusChange(id, "zoom-in");
  };
  // Read through a ref so a consumer's fresh closures do not rebuild the D3 content.
  const handlersRef = useRef({ selectNode, focusOnNode, onNodeHover });
  useEffect(() => {
    handlersRef.current = { selectNode, focusOnNode, onNodeHover };
  });

  const canvasRadius = layout.radius + POP_TREE_DEPTH_RADIAL_SPACING;

  useEffect(() => {
    const svg = svgRef.current!;
    const origin = d3.select(svg).append("g").attr("transform", `translate(${canvasRadius},${canvasRadius})`);

    const ancestorLinks: GenreGraphLink[] = [];
    if (selectedDrawnId !== null) {
      const drawnParents = new Map<string, string[]>();
      for (const { parentId, childId } of layout.links) {
        drawnParents.set(childId, [...(drawnParents.get(childId) ?? []), parentId]);
      }
      const reached = new Set([selectedDrawnId]);
      for (const childId of reached) {
        for (const parentId of drawnParents.get(childId) ?? []) {
          ancestorLinks.push({ parentId, childId });
          reached.add(parentId);
        }
      }
    }
    const pathOf = (drawn: readonly GenreGraphLink[]) =>
      drawn.map(({ parentId, childId }) => linkPath(placedById.get(parentId)!, placedById.get(childId)!)).join("");

    // One path per color and state: thousands of links would otherwise be as many elements.
    const groups = new Map<string, { color: string; muted: boolean; links: GenreGraphLink[] }>();
    for (const drawn of layout.links) {
      const muted = placedById.get(drawn.childId)!.node.muted === true;
      const { link } = styleById.get(drawn.childId)!;
      const color = muted ? grayscaleHex(link) : link;
      const key = `${color} ${muted}`;
      let group = groups.get(key);
      if (!group) groups.set(key, (group = { color, muted, links: [] }));
      group.links.push(drawn);
    }
    const appendPath = (classes: string, d: string, color: string, opacity: number, width: number) =>
      origin
        .append("path")
        .attr("class", classes)
        .attr("d", d)
        .style("fill", "none")
        .style("stroke", color)
        .style("stroke-width", width)
        .style("stroke-opacity", opacity)
        .style("stroke-linecap", "round");
    const linkWidth = calculateLinkWidth(itemCountRange.min, itemCountRange);
    const dimmed = selectedDrawnId !== null;
    for (const group of groups.values()) {
      appendPath(
        "gtv-link" + (group.muted ? " gtv-link--muted" : "") + (dimmed ? " gtv-link--dimmed" : ""),
        pathOf(group.links),
        group.color,
        linkStrokeOpacity(1, group.muted, dimmed),
        linkWidth,
      );
    }
    if (ancestorLinks.length > 0) {
      appendPath("gtv-link gtv-link--ancestor", pathOf(ancestorLinks), styleById.get(selectedDrawnId!)!.link, 1, linkWidth);
    }

    const related = new Set(
      selectedDrawnId === null
        ? []
        : [...graph.parentsById.get(selectedDrawnId)!, ...graph.childrenById.get(selectedDrawnId)!],
    );
    const radiusOf = ({ node }: MergedRadialLayoutNode) => calculateNodeDotRadius(node.itemCount, itemCountRange);
    const data = layout.nodes.map((placed) => ({ ...placed, data: placed.node }));
    const isTarget = (d: (typeof data)[number]) => d.node.id === focusNodeId || graph.parentsById.get(d.node.id)!.length === 0;
    const dots = origin
      .selectAll<SVGGElement, (typeof data)[number]>("g.node")
      .data(data)
      .enter()
      .append("g")
      .attr(
        "class",
        ({ node }) =>
          "node" +
          (node.muted ? " gtv-node--muted" : "") +
          (selectedDrawnId !== null && node.id !== selectedDrawnId
            ? related.has(node.id)
              ? " gtv-node--dimmed-related"
              : " gtv-node--dimmed"
            : ""),
      )
      .attr("id", ({ node }) => "group-" + node.id)
      .attr("data-gtv-depth", ({ rank }) => rank)
      .style("--gtv-node-fill", ({ node }) => styleById.get(node.id)!.fill)
      .style("--gtv-node-hover-halo", ({ node }) => svgLabelHalo(styleById.get(node.id)!.fill).stroke);

    dots
      .append("rect")
      .attr("class", "gtv-hover-hit-area gtv-radial-fit-bounds")
      .each(function ({ x, y, node }) {
        const { hitArea } = getDotLabelGeometry(x, node.name, node.itemCount, itemCountRange);
        d3.select(this)
          .attr("x", x + hitArea.x0)
          .attr("y", y + hitArea.y0)
          .attr("width", hitArea.x1 - hitArea.x0)
          .attr("height", hitArea.y1 - hitArea.y0);
      })
      .attr("fill", "transparent")
      .attr("pointer-events", "all");
    dots
      .append("circle")
      .attr("class", "gtv-node-dot")
      .attr("cx", ({ x }) => x)
      .attr("cy", ({ y }) => y)
      .attr("r", radiusOf)
      .attr("fill", ({ node }) => styleById.get(node.id)!.fill)
      .attr("stroke", ({ node }) =>
        node.id === selectedDrawnId ? ACCENT_COLOR : styleById.get(node.id)!.mainstream ? TEXT_COLOR : SURFACE_BORDER_COLOR,
      )
      .attr("stroke-width", (d) =>
        d.node.id === selectedDrawnId
          ? calculateSelectedNodeBorderWidth(radiusOf(d))
          : calculateNodeBorderWidth(d.node.itemCount, itemCountRange),
      )
      .style("pointer-events", "none");

    dots
      .on("click", (_event, { node }) =>
        activationClickRef.current.schedule(
          () => handlersRef.current.selectNode(node.id),
          () => handlersRef.current.focusOnNode(node.id),
          node.id,
        ),
      )
      .on("dblclick", (_event, { node }) =>
        activationClickRef.current.doubleClick(() => handlersRef.current.focusOnNode(node.id)),
      )
      .on("pointerenter", (_event, { node }) => handlersRef.current.onNodeHover?.(node));
    // Only the roots and the focus are tab stops: thousands of them would trap the keyboard.
    dots
      .filter(isTarget)
      .attr("role", "button")
      .attr("tabindex", 0)
      .attr("aria-label", ({ node }) => node.name)
      .on("keydown", (event: KeyboardEvent, { node }) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        handlersRef.current.selectNode(node.id);
      });

    // Smallest dots painted last so a big dot never hides a small one it overlaps.
    dots.sort((a, b) => radiusOf(b) - radiusOf(a));
    const elements = new Map<string, SVGGElement>();
    dots.each(function ({ node }) {
      elements.set(node.id, this);
      recordRadialLabel(this, { text: node.name, pointerEvents: "all" });
    });
    elementByIdRef.current = elements;
    originGroupRef.current = origin.node();

    const labels = mountHeldRadialScreenLabels(origin, screenLabelsRef.current!, itemCountRange, subscribeView);
    releaseLabelViewRef.current = labels.release;
    return () => {
      releaseLabelViewRef.current = null;
      originGroupRef.current = null;
      labels.unmount();
      origin.remove();
    };
  }, [layout, placedById, graph, styleById, itemCountRange, canvasRadius, selectedDrawnId, focusNodeId, subscribeView]);

  const fitGroupRef = useRef<SVGGElement | null>(null);
  useEffect(() => {
    const group = originGroupRef.current;
    if (!group || fitGroupRef.current === group) return;
    fitGroupRef.current = group;
    panZoom.fitToFrame([group], { silent: true });
  });
  // Declared after the fit effect, so it runs once the commit's fit has been applied.
  useEffect(() => {
    const release = releaseLabelViewRef.current;
    releaseLabelViewRef.current = null;
    release?.();
  });

  // Once the selected genre is drawn, center on it and open its panel.
  useEffect(() => {
    if (!selectedNodeId || openPanel?.node.id === selectedNodeId || !graph.byId.has(selectedNodeId)) return;
    if (!placedById.has(selectedNodeId)) {
      // Outside the zoom (e.g. a search result): no parent can be preferred, so show the whole graph.
      // A folded selection stays hidden; the fold's own effect clears it.
      if (focusNodeId !== null) onFocusChange?.(null, "search");
      return;
    }
    selectNode(selectedNodeId, { automatic: true, notify: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- panZoom re-created on pan/zoom; guarded by the openPanel?.node.id check above
  }, [selectedNodeId, graph, placedById, openPanel, showNodeInfo, focusNodeId]);

  const leaveFocus = useCallback(
    (id: string | null, reason: FocusChangeReason) => {
      closeNodeInfo();
      onFocusChange?.(id, reason);
    },
    [closeNodeInfo, onFocusChange],
  );
  const zoomBreadcrumb =
    onFocusChange && focusNodeId !== null
      ? (breadcrumbClassName?: string) => (
          <Breadcrumb
            className={breadcrumbClassName}
            home={{ label: "All genres", icon: breadcrumbHomeIcon, onSelect: () => leaveFocus(null, "root") }}
            items={[{ id: focusNodeId, label: graph.byId.get(focusNodeId)!.name }]}
            onSelect={(id) => leaveFocus(id, "back")}
            onSelectCurrent={() => selectNode(focusNodeId)}
          />
        )
      : undefined;

  return (
    <div
      ref={viewportRef}
      aria-busy={busy}
      className={["gtv-wheel-container", "gtv-wheel-container--radial", className].filter(Boolean).join(" ")}
      style={{ "--gtv-wheel-svg-radius": `${canvasRadius}px`, touchAction: panZoom.touchAction } as React.CSSProperties}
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
          <svg ref={svgRef} className="gtv-wheel-pop-layer" width={canvasRadius * 2} height={canvasRadius * 2} />
        </div>
      </div>
      <svg ref={screenLabelsRef} className="gtv-wheel-screen-labels" />

      {zoomBreadcrumb && (renderBreadcrumb ? renderBreadcrumb(zoomBreadcrumb()) : zoomBreadcrumb("gtv-wheel-breadcrumb"))}

      <FloatingControls
        panZoom={panZoom}
        zoomControls={showZoomControls}
        leading={floatingControlsLeading}
        busy={busy}
        onFit={() => panZoom.fitToFrame([originGroupRef.current])}
      />
    </div>
  );
}
