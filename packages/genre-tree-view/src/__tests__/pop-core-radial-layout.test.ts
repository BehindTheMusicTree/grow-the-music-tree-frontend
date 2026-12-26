import { createDeferredClick } from "../defer-click";
import { mountRadialScreenLabels } from "../radial-screen-labels";
import type { PanZoomView, PanZoomViewListener } from "../use-pan-zoom";
import { placeLabels } from "@behindthemusictree/ui";
import * as d3 from "d3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildPopHierarchy,
  calculateMainstreamPopOuterCircleRadius,
  centeredRootLabelCandidate,
  collapsedRootLabelRadius,
  calculatePopSubtreeRadialExtent,
  computeCenterRadialLayout,
  computePopRadialLayout,
  getRadialDepthRadius,
  getRadialPointOnCircle,
  hasSceneBoundary,
  hideCollidingLabels,
  createRadialLabelBoundsMeasurer,
  locallyRankedIds,
  nodeLabelPlacementItem,
  measureWedge,
  MIN_DOT_GAP,
  POP_CORE_NODE_CLEARANCE,
  POP_WEDGE_SPAN_DEGREES,
  popRadiusOfDepth,
  renderPopSubtree,
  renderRootLabels,
  sceneBoundaryAnchor,
  type RenderPopSubtreeCallbacks,
} from "../pop-core-radial-layout";
import { buildTreeHierarchyStructure } from "../NodeHelper";
import {
  POP_TREE_DEPTH_RADIAL_SPACING,
  LINK_TO_NODE_HEIGHT_RATIO,
  MAX_NODE_HEIGHT,
  calculateLabelRank,
  getItemCountRange,
  MUTED_LABEL_TIER,
  NODE_LAYOUT_SLOT_RADIUS,
  RADIAL_CORE_LINK_TINT_RATIO,
  RADIAL_POP_LINK_TINT_RATIO,
  TEXT_COLOR,
  TEXT_MUTED_COLOR,
  tintSurface,
  SELECTED_BORDER_TO_RADIUS_RATIO,
  DOUBLE_CLICK_DELAY_MS,
} from "../constants";
import type { GenreTreeNode } from "../types";
import { linkPathEndpoints } from "./link-path-test-utils";

afterEach(() => {
  document.body.innerHTML = "";
});

function createSvg() {
  const svgEl = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  document.body.appendChild(svgEl);
  return d3.select(svgEl).append("g") as unknown as d3.Selection<
    SVGGElement,
    unknown,
    null,
    undefined
  >;
}

const noopCallbacks: RenderPopSubtreeCallbacks = {
  onReparentTargetSelect: () => {},
};

/** The collision pass's placement of every label, keyed by its owner's id. The paint runs for hidden
 * labels too, so this reads what the overlay would mount without any label text in the DOM. */
function labelPlacements(origin: d3.Selection<SVGGElement, unknown, null, undefined>, range: ReturnType<typeof getItemCountRange>, zoom: number) {
  const placed = new Map<string, { hidden: boolean; anchor: string; fontSize: number; x: number; y: number; box: { x0: number; x1: number; y0: number; y1: number } }>();
  hideCollidingLabels(d3, origin, range, zoom, (owner, dx, dy, anchor, fontSize, hidden, box) => {
    const datum = d3.select(owner).datum() as { id?: string; data?: { id: string }; x: number; y: number };
    placed.set(datum.id ?? datum.data!.id, { hidden, anchor, fontSize, x: datum.x + dx, y: datum.y + dy, box });
  });
  return placed;
}

const popRock: GenreTreeNode[] = [
  { id: "rock-pop", parentId: null, name: "Pop Rock", itemCount: 0 },
  { id: "arena-rock", parentId: "rock-pop", name: "Arena Rock", itemCount: 0 },
  { id: "soft-rock", parentId: "rock-pop", name: "Soft Rock", itemCount: 0 },
  {
    id: "yacht-rock",
    parentId: "arena-rock",
    name: "Yacht Rock",
    itemCount: 0,
  },
];

describe("buildPopHierarchy", () => {
  const popWithExcludedRootParent: GenreTreeNode[] = [
    { id: "rock-pop", parentId: "root-a", name: "Pop Rock", itemCount: 0 },
    {
      id: "arena-rock",
      parentId: "rock-pop",
      name: "Arena Rock",
      itemCount: 0,
    },
  ];

  it("roots the d3 hierarchy at the pop child, despite its parentId pointing at the excluded ring root", () => {
    const hierarchy = buildPopHierarchy(d3, popWithExcludedRootParent);
    expect(hierarchy.data.id).toBe("rock-pop");
    expect(hierarchy.parent).toBeNull();
  });

  it("keeps the root pop child's own parentId pointing at the real (excluded) ring root, not normalized to null", () => {
    const hierarchy = buildPopHierarchy(d3, popWithExcludedRootParent);
    expect(hierarchy.data.id).toBe("rock-pop");
    expect(hierarchy.data.parentId).toBe("root-a");
  });

  it("leaves non-root descendants' data untouched, still pointing at their real in-subtree parent", () => {
    const hierarchy = buildPopHierarchy(d3, popWithExcludedRootParent);
    const arenaRock = hierarchy
      .descendants()
      .find((d) => d.data.id === "arena-rock")!;
    expect(arenaRock.data.parentId).toBe("rock-pop");
  });
});

describe("computePopRadialLayout", () => {
  it("places the pop child (depth 0) one depthSpacing inside coreRootCircleRadius, inside its wedge", () => {
    const hierarchy = buildPopHierarchy(d3, popRock);
    const coreRootCircleRadius = 5000;
    const laidOut = computePopRadialLayout(
      d3,
      hierarchy,
      0,
      coreRootCircleRadius,
    );
    const popChild = laidOut
      .descendants()
      .find((d) => d.data.id === "rock-pop")!;
    const expectedRadius = coreRootCircleRadius - POP_TREE_DEPTH_RADIAL_SPACING;

    expect(Math.hypot(popChild.x!, popChild.y!)).toBeCloseTo(expectedRadius, 5);
    const angle = (Math.atan2(popChild.x!, -popChild.y!) * 180) / Math.PI;
    expect(Math.abs(angle)).toBeLessThan(POP_WEDGE_SPAN_DEGREES / 2);
  });

  it("places every node at coreRootCircleRadius - (depth + 1) * depthSpacing, shallowest nodes fixed just inside coreRootCircleRadius regardless of subtree height", () => {
    const hierarchy = buildPopHierarchy(d3, popRock);
    const coreRootCircleRadius = 5000;
    const laidOut = computePopRadialLayout(
      d3,
      hierarchy,
      90,
      coreRootCircleRadius,
    );

    laidOut.each((d) => {
      const radius = Math.hypot(d.x!, d.y!);
      expect(radius).toBeCloseTo(
        coreRootCircleRadius - (d.depth + 1) * POP_TREE_DEPTH_RADIAL_SPACING,
        5,
      );
    });
  });

  it("keeps every node's angle within the wedge centered on wedgeCenterAngleDegrees", () => {
    const hierarchy = buildPopHierarchy(d3, popRock);
    const wedgeCenterDeg = 90;
    const laidOut = computePopRadialLayout(d3, hierarchy, wedgeCenterDeg, 5000);

    laidOut.each((d) => {
      const angleDeg = (Math.atan2(d.x!, -d.y!) * 180) / Math.PI;
      const delta = Math.abs(((angleDeg - wedgeCenterDeg + 540) % 360) - 180);
      expect(delta).toBeLessThanOrEqual(40 + 1e-6);
    });
  });

  it("confines every node's angle to a narrower wedgeSpanDegrees when the root's real ring sector is narrower than the default 80deg wedge", () => {
    const hierarchy = buildPopHierarchy(d3, popRock);
    const wedgeCenterDeg = 90;
    const wedgeSpanDegrees = 30;
    const laidOut = computePopRadialLayout(
      d3,
      hierarchy,
      wedgeCenterDeg,
      5000,
      wedgeSpanDegrees,
    );

    laidOut.each((d) => {
      const angleDeg = (Math.atan2(d.x!, -d.y!) * 180) / Math.PI;
      const delta = Math.abs(((angleDeg - wedgeCenterDeg + 540) % 360) - 180);
      expect(delta).toBeLessThanOrEqual(wedgeSpanDegrees / 2 + 1e-6);
    });
  });

  it("keeps a single-node subtree (no children) at the wedge center, one depthSpacing inside coreRootCircleRadius", () => {
    const solo: GenreTreeNode[] = [
      { id: "solo-pop", parentId: null, name: "Solo Pop", itemCount: 0 },
    ];
    const hierarchy = buildPopHierarchy(d3, solo);
    const coreRootCircleRadius = 1000;
    const laidOut = computePopRadialLayout(
      d3,
      hierarchy,
      180,
      coreRootCircleRadius,
    );
    const node = laidOut.descendants()[0];

    expect(node.x!).toBeCloseTo(0, 5);
    expect(node.y!).toBeCloseTo(
      coreRootCircleRadius - POP_TREE_DEPTH_RADIAL_SPACING,
      5,
    );
  });

  it("places the shallowest node (the branch's own root) the same fixed distance inside coreRootCircleRadius, regardless of subtree height", () => {
    const shallow = buildPopHierarchy(d3, [
      { id: "shallow-pop", parentId: null, name: "Shallow Pop", itemCount: 0 },
    ]);
    const deep = buildPopHierarchy(d3, popRock);
    const coreRootCircleRadius = 5000;

    const laidOutShallow = computePopRadialLayout(
      d3,
      shallow,
      0,
      coreRootCircleRadius,
    );
    const laidOutDeep = computePopRadialLayout(
      d3,
      deep,
      180,
      coreRootCircleRadius,
    );

    const shallowRoot = laidOutShallow
      .descendants()
      .find((d) => d.data.id === "shallow-pop")!;
    const deepRoot = laidOutDeep
      .descendants()
      .find((d) => d.data.id === "rock-pop")!;

    // Every branch's own root lands the same fixed distance inside coreRootCircleRadius,
    // regardless of how tall the subtree beneath its ring root grows — only the deepest node's
    // distance from the mainstream circle should vary with height, not this.
    const expectedRadius = coreRootCircleRadius - POP_TREE_DEPTH_RADIAL_SPACING;
    expect(Math.hypot(shallowRoot.x!, shallowRoot.y!)).toBeCloseTo(
      expectedRadius,
      5,
    );
    expect(Math.hypot(deepRoot.x!, deepRoot.y!)).toBeCloseTo(expectedRadius, 5);
  });
});

