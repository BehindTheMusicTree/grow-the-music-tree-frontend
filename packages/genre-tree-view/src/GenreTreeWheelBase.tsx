"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as d3 from "d3";

import { GenreTree } from "./GenreTree";
import { calculateRootAnchorClearance } from "./NodeHelper";
import { findRootId, groupNodesByRoot } from "./root-grouping";
import {
  calculateWheelRadius,
  computeRotationForSelection,
  getChipAngle,
  getWheelDividerAngle,
} from "./wheel-geometry";
import { FloatingControls } from "./FloatingControls";
import { useExposeNodeStyleResolver } from "./use-expose-node-style";
import { usePanZoom } from "./use-pan-zoom";
import { WheelBackdrop } from "./WheelBackdrop";
import { queryTreeContentElements } from "./zoom-pan";
import { useNodeInfoPanel } from "./use-node-info-panel";
import { GenreTreeNode, GenreTreeProps, TreeOrientation } from "./types";
import {
  calculateNodeDimensions,
  calculateNodeFontSize,
  getGenreTreeColor,
  getItemCountRange,
  getTextColorOnFill,
  getWheelChipVars,
  getSectorWashFill,
  MAX_NODE_HEIGHT,
  MAX_NODE_WIDTH,
  PER_TREE_ACCENT_DOT,
  WHEEL_RADIUS,
  WHEEL_ROTATION_EASING,
  WHEEL_ROTATION_TRANSITION_MS,
  ZOOM_FOCUS_SCALE,
} from "./constants";

export interface WheelCoreProps
  extends Omit<GenreTreeProps, "nodes" | "rootColor" | "orientation"> {
  nodes: GenreTreeNode[];
  /** Fired whenever the selected root changes — on mount with the default selection, and on every chip click. */
  onRootSelect?: (rootId: string) => void;
  /** Optional label centered on the wheel's pivot point, e.g. a brand name. Stays upright and
   * fixed regardless of the wheel's rotation. */
  centerLabel?: string;
  /** Which edge of the container the wheel hugs. "bottom" (GenreTreeWheel) lands the selected
   * chip top-center and grows the subtree upward; "left" (GenreTreeWheelRight) lands it
   * right-center and grows the subtree rightward. */
  direction: "bottom" | "left";
  /** When false, clicking a chip still selects its root and swaps in its subtree, but the wheel
   * itself stays at its current rotation instead of spinning the selected chip to the anchor.
   * Defaults to true. */
  allowWheelRotation?: boolean;
}

/**
 * Shared implementation behind both `GenreTreeWheel` (`direction="bottom"`) and
 * `GenreTreeWheelRight` (`direction="left"`): all root genres distributed evenly around a wheel
 * hugging one edge of its container. Clicking a chip rotates the wheel so that root lands at the
 * anchor for that edge, and swaps in its subtree — rendered as a single non-interactive
 * `<GenreTree>` growing away from that anchor. Only the selected root's subtree is ever mounted.
 */