describe("calculatePopSubtreeRadialExtent", () => {
  it("grows with the subtree's depth", () => {
    const shallow = buildPopHierarchy(d3, [
      { id: "a", parentId: null, name: "A", itemCount: 0 },
    ]);
    const deep = buildPopHierarchy(d3, popRock);

    const shallowExtent = calculatePopSubtreeRadialExtent(shallow);
    const deepExtent = calculatePopSubtreeRadialExtent(deep);

    expect(deepExtent).toBeGreaterThan(shallowExtent);
  });

  it("matches the (height + 1) * spacing + node clearance + margin formula", () => {
    const hierarchy = buildPopHierarchy(d3, popRock);
    const extent = calculatePopSubtreeRadialExtent(hierarchy);
    const maxDepth = hierarchy.height;

    expect(extent).toBeCloseTo(
      (maxDepth + 1) * POP_TREE_DEPTH_RADIAL_SPACING + POP_CORE_NODE_CLEARANCE + 24,
      5,
    );
  });
});

const centerWithSubtree: GenreTreeNode[] = [
  { id: "pop", parentId: null, name: "Pop", itemCount: 0 },
  { id: "pop-a", parentId: "pop", name: "Pop A", itemCount: 0 },
  { id: "pop-b", parentId: "pop", name: "Pop B", itemCount: 0 },
  { id: "pop-a-1", parentId: "pop-a", name: "Pop A 1", itemCount: 0 },
];

describe("computeCenterRadialLayout", () => {
  it("pins the depth-0 center node exactly at the origin", () => {
    const hierarchy = buildTreeHierarchyStructure(d3, centerWithSubtree);
    const laidOut = computeCenterRadialLayout(
      d3,
      hierarchy,
      100,
      POP_TREE_DEPTH_RADIAL_SPACING,
    );
    const center = laidOut.descendants().find((d) => d.data.id === "pop")!;

    expect(center.x!).toBeCloseTo(0, 5);
    expect(center.y!).toBeCloseTo(0, 5);
  });

  it("places depth-1 nodes one depthSpacing past coreRootCircleRadius, and each deeper generation one further step out", () => {
    const hierarchy = buildTreeHierarchyStructure(d3, centerWithSubtree);
    const coreRootCircleRadius = 100;
    const laidOut = computeCenterRadialLayout(
      d3,
      hierarchy,
      coreRootCircleRadius,
      POP_TREE_DEPTH_RADIAL_SPACING,
    );

    laidOut.each((d) => {
      if (d.depth === 0) return;
      const radius = Math.hypot(d.x!, d.y!);
      expect(radius).toBeCloseTo(
        coreRootCircleRadius + d.depth * POP_TREE_DEPTH_RADIAL_SPACING,
        5,
      );
    });
  });

  it("spreads depth-1 siblings proportional to their own subtree size rather than equally", () => {
    const hierarchy = buildTreeHierarchyStructure(d3, centerWithSubtree);
    const laidOut = computeCenterRadialLayout(
      d3,
      hierarchy,
      100,
      POP_TREE_DEPTH_RADIAL_SPACING,
    );
    const [a, b] = hierarchy.children!;

    // pop-a has a child (pop-a-1), pop-b doesn't: d3.tree's default separation should not split the
    // full circle evenly between them.
    const nodeA = laidOut.descendants().find((d) => d.data.id === a.data.id)!;
    const nodeB = laidOut.descendants().find((d) => d.data.id === b.data.id)!;
    const angleA = Math.atan2(nodeA.x!, -nodeA.y!);
    const angleB = Math.atan2(nodeB.x!, -nodeB.y!);

    expect(angleA).not.toBeCloseTo(angleB - Math.PI, 5);
  });
});

describe("calculateMainstreamPopOuterCircleRadius", () => {
  it("grows with the subtree's depth", () => {
    const shallow = buildTreeHierarchyStructure(d3, [
      { id: "pop", parentId: null, name: "Pop", itemCount: 0 },
      { id: "pop-a", parentId: "pop", name: "Pop A", itemCount: 0 },
    ]);
    const deep = buildTreeHierarchyStructure(d3, centerWithSubtree);

    const shallowExtent = calculateMainstreamPopOuterCircleRadius(
      shallow,
      100,
      POP_TREE_DEPTH_RADIAL_SPACING,
    );
    const deepExtent = calculateMainstreamPopOuterCircleRadius(
      deep,
      100,
      POP_TREE_DEPTH_RADIAL_SPACING,
    );

    expect(deepExtent).toBeGreaterThan(shallowExtent);
  });

  it("matches the coreRootCircleRadius + height * depthSpacing + node clearance + margin formula", () => {
    const hierarchy = buildTreeHierarchyStructure(d3, centerWithSubtree);
    const coreRootCircleRadius = 100;
    const extent = calculateMainstreamPopOuterCircleRadius(
      hierarchy,
      coreRootCircleRadius,
      POP_TREE_DEPTH_RADIAL_SPACING,
    );

    expect(extent).toBeCloseTo(
      coreRootCircleRadius +
        hierarchy.height * POP_TREE_DEPTH_RADIAL_SPACING +
        POP_CORE_NODE_CLEARANCE +
        24,
      5,
    );
  });
});

describe("getRadialDepthRadius", () => {
  it("is the single shared formula: coreRootCircleRadius + depth * depthSpacing", () => {
    expect(getRadialDepthRadius(0, 200, 50)).toBeCloseTo(200, 5);
    expect(getRadialDepthRadius(3, 200, 50)).toBeCloseTo(350, 5);
  });
});

describe("renderPopSubtree link rendering", () => {
  const nodes: GenreTreeNode[] = [
    { id: "pop-rock", parentId: null, name: "Pop Rock", itemCount: 1 },
    {
      id: "arena-rock",
      parentId: "pop-rock",
      name: "Arena Rock",
      itemCount: 2,
    },
  ];

  it("renders one path.gtv-link per link, visible (non-zero stroke-width, not none/transparent)", () => {
    const hierarchy = buildPopHierarchy(d3, nodes);
    const laidOut = computePopRadialLayout(d3, hierarchy, 0, 1000);
    const svg = createSvg();

    renderPopSubtree(
      d3,
      svg,
      laidOut,
      "#123456",
      null,
      [],
      noopCallbacks,
      getItemCountRange(nodes),
    );

    const links = svg.selectAll<SVGPathElement, unknown>("path.gtv-link");
    expect(links.size()).toBe(laidOut.links().length);
    links.each(function () {
      const strokeWidth = parseFloat(d3.select(this).style("stroke-width"));
      expect(strokeWidth).toBeGreaterThan(0);
      expect(d3.select(this).style("stroke")).not.toBe("none");
    });
  });

  it.each([
    [false, RADIAL_POP_LINK_TINT_RATIO],
    [true, RADIAL_CORE_LINK_TINT_RATIO],
  ])("strokes links in a muted tint of the root color (isCoreSector %s)", (isCoreSector, ratio) => {
    const hierarchy = buildPopHierarchy(d3, nodes);
    const laidOut = computePopRadialLayout(d3, hierarchy, 0, 1000);
    const svg = createSvg();

    renderPopSubtree(
      d3,
      svg,
      laidOut,
      "#123456",
      null,
      [],
      noopCallbacks,
      getItemCountRange(nodes),
      { isCoreSector },
    );

    expect(d3.color(svg.select("path.gtv-link").style("stroke"))?.formatHex()).toBe(
      tintSurface("#123456", ratio),
    );
  });

  it("strokes the Mainstream Pop center's links grey and its white dots black, not its white root color", () => {
    const hierarchy = buildPopHierarchy(d3, nodes);
    const laidOut = computePopRadialLayout(d3, hierarchy, 0, 1000);
    const svg = createSvg();

    renderPopSubtree(
      d3,
      svg,
      laidOut,
      "#ffffff",
      null,
      [],
      noopCallbacks,
      getItemCountRange(nodes),
      { isMainstreamSector: true },
    );

    expect(d3.color(svg.select("path.gtv-link").style("stroke"))?.formatHex()).toBe(
      d3.color(TEXT_MUTED_COLOR)?.formatHex(),
    );
    expect(svg.select("circle.gtv-node-dot").attr("stroke")).toBe(TEXT_COLOR);
  });

  it("renders the link to the max-itemCount node at MAX_NODE_HEIGHT × LINK_TO_NODE_HEIGHT_RATIO", () => {
    const hierarchy = buildPopHierarchy(d3, nodes);
    const laidOut = computePopRadialLayout(d3, hierarchy, 0, 1000);
    const svg = createSvg();

    renderPopSubtree(
      d3,
      svg,
      laidOut,
      "#123456",
      null,
      [],
      noopCallbacks,
      getItemCountRange(nodes),
    );

    const strokeWidth = parseFloat(
      svg.select<SVGPathElement>("path.gtv-link").style("stroke-width"),
    );
    // arena-rock is the range's max itemCount, so its link is the widest.
    expect(strokeWidth).toBeCloseTo(MAX_NODE_HEIGHT * LINK_TO_NODE_HEIGHT_RATIO, 5);
  });

  it("draws an extra root->depth1 link from rootLinkOrigin to the hierarchy's own depth-0 node, since the ring root itself isn't part of the hierarchy", () => {
    const hierarchy = buildPopHierarchy(d3, nodes);
    const coreRootCircleRadius = 1000;
    const angle = 0;
    const laidOut = computePopRadialLayout(
      d3,
      hierarchy,
      angle,
      coreRootCircleRadius,
    );
    const svg = createSvg();
    const rootLinkOrigin = getRadialPointOnCircle(angle, coreRootCircleRadius);

    renderPopSubtree(
      d3,
      svg,
      laidOut,
      "#123456",
      null,
      [],
      noopCallbacks,
      getItemCountRange(nodes),
      {
        rootLinkOrigin,
      },
    );

    const links = svg.selectAll<SVGPathElement, unknown>("path.gtv-link");
    // hierarchy.links() (pop-rock -> arena-rock) plus the extra root -> pop-rock link.
    expect(links.size()).toBe(laidOut.links().length + 1);

    const popRoot = laidOut
      .descendants()
      .find((d) => d.data.id === "pop-rock")!;
    const rootLink = links.filter((_, i, nodesArr) => {
      const d3Node = d3.select<SVGPathElement, unknown>(nodesArr[i]);
      const { start, end } = linkPathEndpoints(d3Node.attr("d")!);
      return (
        Math.abs(start[0] - rootLinkOrigin.x) < 1e-6 &&
        Math.abs(start[1] - rootLinkOrigin.y) < 1e-6 &&
        Math.abs(end[0] - popRoot.x!) < 1e-6 &&
        Math.abs(end[1] - popRoot.y!) < 1e-6
      );
    });
    expect(rootLink.size()).toBe(1);
  });

  it("omits the extra root link when rootLinkOrigin isn't given", () => {
    const hierarchy = buildPopHierarchy(d3, nodes);
    const laidOut = computePopRadialLayout(d3, hierarchy, 0, 1000);
    const svg = createSvg();

    renderPopSubtree(
      d3,
      svg,
      laidOut,
      "#123456",
      null,
      [],
      noopCallbacks,
      getItemCountRange(nodes),
    );

    const links = svg.selectAll<SVGPathElement, unknown>("path.gtv-link");
    expect(links.size()).toBe(laidOut.links().length);
  });
});

describe("renderPopSubtree onNodeClick", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const nodes: GenreTreeNode[] = [
    { id: "pop-rock", parentId: null, name: "Pop Rock", itemCount: 1 },
  ];

  it("fires onNodeClick with the node's data when its group is clicked", () => {
    const hierarchy = buildPopHierarchy(d3, nodes);
    const laidOut = computePopRadialLayout(d3, hierarchy, 0, 1000);
    const svg = createSvg();
    const onNodeClick = vi.fn();

    renderPopSubtree(
      d3,
      svg,
      laidOut,
      "#123456",
      null,
      [],
      { ...noopCallbacks, onNodeClick },
      getItemCountRange(nodes),
    );

    const group = svg.select<SVGGElement>("g.node").node()!;
    group.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    vi.advanceTimersByTime(DOUBLE_CLICK_DELAY_MS);

    expect(onNodeClick).toHaveBeenCalledTimes(1);
    expect(onNodeClick.mock.calls[0][0]).toEqual(
      expect.objectContaining({ id: "pop-rock" }),
    );
  });

  // The hit area is sized for the label's initial spot; hideCollidingLabels can move the label
  // elsewhere, so the label itself must stay hit-testable.
  it("fires onNodeClick when its label is clicked", () => {
    const hierarchy = buildPopHierarchy(d3, nodes);
    const laidOut = computePopRadialLayout(d3, hierarchy, 0, 1000);
    const svg = createSvg();
    const onNodeClick = vi.fn();

    renderPopSubtree(
      d3,
      svg,
      laidOut,
      "#123456",
      null,
      [],
      { ...noopCallbacks, onNodeClick },
      getItemCountRange(nodes),
    );

    const label = svg.select<SVGTextElement>("text.gtv-node-label");
    expect(label.attr("pointer-events")).toBe("all");
    label.node()!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    vi.advanceTimersByTime(DOUBLE_CLICK_DELAY_MS);

    expect(onNodeClick).toHaveBeenCalledTimes(1);
    expect(onNodeClick.mock.calls[0][0]).toEqual(
      expect.objectContaining({ id: "pop-rock" }),
    );
  });

  it("gives dot labels a contrast halo that follows the font size and the hover fill", () => {
    const hierarchy = buildPopHierarchy(d3, nodes);
    const laidOut = computePopRadialLayout(d3, hierarchy, 0, 1000);
    const svg = createSvg();

    renderPopSubtree(d3, svg, laidOut, "#123456", null, [], noopCallbacks, getItemCountRange(nodes));

    const label = svg.select<SVGTextElement>("text.gtv-node-label");
    expect(label.attr("stroke")).toBe("#ffffff");
    expect(label.style("stroke-width")).toBe("0.16em");
    expect(svg.select<SVGGElement>("g.node").style("--gtv-node-hover-halo")).toBe("#ffffff");
  });

  // A click's pan/zoom glide would otherwise move the label before the second click lands.
  it("skips the click action when a double-click follows it", () => {
    const hierarchy = buildPopHierarchy(d3, nodes);
    const laidOut = computePopRadialLayout(d3, hierarchy, 0, 1000);
    const svg = createSvg();
    const onNodeClick = vi.fn();
    const onNodeDoubleClick = vi.fn();

    renderPopSubtree(
      d3,
      svg,
      laidOut,
      "#123456",
      null,
      [],
      { ...noopCallbacks, onNodeClick, onNodeDoubleClick },
      getItemCountRange(nodes),
    );

    const label = svg.select<SVGTextElement>("text.gtv-node-label").node()!;
    label.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    label.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    label.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    vi.advanceTimersByTime(DOUBLE_CLICK_DELAY_MS);

    expect(onNodeClick).not.toHaveBeenCalled();
    expect(onNodeDoubleClick).toHaveBeenCalledTimes(1);
  });

  it("does not fire onNodeClick while a reparent is in progress", () => {
    const hierarchy = buildPopHierarchy(d3, nodes);
    const laidOut = computePopRadialLayout(d3, hierarchy, 0, 1000);
    const svg = createSvg();
    const onNodeClick = vi.fn();

    renderPopSubtree(
      d3,
      svg,
      laidOut,
      "#123456",
      "some-other-node",
      [],
      { ...noopCallbacks, onNodeClick },
      getItemCountRange(nodes),
    );

    const group = svg.select<SVGGElement>("g.node").node()!;
    group.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(onNodeClick).not.toHaveBeenCalled();
  });
});

describe("renderPopSubtree shared deferred click", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const nodes: GenreTreeNode[] = [
    { id: "pop-rock", parentId: null, name: "Pop Rock", itemCount: 1 },
    { id: "pop-pop", parentId: "pop-rock", name: "Pop Pop", itemCount: 1 },
  ];

  function render() {
    const onNodeClick = vi.fn();
    const onNodeDoubleClick = vi.fn();
    const hierarchy = buildPopHierarchy(d3, nodes);
    const laidOut = computePopRadialLayout(d3, hierarchy, 0, 1000);
    const svg = createSvg();
    const deferredClick = createDeferredClick();
    renderPopSubtree(
      d3,
      svg,
      laidOut,
      "#123456",
      null,
      [],
      { ...noopCallbacks, deferredClick, onNodeClick, onNodeDoubleClick },
      getItemCountRange(nodes),
    );
    const dot = (id: string) => svg.select<SVGGElement>("#group-" + id).node()!;
    return { deferredClick, dot, onNodeClick, onNodeDoubleClick };
  }

  it("runs only the second dot's click when another dot is tapped within the double-click window", () => {
    const { dot, onNodeClick, onNodeDoubleClick } = render();

    dot("pop-rock").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    dot("pop-pop").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    vi.advanceTimersByTime(DOUBLE_CLICK_DELAY_MS);

    expect(onNodeClick).toHaveBeenCalledTimes(1);
    expect(onNodeClick.mock.calls[0][0]).toEqual(expect.objectContaining({ id: "pop-pop" }));
    expect(onNodeDoubleClick).not.toHaveBeenCalled();
  });

  it("runs the double-click once for two quick clicks on the same dot", () => {
    const { dot, onNodeClick, onNodeDoubleClick } = render();

    dot("pop-rock").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    dot("pop-rock").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    vi.advanceTimersByTime(DOUBLE_CLICK_DELAY_MS);

    expect(onNodeDoubleClick).toHaveBeenCalledTimes(1);
    expect(onNodeDoubleClick.mock.calls[0][0]).toEqual(expect.objectContaining({ id: "pop-rock" }));
    expect(onNodeClick).not.toHaveBeenCalled();
  });

  it("runs nothing when the shared deferred click is cancelled before its timer", () => {
    const { deferredClick, dot, onNodeClick } = render();

    dot("pop-rock").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    deferredClick.cancel();
    vi.advanceTimersByTime(DOUBLE_CLICK_DELAY_MS);

    expect(onNodeClick).not.toHaveBeenCalled();
  });
});