export function WheelCore({
  nodes,
  className,
  onRootSelect,
  centerLabel,
  direction,
  allowWheelRotation = true,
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
}: WheelCoreProps) {
  const fullNodeCountForSizing = nodeCountForSizing ?? nodes.length;
  const wheelSizeRange = useMemo(
    () => getItemCountRange(nodes, { itemCountScaleMax, nodeCountForSizing: fullNodeCountForSizing }),
    [nodes, itemCountScaleMax, fullNodeCountForSizing],
  );
  const treeOrientation: TreeOrientation =
    direction === "left" ? "horizontal-anchored" : "vertical";
  // CSS `rotate()` + `translateY(-radius)` convention: local angle 0°=top, 90°=right, 180°=bottom,
  // 270°=left — measured against the disc's own unrotated box, since its CSS `top`/`left`/`right`
  // position (not its `rotate()` transform, which only spins rendered content around the box's
  // center) is what's pinned to the container's anchor point. The bottom-hugging wheel's box has
  // its top-center pinned there (local angle 0). The left-hugging wheel's box is pinned by its
  // *right* edge (`right: 0` in the `--left` CSS below), i.e. its right-center point — local
  // angle 90 — so the selection has to land at 90, not at the "left" angle (270) the disc bulges
  // toward.
  const landingAngle = direction === "left" ? 90 : 0;
  const chipHalfExtentVar =
    direction === "left"
      ? "--gtv-wheel-chip-half-width"
      : "--gtv-wheel-chip-half-height";

  const groups = useMemo(() => groupNodesByRoot(nodes), [nodes]);
  const rootColorOf = (nodeId: string) => {
    const rootId = findRootId(nodeId, nodes) ?? nodeId;
    return getGenreTreeColor(nodes.find((n) => n.id === rootId)?.wikidataId, nodes.find((n) => n.id === rootId)?.tmtId);
  };
  useExposeNodeStyleResolver(onNodeStyleResolverChange, (node) => ({
    fill: rootColorOf(node.id),
    textColor: getTextColorOnFill(rootColorOf(node.id)),
  }));

  // Reserve the current density-adjusted chip maximum for every neighboring pair. WHEEL_RADIUS is
  // a floor: the wheel never shrinks below its default, only grows to fit more/larger chips.
  const wheelRadius = useMemo(
    () => calculateWheelRadius(groups.length, wheelSizeRange.maxNodeWidth ?? MAX_NODE_WIDTH, WHEEL_RADIUS),
    [groups.length, wheelSizeRange.maxNodeWidth],
  );
  const wheelViewportHeight = wheelRadius * 2 + (wheelSizeRange.maxNodeHeight ?? MAX_NODE_HEIGHT) / 2;

  const rootItemCountById = useMemo(
    () => new Map(groups.map((group) => [group.root.id, group.root.itemCount])),
    [groups],
  );
  const [selectedRootId, setSelectedRootId] = useState<string | null>(
    groups[0]?.root.id ?? null,
  );
  // The default selection (chip index 0) must start already rotated to the anchor, not just at
  // 0deg — 0 only happens to be correct for direction="bottom", where landingAngle (0) coincides
  // with chip 0's own raw angle (getChipAngle(0, n) is always 0). For direction="left"
  // (landingAngle 270) those differ, so the initial rotation has to be computed the same way a
  // click's rotation is.
  const [rotationDeg, setRotationDeg] = useState(() =>
    groups.length > 0
      ? computeRotationForSelection(
          0,
          getChipAngle(0, groups.length),
          landingAngle,
        )
      : 0,
  );
  const viewportRef = useRef<HTMLDivElement>(null);
  // One shared pan/zoom transform, applied to the stage below that anchors both the tree and the
  // wheel to the same point — so panning/zooming moves them together with no JS sync required.
  const stageRef = useRef<HTMLDivElement>(null);
  const viewportFrame = useMemo(() => JSON.stringify(nodes.map(({ id, parentId, side }) => [id, parentId, side])), [nodes]);
  const panZoom = usePanZoom(viewportRef, wheelZoom, stageRef, { defaultViewport, viewportRestore, selectedNodeId: selectedNodeId, obscuredInset, onViewportChange, frameKey: viewportFrame });

  const { panel, showNodeInfo } = useNodeInfoPanel({ selectedNodeId, onSelectedNodeChange });
  // Fit-to-frame targets: the circle (not .gtv-wheel, which rotates and would inflate its own
  // axis-aligned bounding box) and the tree anchor (only mounted once a root is selected).
  const wheelCircleRef = useRef<HTMLDivElement>(null);
  const treeAnchorRef = useRef<HTMLDivElement>(null);

  // Falls back to the first root without writing state back when the explicitly selected root
  // disappears from `nodes` — avoids a setState-in-effect cascading render for derived state.
  const effectiveRootId = groups.some(
    (group) => group.root.id === selectedRootId,
  )
    ? selectedRootId
    : (groups[0]?.root.id ?? null);

  // Read via a ref rather than depending on `onRootSelect` directly — consumers commonly pass an
  // inline callback, which would otherwise re-fire this effect (and any state it sets) every render.
  const onRootSelectRef = useRef(onRootSelect);
  useEffect(() => {
    onRootSelectRef.current = onRootSelect;
  });

  useEffect(() => {
    if (effectiveRootId) onRootSelectRef.current?.(effectiveRootId);
  }, [effectiveRootId]);

  // Starts the view fit to the wheel + selected subtree instead of at scale 1 / pan (0, 0) —
  // guarded so it only fires once the tree anchor has actually rendered content, and never again
  // afterward so it doesn't fight the user's own pan/zoom on later selections.
  useEffect(() => {
    const elements = [
      wheelCircleRef.current,
      ...queryTreeContentElements(treeAnchorRef.current),
    ];
    if (!elements.some(Boolean)) return;
    panZoom.fitToFrame(elements, { silent: true });
  });

  const selectedGroup =
    groups.find((group) => group.root.id === effectiveRootId) ?? null;

  // Root chip size is proportional to itemCount relative to the other roots on the wheel, not
  // an absolute scale — the root with the fewest items always renders at MIN size and the one
  // with the most always at MAX, regardless of the actual counts involved.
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

  // The selected chip is centered on its wheel anchor point (translate(-50%, -50%)) so it stays
  // centered on the circle like every other chip, but the tree's root lands with its near edge
  // exactly at that same anchor point (see .gtv-wheel-tree-anchor). Left alone, that mismatch makes
  // the chip overlap the tree's near edge — offsetting the anchor by the chip's own half-extent
  // along the growth axis clears it, so the root->depth1 gap reads the same as any other
  // consecutive-depth gap. See calculateRootAnchorClearance's doc comment (and
  // GenreTreeWheelRadialBase for the equivalent radial-wheel computation) for why that offset needs
  // both the hidden root's own local half-extent and the visible chip's cross-root display
  // half-extent, not just one or the other.
  const rootChipHalfExtent = selectedGroup
    ? calculateRootAnchorClearance(
        d3,
        selectedGroup.nodes,
        rootItemCountById.get(selectedGroup.root.id)!,
        rootItemCountRange,
        direction === "left" ? "WIDTH" : "HEIGHT",
        { itemCountScaleMax, nodeCountForSizing: fullNodeCountForSizing },
      )
    : 0;

  // Chip i owns the sector between the dividers on either side of it (getWheelDividerAngle(i - 1)
  // to getWheelDividerAngle(i)); no sectors or dividers below 2 roots.
  const { backdropSectors, dividers } = useMemo(() => {
    const n = groups.length;
    if (n < 2) return { backdropSectors: [], dividers: [] };
    return {
      backdropSectors: groups.map((group, i) => ({
        key: group.root.id,
        startDeg: getWheelDividerAngle(i - 1, n),
        endDeg: getWheelDividerAngle(i, n),
        fill: getSectorWashFill(getGenreTreeColor(group.root.wikidataId, group.root.tmtId), group.root.muted),
      })),
      dividers: groups.map((group, i) => ({
        key: group.root.id,
        angleDeg: getWheelDividerAngle(i, n),
      })),
    };
  }, [groups]);

  const handleChipClick = (rootId: string, angle: number) => {
    setSelectedRootId(rootId);
    if (allowWheelRotation) {
      setRotationDeg((current) =>
        computeRotationForSelection(current, angle, landingAngle),
      );
    }
  };

  // An externally-controlled selection (e.g. from a search result) may belong to a root other than
  // the one currently mounted — swap it in the same way a chip click would before trying to locate
  // the node's DOM element below. Adjusted during render rather than in an effect so the swap is
  // part of the same commit (see React's "adjusting state when a prop changes"), and only on an
  // actual change of the prop so a later chip click isn't undone.
  const [appliedSelectedNodeId, setAppliedSelectedNodeId] =
    useState(selectedNodeId);
  if (selectedNodeId !== appliedSelectedNodeId) {
    setAppliedSelectedNodeId(selectedNodeId);
    const owningGroupIndex = selectedNodeId
      ? groups.findIndex((group) =>
          group.nodes.some((node) => node.id === selectedNodeId),
        )
      : -1;
    if (
      owningGroupIndex !== -1 &&
      groups[owningGroupIndex].root.id !== effectiveRootId
    ) {
      handleChipClick(
        groups[owningGroupIndex].root.id,
        getChipAngle(owningGroupIndex, groups.length),
      );
    }
  }

  // Mirrors the onNodeClick/onSelectNode handling below: once the owning root's subtree is
  // mounted, center the viewport on the externally-selected node and open its info panel exactly
  // as a direct click would.
  useEffect(() => {
    if (!selectedNodeId || panel?.node.id === selectedNodeId) return;
    const targetNode = nodes.find((node) => node.id === selectedNodeId);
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
  }, [selectedNodeId, effectiveRootId, nodes, panel, showNodeInfo]);

  return (
    <div
      ref={viewportRef}
      aria-busy={busy}
      className={[
        "gtv-wheel-container",
        direction === "left" && "gtv-wheel-container--left",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      style={
        {
          "--gtv-wheel-radius": `${wheelRadius}px`,
          "--gtv-wheel-viewport-height": `${wheelViewportHeight}px`,
          "--gtv-wheel-rotation-transition-ms": `${WHEEL_ROTATION_TRANSITION_MS}ms`,
          "--gtv-wheel-rotation-easing": WHEEL_ROTATION_EASING,
          touchAction: panZoom.touchAction,
        } as React.CSSProperties
      }
      onPointerDown={panZoom.handlePointerDown}
    >
      {/* height: 100% (not just width) so this is the containing block .gtv-wheel-stage's own
          `bottom: var(--gtv-wheel-viewport-height)` measures against — otherwise, with only an
          absolutely-positioned child, this wrapper's height collapses to 0 and the stage's anchor
          point would land at the container's top instead of its bottom. The transform is purely
          visual and doesn't affect this box-model sizing. */}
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
        <div
          className="gtv-wheel-stage"
          style={
            {
              [chipHalfExtentVar]: `${rootChipHalfExtent}px`,
            } as React.CSSProperties
          }
        >
          <WheelBackdrop
            subscribeView={panZoom.subscribeView}
            viewportSize={panZoom.viewportSize}
            sectors={backdropSectors}
            dividers={dividers}
            rotationDeg={rotationDeg}
            layoutKey={`${wheelViewportHeight}:${wheelRadius}`}
          />
          {selectedGroup && (
            <div className="gtv-wheel-tree-anchor" ref={treeAnchorRef}>
              <GenreTree
                key={selectedGroup.root.id}
                nodes={selectedGroup.nodes}
                itemCountScaleMax={itemCountScaleMax}
                nodeCountForSizing={fullNodeCountForSizing}
                orientation={treeOrientation}
                hideRoot
                interactive={false}
                rootColor={getGenreTreeColor(selectedGroup.root.wikidataId, selectedGroup.root.tmtId)}
                playingNodeId={playingNodeId}
                playState={playState}
                reparentingNodeId={reparentingNodeId}
                onPlayPause={onPlayPause}
                onAddChild={onAddChild}
                onRenameRequest={onRenameRequest}
                onDeleteRequest={onDeleteRequest}
                onReparentRequest={onReparentRequest}
                onReparent={onReparent}
                onNodeClick={(data, event) => {
                  const clickedElement = event.currentTarget as Element | null;
                  panZoom.centerOnElement(
                    clickedElement,
                    ZOOM_FOCUS_SCALE,
                  );
                  showNodeInfo(
                    data,
                    clickedElement,
                    viewportRef.current,
                  );
                  onNodeClick?.(data, event);
                }}
                additionalActions={additionalActions}
                selectedNodeId={panel?.node.id ?? null}
              />
            </div>
          )}

          <div className="gtv-wheel-circle" ref={wheelCircleRef} />

          {centerLabel && (
            <div className="gtv-wheel-center-label">{centerLabel}</div>
          )}

          <div
            className="gtv-wheel"
            style={
              {
                "--gtv-wheel-rotation": `${rotationDeg}deg`,
              } as React.CSSProperties
            }
          >
            {groups.map((group, index) => {
              const angle = getChipAngle(index, groups.length);
              const selected = group.root.id === effectiveRootId;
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
                        "gtv-wheel-chip",
                        selected && "gtv-wheel-chip--selected",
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
                        handleChipClick(group.root.id, angle);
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
        onFit={() => panZoom.fitToFrame([
                wheelCircleRef.current,
                ...queryTreeContentElements(treeAnchorRef.current),
              ])}
      />
    </div>
  );
}