describe("renderPopSubtree selection highlight", () => {
  const nodes: GenreTreeNode[] = [
    { id: "pop-rock", parentId: null, name: "Pop Rock", itemCount: 1 },
    {
      id: "arena-rock",
      parentId: "pop-rock",
      name: "Arena Rock",
      itemCount: 2,
    },
  ];

  it("gives the selected node an accent border and dims every other node", () => {
    const hierarchy = buildPopHierarchy(d3, nodes);
    const laidOut = computePopRadialLayout(d3, hierarchy, 0, 1000);
    const svg = createSvg();

    renderPopSubtree(
      d3,
      svg,
      laidOut,
      "#123456",
      null,
      [],
      noopCallbacks,
      getItemCountRange(nodes),
      {
        selectedNodeId: "arena-rock",
      },
    );

    const rootGroup = svg.select<SVGGElement>("#group-pop-rock").node()!;
    const childGroup = svg.select<SVGGElement>("#group-arena-rock").node()!;
    expect(rootGroup.getAttribute("class")).toContain("gtv-node--dimmed");
    expect(childGroup.getAttribute("class")).not.toContain("gtv-node--dimmed");

    const childDot = childGroup.querySelector(".gtv-node-dot") as SVGCircleElement;
    expect(childDot.getAttribute("stroke")).toBe("#4F46E5");
    expect(Number(childDot.getAttribute("stroke-width"))).toBeCloseTo(
      Number(childDot.getAttribute("r")) * SELECTED_BORDER_TO_RADIUS_RATIO,
    );
  });

  it("leaves every node undimmed and unaccented when no node is selected", () => {
    const hierarchy = buildPopHierarchy(d3, nodes);
    const laidOut = computePopRadialLayout(d3, hierarchy, 0, 1000);
    const svg = createSvg();

    renderPopSubtree(
      d3,
      svg,
      laidOut,
      "#123456",
      null,
      [],
      noopCallbacks,
      getItemCountRange(nodes),
    );

    const rootGroup = svg.select<SVGGElement>("#group-pop-rock").node()!;
    const childGroup = svg.select<SVGGElement>("#group-arena-rock").node()!;
    expect(rootGroup.getAttribute("class")).not.toContain("gtv-node--dimmed");
    expect(childGroup.getAttribute("class")).not.toContain("gtv-node--dimmed");
  });

  it("dims only links not touching the selected node, leaving its parent-link and children-links undimmed", () => {
    const hierarchy = buildPopHierarchy(d3, popRock);
    const laidOut = computePopRadialLayout(d3, hierarchy, 0, 1000);
    const svg = createSvg();

    renderPopSubtree(
      d3,
      svg,
      laidOut,
      "#123456",
      null,
      [],
      noopCallbacks,
      getItemCountRange(popRock),
      {
        selectedNodeId: "arena-rock",
      },
    );

    const links = svg.selectAll<SVGPathElement, unknown>("path.gtv-link");
    const dimmed = links.filter(function () {
      return (
        (this as SVGPathElement)
          .getAttribute("class")
          ?.includes("gtv-link--dimmed") ?? false
      );
    });

    // arena-rock's own links: rock-pop -> arena-rock, arena-rock -> yacht-rock (undimmed);
    // rock-pop -> soft-rock is unrelated (dimmed).
    expect(links.size()).toBe(3);
    expect(dimmed.size()).toBe(1);
  });

  it("dims the selected node's parent and children less than unrelated nodes", () => {
    const hierarchy = buildPopHierarchy(d3, popRock);
    const laidOut = computePopRadialLayout(d3, hierarchy, 0, 1000);
    const svg = createSvg();

    renderPopSubtree(
      d3,
      svg,
      laidOut,
      "#123456",
      null,
      [],
      noopCallbacks,
      getItemCountRange(popRock),
      {
        selectedNodeId: "arena-rock",
      },
    );

    const classOf = (id: string) =>
      svg.select<SVGGElement>(`#group-${id}`).node()?.getAttribute("class");

    expect(classOf("arena-rock")).not.toContain("gtv-node--dimmed");
    expect(classOf("rock-pop")).toContain("gtv-node--dimmed-related");
    expect(classOf("yacht-rock")).toContain("gtv-node--dimmed-related");
    expect(classOf("soft-rock")).toContain("gtv-node--dimmed");
    expect(classOf("soft-rock")).not.toContain("gtv-node--dimmed-related");
  });

  it("keeps the synthetic root->depth1 link undimmed when the hierarchy's own root node is selected", () => {
    const hierarchy = buildPopHierarchy(d3, popRock);
    const coreRootCircleRadius = 5000;
    const angle = 0;
    const laidOut = computePopRadialLayout(
      d3,
      hierarchy,
      angle,
      coreRootCircleRadius,
    );
    const svg = createSvg();
    const rootLinkOrigin = getRadialPointOnCircle(angle, coreRootCircleRadius);

    renderPopSubtree(
      d3,
      svg,
      laidOut,
      "#123456",
      null,
      [],
      noopCallbacks,
      getItemCountRange(popRock),
      {
        rootLinkOrigin,
        selectedNodeId: "rock-pop",
      },
    );

    const links = svg.selectAll<SVGPathElement, unknown>("path.gtv-link");
    const popRoot = laidOut
      .descendants()
      .find((d) => d.data.id === "rock-pop")!;
    const rootLink = links.filter((_, i, nodesArr) => {
      const d3Node = d3.select<SVGPathElement, unknown>(nodesArr[i]);
      const { start, end } = linkPathEndpoints(d3Node.attr("d")!);
      return (
        Math.abs(start[0] - rootLinkOrigin.x) < 1e-3 &&
        Math.abs(start[1] - rootLinkOrigin.y) < 1e-3 &&
        Math.abs(end[0] - popRoot.x!) < 1e-3 &&
        Math.abs(end[1] - popRoot.y!) < 1e-3
      );
    });

    expect(rootLink.size()).toBe(1);
    expect(rootLink.attr("class")).not.toContain("gtv-link--dimmed");
  });
});

describe("getRadialPointOnCircle", () => {
  it("places angle 0 (top) at (0, -radius)", () => {
    const point = getRadialPointOnCircle(0, 100);
    expect(point.x).toBeCloseTo(0, 5);
    expect(point.y).toBeCloseTo(-100, 5);
  });

  it("places angle 90deg (clockwise from top) at (radius, 0)", () => {
    const point = getRadialPointOnCircle(90, 100);
    expect(point.x).toBeCloseTo(100, 5);
    expect(point.y).toBeCloseTo(0, 5);
  });
});

describe("renderPopSubtree dot + label nodes", () => {
  const nodes: GenreTreeNode[] = [
    { id: "pop-rock", parentId: null, name: "Pop Rock", itemCount: 1 },
    { id: "arena-rock", parentId: "pop-rock", name: "Arena Rock", itemCount: 2 },
  ];

  it("renders a dot and a label per node", () => {
    const laidOut = computePopRadialLayout(d3, buildPopHierarchy(d3, nodes), 90, 1000);
    const svg = createSvg();
    renderPopSubtree(d3, svg, laidOut, "#123456", null, [], noopCallbacks, getItemCountRange(nodes));

    expect(svg.selectAll("circle.gtv-node-dot").size()).toBe(2);
    expect(svg.selectAll("text.gtv-node-label").size()).toBe(2);
    expect(svg.selectAll<SVGTextElement, unknown>("text.gtv-node-label").nodes().map((n) => n.textContent)).toEqual([
      "Arena Rock",
      "Pop Rock",
    ]);
  });

  it("keeps natural fit envelopes stable when zoom changes label placement", () => {
    const range = getItemCountRange(nodes);
    const svg = createSvg();
    renderPopSubtree(d3, svg, computePopRadialLayout(d3, buildPopHierarchy(d3, nodes), 90, 1000), "#123456", null, [], noopCallbacks, range);
    renderRootLabels(svg, [{ id: "root", name: "Root", x: 0, y: 0, radius: 20, itemCount: 3 }], range);
    const envelopes = () => svg.selectAll<SVGRectElement, unknown>(".gtv-radial-fit-bounds").nodes().map((node) => node.outerHTML);
    const initial = envelopes();
    expect(initial).toHaveLength(3);
    const sizes = (zoom: number) => [...labelPlacements(svg, range, zoom).values()].map((placed) => placed.fontSize);
    const smallLabels = sizes(0.03);
    expect(envelopes()).toEqual(initial);
    expect(sizes(0.7)).not.toEqual(smallLabels);
    expect(envelopes()).toEqual(initial);
  });

  it("projects fitted labels once and follows a live pinch until the next placement", () => {
    const origin = createSvg();
    const overlay = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    document.body.appendChild(overlay);
    const range = getItemCountRange(nodes);
    renderPopSubtree(d3, origin, computePopRadialLayout(d3, buildPopHierarchy(d3, nodes), 90, 1000), "#123456", null, [], noopCallbacks, range, { deferLabels: true });
    renderRootLabels(origin, [{ id: "center", name: "Center", x: 0, y: 0, radius: 20, itemCount: 3 }], range);
    let update!: PanZoomViewListener;
    const unsubscribe = vi.fn();
    const cleanup = mountRadialScreenLabels(origin, overlay, range, (listener) => {
      update = listener;
      update({ x: 10, y: 20, k: 0.02 }, true);
      return unsubscribe;
    });
    expect(origin.selectAll("text").empty()).toBe(true);
    // Only visible labels hold a mirror group; a dot whose label is collision-hidden costs no DOM until hovered.
    const placed = labelPlacements(origin, range, 0.02);
    expect(Array.from(overlay.querySelectorAll<SVGGElement>("g.node[data-gtv-node-id]"), (group) => group.dataset.gtvNodeId)).toEqual(
      origin.selectAll<SVGGElement, unknown>("g.node").nodes().map((group) => group.id.slice("group-".length)).filter((id) => !placed.get(id)!.hidden),
    );
    const texts = overlay.querySelectorAll("text");
    const visible = [...labelPlacements(origin, range, 0.02).values()].filter((placed) => !placed.hidden).length;
    expect(visible).toBeGreaterThan(0);
    expect(texts).toHaveLength(visible);
    const label = texts[0];
    const px = parseFloat(label.style.fontSize);
    expect(px).toBeGreaterThan(0);
    expect(px).toBeLessThan(40);
    const startX = label.getAttribute("x");
    update({ x: 24, y: 49, k: 0.04 }, false);
    expect(overlay.style.transform).toBe("translate(4px, 9px) scale(2)");
    expect(label.getAttribute("x")).toBe(startX);
    update({ x: 24, y: 49, k: 0.04 }, true);
    expect(overlay.style.transform).toBe("translate(0px, 0px) scale(1)");
    expect(label.getAttribute("x")).not.toBe(startX);
    expect(parseFloat(label.style.fontSize)).toBeCloseTo(px);
    const settledX = Number(label.getAttribute("x"));
    Object.defineProperty(overlay.parentElement!, "clientWidth", { configurable: true, value: 500 });
    update({ x: 24, y: 49, k: 0.04 }, true);
    expect(Number(label.getAttribute("x")) - settledX).toBeCloseTo(10);
    Reflect.deleteProperty(overlay.parentElement!, "clientWidth");
    cleanup();
    expect(unsubscribe).toHaveBeenCalledOnce();
    expect(overlay.childElementCount).toBe(0);
  });

  it("fills each node from nodeFillOf instead of the sector-wide color when given", () => {
    const laidOut = computePopRadialLayout(d3, buildPopHierarchy(d3, nodes), 90, 1000);
    const svg = createSvg();
    const fills: Record<string, string> = { "pop-rock": "#111111", "arena-rock": "#222222" };
    renderPopSubtree(d3, svg, laidOut, "#123456", null, [], noopCallbacks, getItemCountRange(nodes), {
      nodeFillOf: (node) => fills[node.id],
    });

    for (const [id, fill] of Object.entries(fills)) {
      expect(svg.select(`#group-${id} .gtv-node-dot`).attr("fill")).toBe(fill);
      expect(svg.select<SVGGElement>(`#group-${id}`).style("--gtv-node-fill")).toBe(fill);
    }
  });

  it("anchors labels right of the dot on the right half and left of it on the left half", () => {
    const range = getItemCountRange(nodes);
    const right = createSvg();
    renderPopSubtree(d3, right, computePopRadialLayout(d3, buildPopHierarchy(d3, nodes), 90, 1000), "#123456", null, [], noopCallbacks, range);
    const left = createSvg();
    renderPopSubtree(d3, left, computePopRadialLayout(d3, buildPopHierarchy(d3, nodes), 270, 1000), "#123456", null, [], noopCallbacks, range);

    expect(right.select("text.gtv-node-label").attr("text-anchor")).toBe("start");
    expect(Number(right.select("text.gtv-node-label").attr("x"))).toBeGreaterThan(0);
    expect(left.select("text.gtv-node-label").attr("text-anchor")).toBe("end");
    expect(Number(left.select("text.gtv-node-label").attr("x"))).toBeLessThan(0);
  });

  it("hides labels that collide, keeping the higher itemCount one", () => {
    const siblings: GenreTreeNode[] = [
      { id: "reggae", parentId: null, name: "Reggae", itemCount: 1 },
      ...Array.from({ length: 17 }, (_, i) => ({
        id: `sub-${i}`,
        parentId: "reggae",
        name: `Reggae Subgenre Number ${i}`,
        itemCount: i + 1,
      })),
    ];
    const range = getItemCountRange(siblings);
    const svg = createSvg();
    renderPopSubtree(d3, svg, computePopRadialLayout(d3, buildPopHierarchy(d3, siblings), 0, 1000, 6), "#123456", null, [], noopCallbacks, range);
    hideCollidingLabels(d3, svg, range, 1);

    expect(svg.selectAll(".gtv-node-label--hidden").size()).toBeGreaterThan(0);
    expect(svg.select("#group-sub-16 .gtv-node-label").classed("gtv-node-label--hidden")).toBe(false);
  });

  it("names more nodes zoomed in than zoomed out", () => {
    const siblings: GenreTreeNode[] = [
      { id: "reggae", parentId: null, name: "Reggae", itemCount: 1 },
      ...Array.from({ length: 17 }, (_, i) => ({
        id: `sub-${i}`,
        parentId: "reggae",
        name: `Reggae Subgenre Number ${i}`,
        itemCount: i + 1,
      })),
    ];
    const range = getItemCountRange(siblings);
    const svg = createSvg();
    renderPopSubtree(d3, svg, computePopRadialLayout(d3, buildPopHierarchy(d3, siblings), 0, 1000, 6), "#123456", null, [], noopCallbacks, range);
    const hiddenAt = (zoomScale: number) => {
      hideCollidingLabels(d3, svg, range, zoomScale);
      return svg.selectAll(".gtv-node-label--hidden").size();
    };

    expect(hiddenAt(3)).toBeLessThan(hiddenAt(0.2));
  });

  it("always names roots and keeps dot labels off a root's circle", () => {
    const nodes: GenreTreeNode[] = [
      { id: "reggae", parentId: null, name: "Reggae", itemCount: 1 },
      { id: "dub", parentId: "reggae", name: "Dub", itemCount: 1 },
    ];
    const range = getItemCountRange(nodes);
    const svg = createSvg();
    renderPopSubtree(d3, svg, computePopRadialLayout(d3, buildPopHierarchy(d3, nodes), 0, 1000, 6), "#123456", null, [], noopCallbacks, range);
    const dub = svg.select<SVGGElement>("#group-dub").datum() as { x: number; y: number };
    renderRootLabels(svg, [{ id: "rock", name: "Rock music", x: dub.x + 25, y: dub.y, radius: 10, itemCount: 1 }]);

    const placed = labelPlacements(svg, range, 1);

    expect(placed.get("rock")).toMatchObject({ hidden: false, anchor: "start" });
    expect(dub.x).toBeGreaterThanOrEqual(0);
    expect(placed.get("dub")!.anchor).not.toBe("start");
  });

  it("hides crowded ring-root labels but never the center's", () => {
    const nodes: GenreTreeNode[] = [{ id: "hub", parentId: null, name: "Hub", itemCount: 1 }];
    const range = getItemCountRange([
      ...nodes,
      { id: "big", parentId: null, name: "Big", itemCount: 1000 },
    ]);
    const svg = createSvg();
    renderRootLabels(svg, [
      { id: "center", name: "Center label", x: 0, y: 0, radius: 10, itemCount: 1, alwaysShown: true },
      { id: "big", name: "Big root", x: 5, y: 0, radius: 10, itemCount: 1000 },
      ...Array.from({ length: 20 }, (_, i) => ({
        id: `r${i}`,
        name: `Root ${i}`,
        x: 10 + i,
        y: 0,
        radius: 2,
        itemCount: 1,
      })),
    ]);

    const placed = labelPlacements(svg, range, 1);
    expect(placed.get("center")!.hidden).toBe(false);
    expect(placed.get("big")!.hidden).toBe(false);
    expect([...placed.values()].some((label) => label.hidden)).toBe(true);
  });

  it("keeps every dot of a 17-child branch inside its measured wedge", () => {
    const siblings: GenreTreeNode[] = [
      { id: "reggae", parentId: null, name: "Reggae", itemCount: 1 },
      ...Array.from({ length: 17 }, (_, i) => ({ id: `sub-${i}`, parentId: "reggae", name: `Sub ${i}`, itemCount: 1 })),
    ];
    const center = 40;
    const radiusOfDepth = popRadiusOfDepth(3000, POP_TREE_DEPTH_RADIAL_SPACING);
    const span = (measureWedge(d3, buildPopHierarchy(d3, siblings), radiusOfDepth) * 180) / Math.PI;
    const laidOut = computePopRadialLayout(d3, buildPopHierarchy(d3, siblings), center, 3000, span);

    laidOut.each((d) => {
      const r = Math.hypot(d.x!, d.y!);
      const angle = (Math.atan2(d.x!, -d.y!) * 180) / Math.PI;
      const halfWidth = (Math.asin(NODE_LAYOUT_SLOT_RADIUS / r) * 180) / Math.PI;
      expect(angle - halfWidth).toBeGreaterThanOrEqual(center - span / 2 - 1e-9);
      expect(angle + halfWidth).toBeLessThanOrEqual(center + span / 2 + 1e-9);
    });
  });
});

describe("measureWedge", () => {
  const fan = (n: number): GenreTreeNode[] => [
    { id: "r", parentId: null, name: "R", itemCount: 1 },
    ...Array.from({ length: n }, (_, i) => ({ id: `c${i}`, parentId: "r", name: `C${i}`, itemCount: 1 })),
  ];

  it("needs at least one full dot slot per sibling on their ring", () => {
    const ringRadius = 2000;
    const need = measureWedge(d3, buildPopHierarchy(d3, fan(10)), () => ringRadius);
    expect(need * ringRadius).toBeGreaterThanOrEqual(10 * 2 * NODE_LAYOUT_SLOT_RADIUS);
  });

  it("needs more angle when the same siblings sit on a smaller ring", () => {
    const outer = measureWedge(d3, buildPopHierarchy(d3, fan(10)), () => 3000);
    const inner = measureWedge(d3, buildPopHierarchy(d3, fan(10)), () => 1500);
    expect(inner).toBeCloseTo(outer * 2, 9);
  });

  it("keeps leaf siblings between two wide subtrees one dot slot apart instead of spreading them", () => {
    const wide = (id: string): GenreTreeNode[] => [
      { id, parentId: "r", name: id, itemCount: 1 },
      ...Array.from({ length: 6 }, (_, i) => ({ id: `${id}${i}`, parentId: id, name: `${id}${i}`, itemCount: 1 })),
    ];
    const nodes: GenreTreeNode[] = [
      { id: "r", parentId: null, name: "R", itemCount: 1 },
      ...wide("a"),
      ...["l0", "l1", "l2"].map((id) => ({ id, parentId: "r", name: id, itemCount: 1 })),
      ...wide("b"),
    ];
    const ringRadius = 1000;
    const hierarchy = buildPopHierarchy(d3, nodes);
    measureWedge(d3, hierarchy, () => ringRadius);
    const x = (id: string) => hierarchy.find((d) => d.data.id === id)!.x!;
    const slot = (2 * NODE_LAYOUT_SLOT_RADIUS + MIN_DOT_GAP) / ringRadius;
    expect(x("l1") - x("l0")).toBeCloseTo(slot, 9);
    expect(x("l2") - x("l1")).toBeCloseTo(slot, 9);
  });
});

describe("computePopRadialLayout stretch cap", () => {
  const fan: GenreTreeNode[] = [
    { id: "r", parentId: null, name: "R", itemCount: 1 },
    ...Array.from({ length: 5 }, (_, i) => ({ id: `c${i}`, parentId: "r", name: `C${i}`, itemCount: 1 })),
  ];
  const angles = (wedgeSpanDeg: number) => {
    const laidOut = computePopRadialLayout(d3, buildPopHierarchy(d3, fan), 90, 5000, wedgeSpanDeg);
    return laidOut.leaves().map((d) => Math.atan2(d.x!, -d.y!));
  };
  const span = (a: number[]) => Math.max(...a) - Math.min(...a);

  it("stops spreading siblings past MAX_WEDGE_STRETCH when the slice has far more room than they need", () => {
    expect(span(angles(170))).toBeCloseTo(span(angles(160)), 9);
  });

  it("keeps the capped layout centered on the wedge center", () => {
    const a = angles(170);
    expect(((Math.max(...a) + Math.min(...a)) / 2) * (180 / Math.PI)).toBeCloseTo(90, 6);
  });
});

// Wraps the real collision pass so a test can count its reruns without changing its result.
vi.mock("../pop-core-radial-layout", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../pop-core-radial-layout")>();
  return { ...actual, hideCollidingLabels: vi.fn(actual.hideCollidingLabels) };
});

describe("mountRadialScreenLabels", () => {
  const siblings: GenreTreeNode[] = [
    { id: "reggae", parentId: null, name: "Reggae", itemCount: 1 },
    ...Array.from({ length: 17 }, (_, i) => ({
      id: `sub-${i}`,
      parentId: "reggae",
      name: `Reggae Subgenre Number ${i}`,
      itemCount: i + 1,
    })),
  ];

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** Mounts the overlay at a settled view of scale `zoom`; the overlay's viewport has no size in jsdom, so
   * a label's overlay x is its layout x times the scale. */
  function mount(origin: d3.Selection<SVGGElement, unknown, null, undefined>, range: ReturnType<typeof getItemCountRange>, zoom: number) {
    const overlay = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    document.body.appendChild(overlay);
    const cleanup = mountRadialScreenLabels(origin, overlay, range, (listener) => {
      listener({ x: 0, y: 0, k: zoom }, true);
      return vi.fn();
    });
    return { overlay, cleanup };
  }

  it("mounts text only for visible labels, so the overlay holds as many texts as visible placements", () => {
    const range = getItemCountRange(siblings);
    const origin = createSvg();
    renderPopSubtree(d3, origin, computePopRadialLayout(d3, buildPopHierarchy(d3, siblings), 0, 1000, 6), "#123456", null, [], noopCallbacks, range, { deferLabels: true });

    const { overlay } = mount(origin, range, 1);

    const visible = [...labelPlacements(origin, range, 1).values()].filter((placed) => !placed.hidden).length;
    expect(overlay.querySelectorAll("text")).toHaveLength(visible);
    expect(visible).toBeLessThan(siblings.length);
    expect(origin.selectAll("text").empty()).toBe(true);
  });

  it("mounts a hidden label on hover at its placement and unmounts it after the pointer leaves", () => {
    const range = getItemCountRange(siblings);
    const origin = createSvg();
    renderPopSubtree(d3, origin, computePopRadialLayout(d3, buildPopHierarchy(d3, siblings), 0, 1000, 6), "#123456", null, [], noopCallbacks, range, { deferLabels: true });
    const { overlay } = mount(origin, range, 1);
    const placed = labelPlacements(origin, range, 1);
    const hiddenId = [...placed].find(([, label]) => label.hidden)![0];
    const owner = origin.select<SVGGElement>(`#group-${hiddenId}`).node()!;
    const labelOf = () => overlay.querySelector(`g[data-gtv-node-id="${hiddenId}"] text`);
    expect(labelOf()).toBeNull();

    owner.dispatchEvent(new MouseEvent("mouseenter"));
    expect(Number(labelOf()!.getAttribute("x"))).toBeCloseTo(placed.get(hiddenId)!.x);
    expect(labelOf()!.classList.contains("gtv-node-label--hidden")).toBe(true);

    owner.dispatchEvent(new MouseEvent("mouseleave"));
    vi.advanceTimersByTime(150);
    expect(labelOf()).toBeNull();
  });

  it("keeps a revealed label while the pointer moves from its dot onto the label, and hides it after the grace period", () => {
    const range = getItemCountRange(siblings);
    const origin = createSvg();
    renderPopSubtree(d3, origin, computePopRadialLayout(d3, buildPopHierarchy(d3, siblings), 0, 1000, 6), "#123456", null, [], noopCallbacks, range, { deferLabels: true });
    const { overlay } = mount(origin, range, 1);
    const hiddenId = [...labelPlacements(origin, range, 1)].find(([, label]) => label.hidden)![0];
    const owner = origin.select<SVGGElement>(`#group-${hiddenId}`).node()!;
    expect(overlay.querySelector(`g[data-gtv-node-id="${hiddenId}"]`)).toBeNull();
    owner.dispatchEvent(new MouseEvent("mouseenter"));
    const group = overlay.querySelector<SVGGElement>(`g[data-gtv-node-id="${hiddenId}"]`)!;
    const labelOf = () => overlay.querySelector(`g[data-gtv-node-id="${hiddenId}"] text`);
    owner.dispatchEvent(new MouseEvent("mouseleave"));
    vi.advanceTimersByTime(100);
    group.dispatchEvent(new MouseEvent("mouseenter"));
    vi.advanceTimersByTime(200);
    expect(labelOf()).not.toBeNull();
    expect(group.classList.contains("gtv-label-owner-hover")).toBe(true);

    group.dispatchEvent(new MouseEvent("mouseleave"));
    vi.advanceTimersByTime(149);
    expect(labelOf()).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(labelOf()).toBeNull();
  });

  it("cancels a pending hide on cleanup and ignores events from the detached owner", () => {
    const range = getItemCountRange(siblings);
    const origin = createSvg();
    renderPopSubtree(d3, origin, computePopRadialLayout(d3, buildPopHierarchy(d3, siblings), 0, 1000, 6), "#123456", null, [], noopCallbacks, range, { deferLabels: true });
    const { overlay, cleanup } = mount(origin, range, 1);
    const hiddenId = [...labelPlacements(origin, range, 1)].find(([, label]) => label.hidden)![0];
    const owner = origin.select<SVGGElement>(`#group-${hiddenId}`).node()!;
    owner.dispatchEvent(new MouseEvent("mouseenter"));
    const group = overlay.querySelector(`g[data-gtv-node-id="${hiddenId}"]`);
    owner.dispatchEvent(new MouseEvent("mouseleave"));
    const pending = vi.getTimerCount();

    cleanup();
    expect(vi.getTimerCount()).toBe(pending - 1);
    owner.dispatchEvent(new MouseEvent("mouseenter"));
    owner.dispatchEvent(new MouseEvent("mouseleave"));
    expect(vi.getTimerCount()).toBe(pending - 1);
    vi.advanceTimersByTime(150);
    expect(overlay.childElementCount).toBe(0);
    expect(group!.isConnected).toBe(false);
  });

  it("forwards click and dblclick on a revealed root label to the handlers on its owner", () => {
    const range = getItemCountRange(siblings);
    const origin = createSvg();
    renderRootLabels(origin, [{ id: "center", name: "Center", x: 0, y: 0, radius: 20, itemCount: 3, alwaysShown: true }], range);
    const onClick = vi.fn();
    const onDoubleClick = vi.fn();
    origin.selectAll("g.gtv-root-label").on("click", onClick).on("dblclick", onDoubleClick);
    const { overlay } = mount(origin, range, 1);

    const text = overlay.querySelector("text")!;
    expect(text.textContent).toBe("Center");
    text.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    text.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(onDoubleClick).toHaveBeenCalledOnce();
  });

  /** Mounts the overlay in a 400x800 CSS px viewport and drives the view through the captured subscription. */
  function mountViewport(origin: d3.Selection<SVGGElement, unknown, null, undefined>, range: ReturnType<typeof getItemCountRange>) {
    const viewport = document.createElement("div");
    const resize = (width: number, height: number) => {
      Object.defineProperty(viewport, "clientWidth", { configurable: true, value: width });
      Object.defineProperty(viewport, "clientHeight", { configurable: true, value: height });
    };
    resize(400, 800);
    const overlay = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    viewport.appendChild(overlay);
    document.body.appendChild(viewport);
    let listener!: PanZoomViewListener;
    mountRadialScreenLabels(origin, overlay, range, (next) => {
      listener = next;
      return vi.fn();
    });
    listener({ x: 0, y: 0, k: 1 }, true);
    return {
      overlay,
      resize,
      move: (view: PanZoomView, settled = false) => listener(view, settled),
      textOf: (id: string) => overlay.querySelector(`g[data-gtv-node-id="${id}"] text`),
    };
  }

  /** A visible label whose box lies outside the window a 400x800 viewport at the origin mounts: 256 CSS px
   * of overscan past each edge, so x beyond 200 + 256 or y beyond 400 + 256 at zoom 1. */
  /** The worst-case glyph overrun the overlay windows text by (0.4 em per glyph), per side. */
  function textPad(id: string, fontSize: number): number {
    return (siblings.find((node) => node.id === id)?.name.length ?? 0) * fontSize * 0.4;
  }
  
  function farVisibleLabel(placed: ReturnType<typeof labelPlacements>) {
    return [...placed].find(([, label]) => !label.hidden
      && (label.box.x1 < -456 || label.box.x0 > 456 || label.box.y1 < -656 || label.box.y0 > 656))!;
  }

  it("holds no text for a visible label beyond the viewport window, and mounts it once a pan brings it in", () => {
    const range = getItemCountRange(siblings);
    const origin = createSvg();
    renderPopSubtree(d3, origin, computePopRadialLayout(d3, buildPopHierarchy(d3, siblings), 0, 1000, 6), "#123456", null, [], noopCallbacks, range, { deferLabels: true });
    const { move, textOf } = mountViewport(origin, range);
    const [farId, far] = farVisibleLabel(labelPlacements(origin, range, 1));
    expect(textOf(farId)).toBeNull();

    move({ x: -far.x, y: -far.y, k: 1 });
    expect(textOf(farId)).not.toBeNull();
  });

  it("mounts a label whose glyphs reach into the window even when its collision box lies just beyond it", () => {
    const range = getItemCountRange(siblings);
    const origin = createSvg();
    renderPopSubtree(d3, origin, computePopRadialLayout(d3, buildPopHierarchy(d3, siblings), 0, 1000, 6), "#123456", null, [], noopCallbacks, range, { deferLabels: true });
    const { move, textOf } = mountViewport(origin, range);
    // Window edge at x = box.x0 - pad/2: the box is beyond it, but its text reaches back inside by pad.
    const [id, label] = [...labelPlacements(origin, range, 1)].find(([nodeId, placed]) => {
      const pad = textPad(nodeId, placed.fontSize);
      return !placed.hidden && pad > 2 && placed.box.x0 > 0 && placed.box.y0 > -600 && placed.box.y1 < 600;
    })!;
    const pad = textPad(id, label.fontSize);
    move({ x: 456 - (label.box.x0 - pad / 2), y: 0, k: 1 });
    expect(textOf(id)).not.toBeNull();
  });

  it("keeps the text of interior labels across small pans, without remounting it", () => {
    const range = getItemCountRange(siblings);
    const origin = createSvg();
    renderPopSubtree(d3, origin, computePopRadialLayout(d3, buildPopHierarchy(d3, siblings), 0, 1000, 6), "#123456", null, [], noopCallbacks, range, { deferLabels: true });
    const { move, textOf } = mountViewport(origin, range);
    const [interiorId] = [...labelPlacements(origin, range, 1)]
      .filter(([, label]) => !label.hidden)
      .sort(([, a], [, b]) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))[0];
    const before = textOf(interiorId);
    expect(before).not.toBeNull();

    move({ x: 30, y: -40, k: 1 });
    expect(textOf(interiorId)).toBe(before);
  });

  it("reuses the window on pure pans and does not rerun collisions", () => {
    const range = getItemCountRange(siblings);
    const origin = createSvg();
    renderPopSubtree(d3, origin, computePopRadialLayout(d3, buildPopHierarchy(d3, siblings), 0, 1000, 6), "#123456", null, [], noopCallbacks, range, { deferLabels: true });
    const { move } = mountViewport(origin, range);
    vi.mocked(hideCollidingLabels).mockClear();

    move({ x: 30, y: -40, k: 1 });
    move({ x: -900, y: 0, k: 1 }, true);
    expect(hideCollidingLabels).not.toHaveBeenCalled();
  });

  it("mounts a hovered hidden label", () => {
    const range = getItemCountRange(siblings);
    const origin = createSvg();
    renderPopSubtree(d3, origin, computePopRadialLayout(d3, buildPopHierarchy(d3, siblings), 0, 1000, 6), "#123456", null, [], noopCallbacks, range, { deferLabels: true });
    const { textOf } = mountViewport(origin, range);
    const hiddenId = [...labelPlacements(origin, range, 1)].find(([, label]) => label.hidden)![0];
    expect(textOf(hiddenId)).toBeNull();

    origin.select<SVGGElement>(`#group-${hiddenId}`).node()!.dispatchEvent(new MouseEvent("mouseenter"));
    expect(textOf(hiddenId)).not.toBeNull();
  });

  it("refreshes the window on zoom", () => {
    const range = getItemCountRange(siblings);
    const origin = createSvg();
    renderPopSubtree(d3, origin, computePopRadialLayout(d3, buildPopHierarchy(d3, siblings), 0, 1000, 6), "#123456", null, [], noopCallbacks, range, { deferLabels: true });
    const { move, textOf } = mountViewport(origin, range);
    const [farId] = farVisibleLabel(labelPlacements(origin, range, 1));
    expect(textOf(farId)).toBeNull();

    move({ x: 0, y: 0, k: 0.5 }, true);
    const visibleAtHalf = !labelPlacements(origin, range, 0.5).get(farId)!.hidden;
    expect(visibleAtHalf).toBe(true);
    expect(textOf(farId)).not.toBeNull();
  });

  it("refreshes the window when the viewport grows", () => {
    const range = getItemCountRange(siblings);
    const origin = createSvg();
    renderPopSubtree(d3, origin, computePopRadialLayout(d3, buildPopHierarchy(d3, siblings), 0, 1000, 6), "#123456", null, [], noopCallbacks, range, { deferLabels: true });
    const { move, resize, textOf } = mountViewport(origin, range);
    const [farId] = farVisibleLabel(labelPlacements(origin, range, 1));
    expect(textOf(farId)).toBeNull();

    resize(1600, 2000);
    move({ x: 0, y: 0, k: 1 }, true);
    expect(textOf(farId)).not.toBeNull();
  });

  it("mounts a hovered visible label beyond the window until the pointer leaves", () => {
    const range = getItemCountRange(siblings);
    const origin = createSvg();
    renderPopSubtree(d3, origin, computePopRadialLayout(d3, buildPopHierarchy(d3, siblings), 0, 1000, 6), "#123456", null, [], noopCallbacks, range, { deferLabels: true });
    const { textOf } = mountViewport(origin, range);
    const [farId] = farVisibleLabel(labelPlacements(origin, range, 1));
    expect(textOf(farId)).toBeNull();

    const owner = origin.select<SVGGElement>(`#group-${farId}`).node()!;
    owner.dispatchEvent(new MouseEvent("mouseenter"));
    expect(textOf(farId)).not.toBeNull();
    owner.dispatchEvent(new MouseEvent("mouseleave"));
    vi.advanceTimersByTime(150);
    expect(textOf(farId)).toBeNull();
  });

  it("replaces the window during a live zoom-in whose projected window outgrows twice the viewport", () => {
    const range = getItemCountRange(siblings);
    const origin = createSvg();
    renderPopSubtree(d3, origin, computePopRadialLayout(d3, buildPopHierarchy(d3, siblings), 0, 1000, 6), "#123456", null, [], noopCallbacks, range, { deferLabels: true });
    const { move, textOf } = mountViewport(origin, range);
    // Every visible label whose text reach is inside the zoom-1 window but outside the zoom-N window must lose
    // its text, although the view stays inside the mounted window.
    const placed = [...labelPlacements(origin, range, 1)];
    const reachOf = ([nodeId, label]: (typeof placed)[number]) => {
      const pad = textPad(nodeId, label.fontSize);
      return { x0: label.box.x0 - pad, x1: label.box.x1 + pad, y0: label.box.y0, y1: label.box.y1 };
    };
    const strandedAt = (zoom: number) => placed.filter((entry) => {
      const reach = reachOf(entry);
      const insideAtOne = reach.x0 > -456 && reach.x1 < 456 && reach.y0 > -656 && reach.y1 < 656;
      const outside = reach.x1 < -256 / zoom - 200 || reach.x0 > (400 + 256) / zoom - 200
        || reach.y1 < -256 / zoom - 400 || reach.y0 > (800 + 256) / zoom - 400;
      return !entry[1].hidden && insideAtOne && outside;
    });
    const zoom = [2.5, 3, 4, 6, 8].find((candidate) => strandedAt(candidate).length > 0);
    expect(zoom, "a zoom above 2 strands a label, so the projected-size trigger is exercised").toBeDefined();
    const leaves = strandedAt(zoom!);
    expect(leaves.length).toBeGreaterThan(0);
    for (const [id] of leaves) expect(textOf(id)).not.toBeNull();

    move({ x: 0, y: 0, k: zoom! });
    for (const [id] of leaves) expect(textOf(id)).toBeNull();
  });
});

describe("renderRootLabels hover colors", () => {
  it("exposes the chip color and its contrast halo for the hover rule, like dot labels", () => {
    const svg = createSvg();
    renderRootLabels(svg, [
      { id: "a", name: "A", x: 0, y: 0, radius: 5, itemCount: 1, fill: "#1d4ed8" },
      { id: "b", name: "B", x: 0, y: 0, radius: 5, itemCount: 1 },
    ]);
    const [a, b] = svg.selectAll<SVGGElement, unknown>("g.gtv-root-label").nodes();
    expect(a.style.getPropertyValue("--gtv-node-fill")).toBe("#1d4ed8");
    expect(a.style.getPropertyValue("--gtv-node-hover-halo")).toBe("#ffffff");
    expect(b.style.getPropertyValue("--gtv-node-fill")).toBe("#18181B");
  });
});

describe("renderPopSubtree muted nodes", () => {
  const nodes: GenreTreeNode[] = [
    { id: "pop-rock", parentId: null, name: "Pop Rock", itemCount: 1 },
    { id: "arena-rock", parentId: "pop-rock", name: "Arena Rock", itemCount: 0, muted: true },
    { id: "soft-rock", parentId: "pop-rock", name: "Soft Rock", itemCount: 1 },
  ];

  it("marks muted nodes and the links into them, without dimming them", () => {
    const hierarchy = buildPopHierarchy(d3, nodes);
    const laidOut = computePopRadialLayout(d3, hierarchy, 0, 1000);
    const svg = createSvg();

    renderPopSubtree(d3, svg, laidOut, "#123456", null, [], noopCallbacks, getItemCountRange(nodes), {});

    const classOf = (id: string) => svg.select<SVGGElement>(`#group-${id}`).node()!.getAttribute("class");
    expect(classOf("arena-rock")).toContain("gtv-node--muted");
    expect(classOf("soft-rock")).not.toContain("gtv-node--muted");
    expect(classOf("pop-rock")).not.toContain("gtv-node--muted");
    expect(classOf("arena-rock")).not.toContain("gtv-node--dimmed");
    expect(svg.selectAll("path.gtv-link--muted").size()).toBe(1);
    const muted = svg.select<SVGPathElement>("path.gtv-link--muted").node()!;
    expect(muted.style.stroke).toMatch(/^rgb\((\d+), \1, \1\)$/);
    expect(muted.style.strokeOpacity).toBe("0.2");
  });

  it("keeps a muted node at the dimmed opacity class alongside --dimmed and mutes root labels", () => {
    const hierarchy = buildPopHierarchy(d3, nodes);
    const laidOut = computePopRadialLayout(d3, hierarchy, 0, 1000);
    const svg = createSvg();

    renderPopSubtree(d3, svg, laidOut, "#123456", null, [], noopCallbacks, getItemCountRange(nodes), {
      selectedNodeId: "soft-rock",
    });

    const arenaClass = svg.select<SVGGElement>("#group-arena-rock").node()!.getAttribute("class")!;
    expect(arenaClass).toContain("gtv-node--muted");
    expect(arenaClass).toContain("gtv-node--dimmed");

    renderRootLabels(svg, [
      { id: "a", name: "A", x: 0, y: 0, radius: 5, itemCount: 1, muted: true },
      { id: "b", name: "B", x: 50, y: 0, radius: 5, itemCount: 1 },
    ]);
    expect(svg.selectAll("g.gtv-root-label--muted").size()).toBe(1);
  });

  describe("label placement of muted nodes", () => {
    const labelHidden = (nodes: GenreTreeNode[], id: string, zoomScale = 0.3) => {
      const range = getItemCountRange(nodes);
      const svg = createSvg();
      renderPopSubtree(d3, svg, computePopRadialLayout(d3, buildPopHierarchy(d3, nodes), 90, 1000, 20), "#123456", null, [], noopCallbacks, range);
      hideCollidingLabels(d3, svg, range, zoomScale);
      const hidden = svg.select(`#group-${id} .gtv-node-label`).classed("gtv-node-label--hidden");
      document.body.innerHTML = "";
      return hidden;
    };
    const tree = (muted: boolean): GenreTreeNode[] => [
      { id: "reggae", parentId: null, name: "Reggae", itemCount: 1, muted },
      ...Array.from({ length: 5 }, (_, i) => ({
        id: `sub-${i}`,
        parentId: "reggae",
        name: `Alternative sub ${i}`,
        itemCount: i === 1 ? 100 : 0,
        muted: i === 1 ? false : muted,
      })),
      ...Array.from({ length: 20 }, (_, j) => ({
        id: `leaf-${j}`,
        parentId: `sub-${Math.floor(j / 4)}`,
        name: `Leaf ${j}`,
        itemCount: 0,
        muted,
      })),
    ];

    it("does not let muted dots hide a focused node's label", () => {
      expect(labelHidden(tree(false), "sub-1")).toBe(true);
      expect(labelHidden(tree(true), "sub-1")).toBe(false);
    });
  });

  describe("nodeLabelPlacementItem", () => {
    it("places a deep focused label before a shallow muted one that overlaps it", () => {
      const range = { min: 1, max: 1000 };
      const label = [{ x0: 0, y0: 0, x1: 50, y1: 10 }];
      const deepRank = calculateLabelRank(1, range, 13);
      const shallowRank = calculateLabelRank(1000, range, 1);
      expect(deepRank).toBeLessThan(shallowRank - 2);
      const placement = placeLabels([
        nodeLabelPlacementItem({ id: "deep", labels: label, dot: { x0: 900, y0: 900, x1: 901, y1: 901 }, rank: deepRank, muted: false }),
        nodeLabelPlacementItem({ id: "shallow", labels: label, dot: { x0: 800, y0: 800, x1: 801, y1: 801 }, rank: shallowRank, muted: true }),
      ]);
      expect(placement.get("deep")).toBe(0);
      expect(placement.get("shallow")).toBe(-1);
    });

    const base = { id: "n", labels: [{ x0: 0, y0: 0, x1: 10, y1: 4 }], dot: { x0: 0, y0: 0, x1: 2, y1: 2 }, rank: 0.4 };

    it("keeps a focused node's dot as an obstacle at the default tier", () => {
      expect(nodeLabelPlacementItem({ ...base, muted: false })).toEqual({
        id: "n",
        labels: base.labels,
        dot: base.dot,
        priority: 0.4,
      });
    });

    it("drops a muted node's dot and lowers its tier without altering its rank", () => {
      const item = nodeLabelPlacementItem({ ...base, muted: true });
      expect(item.dot).toBeUndefined();
      expect(item.tier).toBe(MUTED_LABEL_TIER);
      expect(item.priority).toBe(0.4);
    });
  });
});

describe("scene boundary anchoring", () => {
  const n = (id: string, scene?: "underground"): GenreTreeNode => ({ id, parentId: "r", name: id, itemCount: 1, scene });
  const kids = (nodes: GenreTreeNode[]) =>
    buildPopHierarchy(d3, [{ id: "r", parentId: null, name: "R", itemCount: 1 }, ...nodes]).children!;

  it("hasSceneBoundary is true only where adjacent children differ on underground", () => {
    expect(hasSceneBoundary(kids([n("a"), n("b")]))).toBe(false);
    expect(hasSceneBoundary(kids([n("a", "underground"), n("b", "underground")]))).toBe(false);
    expect(hasSceneBoundary(kids([n("a"), n("b", "underground")]))).toBe(true);
  });

  it("sceneBoundaryAnchor picks the boundary closest to the centre among several", () => {
    const children = kids([n("a"), n("b", "underground"), n("c"), n("d", "underground")]);
    const ranges = [
      { min: 0, max: 1 },
      { min: 2, max: 3 },
      { min: 4, max: 5 },
      { min: 6, max: 7 },
    ];
    expect(sceneBoundaryAnchor(children, (i) => ranges[i], 1.9)).toBe(1.5);
    expect(sceneBoundaryAnchor(children, (i) => ranges[i], 5.2)).toBe(5.5);
    expect(sceneBoundaryAnchor(kids([n("a"), n("b")]), (i) => ranges[i], 3)).toBe(3);
  });

  it("measureWedge ignores underground nodes unless anchoring is requested", () => {
    const make = () =>
      buildPopHierarchy(d3, [
        { id: "r", parentId: null, name: "R", itemCount: 1 },
        n("a", "underground"),
        n("b"),
        n("c"),
      ]);
    const plain = make();
    const anchored = make();
    measureWedge(d3, plain, () => 1000);
    measureWedge(d3, anchored, () => 1000, undefined, true);
    expect(plain.x).toBeCloseTo((plain.children![0].x! + plain.children![2].x!) / 2, 9);
    expect(anchored.x).not.toBeCloseTo(plain.x!, 6);
  });
});

describe("local label quota", () => {
  // One big genre sets the item count range, so the deep chain of empty genres ranks far below the gate.
  const deepBranch: GenreTreeNode[] = [
    { id: "root", parentId: null, name: "Root", itemCount: 1 },
    { id: "big", parentId: "root", name: "Big", itemCount: 100_000 },
    ...Array.from({ length: 6 }, (_, i) => ({
      id: `deep-${i + 1}`,
      parentId: i === 0 ? "root" : `deep-${i}`,
      name: `Deep ${i + 1}`,
      itemCount: 0,
    })),
  ];
  const namedDeepGenres = (zoomScale: number) => {
    const range = getItemCountRange(deepBranch);
    const svg = createSvg();
    renderPopSubtree(d3, svg, computePopRadialLayout(d3, buildPopHierarchy(d3, deepBranch), 0, 1000, 20), "#123456", null, [], noopCallbacks, range);
    const placed = labelPlacements(svg, range, zoomScale);
    document.body.innerHTML = "";
    return ["deep-4", "deep-5", "deep-6"].filter((id) => placed.get(id)?.hidden === false);
  };

  it("names a deep branch of small genres that has free space", () => {
    expect(namedDeepGenres(0.3)).not.toEqual([]);
  });

  it("adds nothing far zoomed out", () => {
    expect(namedDeepGenres(0.12)).toEqual([]);
  });

  const inputs = (nodes: { id: string; x: number; rank: number; muted?: boolean }[]) => ({
    nodes: nodes.map(({ id, x, rank, muted }) => ({
      element: document.createElementNS("http://www.w3.org/2000/svg", "g"),
      datum: { x, y: 0, data: { id, muted } } as unknown as Parameters<typeof locallyRankedIds>[0]["nodes"][number]["datum"],
      rank,
    })),
    locallyRankedByLevel: new Map<number, Set<string>>(),
  });

  it("keeps a nominee nominated when zooming in", () => {
    const crowd = inputs(Array.from({ length: 40 }, (_, i) => ({ id: `n-${i}`, x: i * 50, rank: (i * 17) % 40 })));
    const [far, middle, near] = [0.25, 0.5, 1].map((zoom) => locallyRankedIds(crowd, zoom));

    expect(far.size).toBeGreaterThan(0);
    for (const id of far) expect(middle).toContain(id);
    for (const id of middle) expect(near).toContain(id);
  });

  it("nominates non-muted genres before higher-ranked muted ones", () => {
    const cell = inputs([
      { id: "muted", x: 1, rank: 1, muted: true },
      { id: "a", x: 2, rank: -1 },
      { id: "b", x: 3, rank: -2 },
      { id: "c", x: 4, rank: -3 },
    ]);

    expect([...locallyRankedIds(cell, 1)].sort()).toEqual(["a", "b", "c"]);
  });
});

describe("createRadialLabelBoundsMeasurer", () => {
  // Pins the union of the chosen candidate boxes (in origin units) on main before the input split.
  it("returns the union of placed labels at each zoom and nothing for an empty origin", () => {
    const siblings: GenreTreeNode[] = [
      { id: "reggae", parentId: null, name: "Reggae", itemCount: 1 },
      ...Array.from({ length: 17 }, (_, i) => ({
        id: `sub-${i}`,
        parentId: "reggae",
        name: `Reggae Subgenre Number ${i}`,
        itemCount: i + 1,
        muted: i === 3,
      })),
    ];
    const range = getItemCountRange(siblings);
    const svg = createSvg();
    renderPopSubtree(d3, svg, computePopRadialLayout(d3, buildPopHierarchy(d3, siblings), 0, 1000, 6), "#123456", null, [], noopCallbacks, range);
    renderRootLabels(svg, [{ id: "reggae", name: "Reggae", x: 0, y: 0, radius: 20, itemCount: 1 }], range);
    const origin = svg.node()!;
    const expected = [
      { x0: -1321.9741901592308, y0: -735.6, x1: 1700.5019874828304, y1: 37.5 },
      { x0: -546.9563712620745, y0: -719.1, x1: 710.5019874828304, y1: 15 },
      { x0: -288.61709829635566, y0: -713.6, x1: 380.5019874828304, y1: 7.5 },
      { x0: -116.39091631920977, y0: -709.9333333333334, x1: 160.50198748283037, y1: 2.5 },
    ];
    const measure = createRadialLabelBoundsMeasurer(d3, origin, range);
    [0.2, 0.5, 1, 3].forEach((scale, i) => {
      const bounds = measure(scale);
      expect(bounds!.x0).toBeCloseTo(expected[i].x0, 6);
      expect(bounds!.y0).toBeCloseTo(expected[i].y0, 6);
      expect(bounds!.x1).toBeCloseTo(expected[i].x1, 6);
      expect(bounds!.y1).toBeCloseTo(expected[i].y1, 6);
    });
    expect(createRadialLabelBoundsMeasurer(d3, createSvg().node()!, range)(1)).toBeUndefined();
  });

  it("reads the label owners once for all scales of a fit", () => {
    const siblings: GenreTreeNode[] = [
      { id: "reggae", parentId: null, name: "Reggae", itemCount: 1 },
      { id: "dub", parentId: "reggae", name: "Dub", itemCount: 2 },
    ];
    const range = getItemCountRange(siblings);
    const svg = createSvg();
    renderPopSubtree(d3, svg, computePopRadialLayout(d3, buildPopHierarchy(d3, siblings), 0, 1000, 6), "#123456", null, [], noopCallbacks, range);
    const origin = svg.node()!;
    const query = vi.spyOn(origin, "querySelectorAll");
    const measure = createRadialLabelBoundsMeasurer(d3, origin, range);
    const readsForCreate = query.mock.calls.length;
    expect(readsForCreate).toBeGreaterThan(0);
    [0.2, 0.5, 1, 3].forEach((scale) => measure(scale));
    expect(query.mock.calls.length).toBe(readsForCreate);
  });
});

describe("collapsed root label", () => {
  it("sits two thirds of the way from the Pop circle out to the Core circle", () => {
    expect(collapsedRootLabelRadius(10, 40)).toBeCloseTo(30);
  });

  it("builds a middle-anchored candidate whose box is centered on the origin", () => {
    const { x, y, anchor, box } = centeredRootLabelCandidate("World", 12);
    expect(anchor).toBe("middle");
    expect(x).toBeCloseTo(0);
    expect(box.x0).toBeCloseTo(-box.x1);
    expect(box.y0).toBeCloseTo(-box.y1);
    expect(y).toBeCloseTo(0);
  });
});
