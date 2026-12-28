import { afterEach, describe, expect, it, vi } from "vitest";
import { createPortal } from "react-dom";
import type { ReactElement } from "react";

// Pass-through spy: counts the label overlay's collision passes without changing them.
vi.mock("../pop-core-radial-layout", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../pop-core-radial-layout")>();
  return { ...actual, hideCollidingLabels: vi.fn(actual.hideCollidingLabels) };
});

vi.mock("../defer-click", () => ({
  createDeferredClick: () => ({
    schedule: (action: () => void) => action(),
    cancel: () => {},
    doubleClick: (onDouble: () => void) => onDouble(),
  }),
}));
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { GenreTreeWheelRadialPopCore } from "../GenreTreeWheelRadialPopCore";
import * as d3 from "d3";
import {
  buildPopHierarchy,
  calculateMainstreamPopOuterCircleRadius,
  hideCollidingLabels,
  calculatePopSubtreeRadialExtent,
  getRadialPointOnCircle,
  POP_SUBTREE_OUTER_MARGIN,
  POP_WEDGE_SPAN_DEGREES,
} from "../pop-core-radial-layout";
import { buildTreeHierarchyStructure } from "../NodeHelper";
import { MUTED_SECTOR_FILL, REGION_LABEL_TARGET_PX, NODE_DOT_MAX_RADIUS, NODE_DOT_MIN_RADIUS, NODE_LAYOUT_SLOT_RADIUS, LOW_DENSITY_DOT_MAX_RADIUS, POP_TREE_DEPTH_RADIAL_SPACING } from "../constants";
import type { GenreTreeNode } from "../types";
import { stubBackdropLayout } from "./backdrop-test-utils";
import { linkPathEndpoints } from "./link-path-test-utils";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const CENTER_NODE: GenreTreeNode = {
  id: "pop",
  parentId: null,
  name: "Mainstream Pop",
  itemCount: 10,
};

// 3 ring roots (root-a, root-b, root-c) with node counts 5, 2, 2 respectively (root-a's core+pop
// subtree is bigger), so computeRadialLayout's proportional spacing gives root-a a wider arc than
// root-b/root-c. root-a is clicked by default and lands at 90 (right): a=90, b=230, c=310.
const NODES_WITH_POP: GenreTreeNode[] = [
  CENTER_NODE,
  { id: "root-a", parentId: null, name: "Rock", itemCount: 5 },
  { id: "a-core", parentId: "root-a", name: "Punk", itemCount: 3 },
  { id: "a-core-child", parentId: "a-core", name: "Hardcore", itemCount: 1 },
  { id: "a-pop", parentId: "root-a", name: "Pop Rock", itemCount: 2, side: "pop" },
  { id: "a-pop-child", parentId: "a-pop", name: "Soft Rock", itemCount: 1 },
  { id: "root-b", parentId: null, name: "Electronic", itemCount: 0 },
  { id: "b-child", parentId: "root-b", name: "Techno", itemCount: 0 },
  { id: "root-c", parentId: null, name: "Jazz", itemCount: 0 },
  { id: "c-child", parentId: "root-c", name: "Bebop", itemCount: 0 },
];

function chipFor(container: HTMLElement, name: string) {
  return Array.from(container.querySelectorAll(".gtv-wheel-chip")).find((el) =>
    el.getAttribute("aria-label") === name || el.textContent?.startsWith(name),
  ) as HTMLButtonElement;
}

function coreSectorForRoot(container: HTMLElement, rootId: string) {
  return container.querySelector(`.gtv-wheel-core-sector[data-gtv-root-id="${rootId}"]`) as SVGGElement | null;
}

function popSectorForRoot(container: HTMLElement, rootId: string) {
  return container.querySelector(`.gtv-wheel-pop-sector[data-gtv-root-id="${rootId}"]`) as SVGGElement | null;
}

function getWheelRadius(container: HTMLElement) {
  const wheelContainer = container.querySelector(".gtv-wheel-container") as HTMLElement;
  return parseFloat(wheelContainer.style.getPropertyValue("--gtv-wheel-radius"));
}

function getSvgCanvasRadius(container: HTMLElement) {
  const svg = container.querySelector(".gtv-wheel-pop-layer") as SVGSVGElement;
  return Number(svg.getAttribute("width")) / 2;
}

// jsdom's getBoundingClientRect() always returns all-zero rects, which isn't enough to exercise
// fit-to-frame's actual scale computation — this fakes real rects for specific elements, keyed by
// identity/class.
const makeRect = (left: number, top: number, width: number, height: number): DOMRect => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
  width,
  height,
  x: left,
  y: top,
  toJSON: () => ({}),
});

function nodeCoords(container: HTMLElement, id: string) {
  const dot = container.querySelector(`#group-${id}`)!.querySelector("circle")!;
  return [Number(dot.getAttribute("cx")), Number(dot.getAttribute("cy"))] as const;
}

describe("GenreTreeWheelRadialPopCore", () => {
  it("renders the 'Mainstream Pop' root interactively at the wheel's center, styled as a chip, excluded from the ring", () => {
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);

    const centerNode = container.querySelector(".gtv-wheel-center-node") as HTMLElement;
    expect(centerNode.querySelector(".gtv-wheel-chip")).toBeTruthy();
    expect(centerNode.querySelector(".gtv-wheel-chip")?.getAttribute("aria-label")).toBe("Mainstream Pop");
    // The double-tap pairing keys a tap by this attribute, so the chip must match the center's label and dot.
    expect(centerNode.querySelector(".gtv-wheel-chip")?.getAttribute("data-gtv-node-id")).toBe("pop");
    expect(chipFor(container, "Rock").closest(".gtv-wheel-center-node")).toBeNull();
  });

  it("mutes the center chip, a ring chip and their labels when those roots are muted", () => {
    const nodes = NODES_WITH_POP.map((n) => (n.id === "root-a" || n.id === CENTER_NODE.id ? { ...n, muted: true } : n));
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={nodes} />);

    expect(chipFor(container, "Rock").className).toContain("gtv-wheel-chip--muted");
    expect(chipFor(container, "Jazz").className).not.toContain("gtv-wheel-chip--muted");
    expect(container.querySelector(".gtv-wheel-center-node .gtv-wheel-chip")!.className).toContain("gtv-wheel-chip--muted");
    expect(container.querySelectorAll(".gtv-root-label--muted").length).toBe(2);
  });

  it("fires onNodeHover on pointerenter of a ring chip and of core, pop and center subtree nodes", () => {
    const onNodeHover = vi.fn();
    const { container } = render(
      <GenreTreeWheelRadialPopCore
        nodes={[...NODES_WITH_POP, { id: "pop-child", parentId: "pop", name: "Radio Hits", itemCount: 1 }]}
        onNodeHover={onNodeHover}
      />,
    );
    fireEvent.pointerEnter(chipFor(container, "Electronic"));
    for (const id of ["a-core-child", "a-pop-child", "pop-child"]) {
      fireEvent.pointerEnter(container.querySelector(`#group-${id}`)!);
    }
    expect(onNodeHover.mock.calls.map(([node]) => node.id)).toEqual(["root-b", "a-core-child", "a-pop-child", "pop-child"]);
  });

  it("throws when nodes has no root named 'Mainstream Pop'", () => {
    const nodesWithoutCenter = NODES_WITH_POP.filter((node) => node.id !== "pop");
    expect(() => render(<GenreTreeWheelRadialPopCore nodes={nodesWithoutCenter} />)).toThrow(
      /requires a root node named "Mainstream Pop"/,
    );
  });

  it("mounts the center node's own subtree on first render, with no sub-genres toggle", () => {
    const nodesWithCenterChildren: GenreTreeNode[] = [
      ...NODES_WITH_POP,
      { id: "pop-child", parentId: "pop", name: "Radio Hits", itemCount: 1 },
      { id: "pop-grandchild", parentId: "pop-child", name: "Top 40", itemCount: 1 },
    ];
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={nodesWithCenterChildren} />);

    expect(container.querySelector('[aria-label*="sub-genres"]')).toBeFalsy();
    expect(container.querySelector(".gtv-wheel-center-sector")).toBeTruthy();
    expect(container.querySelector("#group-pop-child")).toBeTruthy();
    expect(container.querySelector("#group-pop-grandchild")).toBeTruthy();
    // The center node's own dedicated chip renders it, so its own subtree layer must not draw a
    // second card for it.
    expect(container.querySelector(".gtv-wheel-center-sector #group-pop")).toBeFalsy();
  });

  // jsdom has no layout, so the fit leaves the view unchanged and this does not tell the pre-fit replay
  // apart; it guards one collision pass per commit. The placement saving is measured on device (#554).
  it("runs one screen-label collision pass per commit", () => {
    vi.mocked(hideCollidingLabels).mockClear();
    render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);
    expect(hideCollidingLabels).toHaveBeenCalledTimes(1);
  });

  it("places the screen labels once, at the view the mount fit settles on, not at the pre-fit view", () => {
    // The hold defers the first placement until the fit has run. Stubbed rects make the mount fit
    // shrink the view, so a placement at the pre-fit scale would be a visible k != fitted k.
    const rectFor = (el: Element) => {
      if (el.matches(".gtv-wheel-container")) return makeRect(0, 0, 800, 600);
      if (el.matches(".gtv-wheel-circle")) return makeRect(300, 200, 200, 200);
      if (el.matches(".gtv-wheel-pop-layer > g")) return makeRect(0, 0, 2000, 2000);
      return makeRect(0, 0, 0, 0);
    };
    const rectSpy = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return rectFor(this);
    });
    vi.mocked(hideCollidingLabels).mockClear();
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);
    rectSpy.mockRestore();

    const transformDiv = (container.querySelector(".gtv-wheel-stage") as HTMLElement).parentElement as HTMLElement;
    const fittedScale = Number(transformDiv.style.transform.match(/scale\(([^)]+)\)/)?.[1]);
    expect(fittedScale).toBeLessThan(0.5);

    const calls = vi.mocked(hideCollidingLabels).mock.calls;
    expect(calls).toHaveLength(1);
    expect(calls[0][3]).toBeCloseTo(fittedScale, 6);
  });

  // Ring roots without any pop branch, so popReachRequiredRadius drops out and only chip clearance
  // and the mainstream circle's overlap compete for coreRootCircleRadius.
  const NO_POP_NODES = NODES_WITH_POP.filter((node) => node.id !== "a-pop" && node.id !== "a-pop-child");
  const centerChain = (depth: number): GenreTreeNode[] =>
    Array.from({ length: depth }, (_, i) => ({
      id: `pop-${i}`,
      parentId: i === 0 ? "pop" : `pop-${i - 1}`,
      name: `Center ${i}`,
      itemCount: 1,
    }));
  const mainstreamRadiusFor = (nodes: GenreTreeNode[]) =>
    calculateMainstreamPopOuterCircleRadius(
      buildTreeHierarchyStructure(
        d3,
        nodes.filter((node) => node.id === "pop" || node.id.startsWith("pop-")),
      ),
      0,
      POP_TREE_DEPTH_RADIAL_SPACING,
    );

  it("leaves the wheel's outer circle unchanged when a shallow center subtree doesn't overlap the ring roots' chip clearance", () => {
    const manyRoots = [
      ...NO_POP_NODES,
      ...Array.from({ length: 60 }, (_, i) => [
        { id: `extra-root-${i}`, parentId: null, name: `Extra ${i}`, itemCount: 1000 } satisfies GenreTreeNode,
        { id: `extra-root-${i}-child`, parentId: `extra-root-${i}`, name: `Extra ${i} Child`, itemCount: 0 } satisfies GenreTreeNode,
      ]).flat(),
    ];
    const withCenterSubtree = [...manyRoots, ...centerChain(1)];
    const withoutRadius = getWheelRadius(render(<GenreTreeWheelRadialPopCore nodes={manyRoots} />).container);
    const withRadius = getWheelRadius(render(<GenreTreeWheelRadialPopCore nodes={withCenterSubtree} />).container);

    expect(withRadius).toBeGreaterThan(
      mainstreamRadiusFor(withCenterSubtree) + NODE_DOT_MAX_RADIUS + POP_SUBTREE_OUTER_MARGIN,
    );
    // solveRingRadius resolves to within 1px.
    expect(Math.abs(withRadius - withoutRadius)).toBeLessThanOrEqual(1);
  });

  it("positions pop/core node and root groups on their children, with no group transform to repaint", () => {
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);

    const groups = container.querySelectorAll("g.node, g.gtv-root-label");
    expect(groups.length).toBeGreaterThan(0);
    for (const group of Array.from(groups)) expect(group.hasAttribute("transform")).toBe(false);
  });

  it("keeps wheel radius and node positions identical when only the size metric (itemCount) changes", () => {
    const rescaled = NODES_WITH_POP.map((node, i) => ({ ...node, itemCount: node.itemCount * 7 + (i % 3) * 50 + 1 }));
    const a = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />).container;
    const b = render(<GenreTreeWheelRadialPopCore nodes={rescaled} />).container;

    expect(getWheelRadius(b)).toBe(getWheelRadius(a));
    const popIds = NODES_WITH_POP.filter((node) => node.id.startsWith("a-pop")).map((node) => node.id);
    for (const id of popIds) expect(nodeCoords(b, id)).toEqual(nodeCoords(a, id));
  });

  it("grows the wheel's outer circle only by the overlap when a deep center subtree reaches past chip clearance", () => {
    const deepCenterNodes = [...NO_POP_NODES, ...centerChain(6)];
    const mainstreamRadius = mainstreamRadiusFor(deepCenterNodes);
    const chipClearanceRadius = getWheelRadius(render(<GenreTreeWheelRadialPopCore nodes={NO_POP_NODES} />).container);
    const radius = getWheelRadius(render(<GenreTreeWheelRadialPopCore nodes={deepCenterNodes} />).container);

    expect(radius).toBeGreaterThan(chipClearanceRadius);
    expect(radius).toBeCloseTo(mainstreamRadius + LOW_DENSITY_DOT_MAX_RADIUS + POP_SUBTREE_OUTER_MARGIN, 6);
    expect(radius).toBeLessThan(chipClearanceRadius + mainstreamRadius);
  });

  it("pins the deepest pop node just outside the collapsed mainstream circle, sizing the wheel off that gap", () => {
    const deepPopNodes: GenreTreeNode[] = [
      ...NODES_WITH_POP,
      { id: "a-pop-grandchild", parentId: "a-pop-child", name: "Yacht Rock", itemCount: 1 },
      { id: "a-pop-great-grandchild", parentId: "a-pop-grandchild", name: "Smooth Jazz Pop", itemCount: 1 },
    ];
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={deepPopNodes} />);

    const mainstreamRadius = LOW_DENSITY_DOT_MAX_RADIUS;
    const popHierarchy = buildPopHierarchy(
      d3,
      deepPopNodes.filter((node) => node.id.startsWith("a-pop")),
    );
    const expectedExtent = calculatePopSubtreeRadialExtent(popHierarchy, 0);
    const coreRootCircleRadius = getWheelRadius(container);

    expect(coreRootCircleRadius).toBeCloseTo(mainstreamRadius + expectedExtent, 6);

    const [x, y] = nodeCoords(container, "a-pop-great-grandchild");
    expect(Math.hypot(x, y)).toBeCloseTo(
      coreRootCircleRadius - (1 + popHierarchy.height) * POP_TREE_DEPTH_RADIAL_SPACING,
      6,
    );
  });

  it("pins the deepest pop node just outside the mainstream circle once it's expanded to fit the center subtree", () => {
    const deepPopAndCenterNodes: GenreTreeNode[] = [
      ...NODES_WITH_POP,
      { id: "a-pop-grandchild", parentId: "a-pop-child", name: "Yacht Rock", itemCount: 1 },
      { id: "a-pop-great-grandchild", parentId: "a-pop-grandchild", name: "Smooth Jazz Pop", itemCount: 1 },
      { id: "pop-child", parentId: "pop", name: "Radio Hits", itemCount: 1 },
      { id: "pop-grandchild", parentId: "pop-child", name: "Top 40", itemCount: 1 },
    ];
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={deepPopAndCenterNodes} />);

    const centerSubtreeHierarchy = buildTreeHierarchyStructure(
      d3,
      deepPopAndCenterNodes.filter((node) => node.id === "pop" || node.id.startsWith("pop-")),
    );
    const mainstreamRadius = calculateMainstreamPopOuterCircleRadius(
      centerSubtreeHierarchy,
      0,
      POP_TREE_DEPTH_RADIAL_SPACING,
    );
    const popHierarchy = buildPopHierarchy(
      d3,
      deepPopAndCenterNodes.filter((node) => node.id.startsWith("a-pop")),
    );
    const expectedExtent = calculatePopSubtreeRadialExtent(popHierarchy, 0);
    const coreRootCircleRadius = getWheelRadius(container);

    expect(coreRootCircleRadius).toBeCloseTo(mainstreamRadius + expectedExtent, 6);

    const [x, y] = nodeCoords(container, "a-pop-great-grandchild");
    expect(Math.hypot(x, y)).toBeCloseTo(
      coreRootCircleRadius - (1 + popHierarchy.height) * POP_TREE_DEPTH_RADIAL_SPACING,
      6,
    );
  });

  it("keeps the center subtree strictly inside the mainstream circle when expanded, instead of past the outer wheel", () => {
    // Regression test for the bug where the center subtree was laid out outward from
    // coreRootCircleRadius (the outer wheel's own circle) instead of from the true center, pushing
    // it past the outer circle entirely rather than nesting it inside the mainstream circle where
    // the ring roots' pop branches expect to find it.
    const deepCenterNodes: GenreTreeNode[] = [
      ...NODES_WITH_POP,
      { id: "pop-child", parentId: "pop", name: "Radio Hits", itemCount: 1 },
      { id: "pop-grandchild", parentId: "pop-child", name: "Top 40", itemCount: 1 },
    ];
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={deepCenterNodes} />);

    const centerSubtreeHierarchy = buildTreeHierarchyStructure(
      d3,
      deepCenterNodes.filter((node) => node.id === "pop" || node.id.startsWith("pop-")),
    );
    const mainstreamRadius = calculateMainstreamPopOuterCircleRadius(
      centerSubtreeHierarchy,
      0,
      POP_TREE_DEPTH_RADIAL_SPACING,
    );
    const coreRootCircleRadius = getWheelRadius(container);

    const middleCircle = container.querySelector(".gtv-wheel-middle-circle") as HTMLElement;
    expect(parseFloat(middleCircle.style.getPropertyValue("--gtv-wheel-middle-radius"))).toBeCloseTo(
      mainstreamRadius,
      6,
    );

    const [childX, childY] = nodeCoords(container, "pop-child");
    expect(Math.hypot(childX, childY)).toBeCloseTo(POP_TREE_DEPTH_RADIAL_SPACING, 6);

    const [grandchildX, grandchildY] = nodeCoords(container, "pop-grandchild");
    expect(Math.hypot(grandchildX, grandchildY)).toBeCloseTo(2 * POP_TREE_DEPTH_RADIAL_SPACING, 6);
    expect(Math.hypot(grandchildX, grandchildY)).toBeLessThan(mainstreamRadius);
    expect(Math.hypot(grandchildX, grandchildY)).toBeLessThan(coreRootCircleRadius);
  });

  it("keeps the pop branch's own root glued a fixed distance inside coreRootCircleRadius even when chip clearance (many ring roots), not pop reach, is what sizes the wheel", () => {
    // Enough extra roots (each with a core child, no pop) that chip-clearance angular spacing —
    // not the shallow pop branch on root-a — is what drives coreRootCircleRadius. Regression test
    // for the bug where the pop branch's own root was pinned a fixed distance outward from the
    // mainstream circle instead, so inflating coreRootCircleRadius for unrelated reasons (here,
    // chip clearance) left it stranded partway to the ring roots' circle instead of glued to it.
    const manyRootsNodes: GenreTreeNode[] = [
      ...NODES_WITH_POP,
      ...Array.from({ length: 150 }, (_, i) => [
        { id: `extra-root-${i}`, parentId: null, name: `Extra ${i}`, itemCount: 1000 } satisfies GenreTreeNode,
        {
          id: `extra-root-${i}-child`,
          parentId: `extra-root-${i}`,
          name: `Extra ${i} Child`,
          itemCount: 0,
        } satisfies GenreTreeNode,
      ]).flat(),
    ];
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={manyRootsNodes} />);

    const mainstreamRadius = NODE_LAYOUT_SLOT_RADIUS;
    const popHierarchy = buildPopHierarchy(
      d3,
      manyRootsNodes.filter((node) => node.id.startsWith("a-pop")),
    );
    const expectedExtent = calculatePopSubtreeRadialExtent(popHierarchy, 0);
    const coreRootCircleRadius = getWheelRadius(container);

    // Confirms chip clearance, not pop reach, is the binding constraint here — otherwise this
    // test wouldn't exercise the regression at all.
    expect(coreRootCircleRadius).toBeGreaterThan(mainstreamRadius + expectedExtent);

    const [x, y] = nodeCoords(container, "a-pop-child");
    expect(Math.hypot(x, y)).toBeCloseTo(coreRootCircleRadius - 2 * POP_TREE_DEPTH_RADIAL_SPACING, 6);
  });

  it("grows the svg canvas, not the visual outer circle or ring root chip radius, to fit a deep core branch", () => {
    // Regression test: a deep core branch used to inflate coreRootCircleRadius itself (dragging
    // the visual outer circle and every ring root chip outward with it, reopening the pop-side
    // gap this whole fix chain exists to close). It must instead only grow the svg's own canvas
    // (--gtv-wheel-svg-radius), which core branches render past coreRootCircleRadius into.
    const deepCoreNodes: GenreTreeNode[] = [
      ...NODES_WITH_POP,
      { id: "a-core-grandchild", parentId: "a-core-child", name: "Crust Punk", itemCount: 1 },
      { id: "a-core-great-grandchild", parentId: "a-core-grandchild", name: "D-beat", itemCount: 1 },
      { id: "a-core-great-great-grandchild", parentId: "a-core-great-grandchild", name: "Grindcore", itemCount: 1 },
    ];
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={deepCoreNodes} />);

    const wheelRadius = getWheelRadius(container);
    const svgCanvasRadius = getSvgCanvasRadius(container);

    // The deepest core node reaches out past the visual outer circle / ring root chip radius...
    const [x, y] = nodeCoords(container, "a-core-great-great-grandchild");
    expect(Math.hypot(x, y)).toBeGreaterThan(wheelRadius);
    // ...but the svg canvas itself is big enough to actually hold it, not clip it.
    expect(svgCanvasRadius).toBeGreaterThan(wheelRadius);
    expect(Math.hypot(x, y)).toBeLessThanOrEqual(svgCanvasRadius);
  });

  it("leaves the wheel's sizing unaffected by the mainstream circle when no root has a pop branch", () => {
    const noPopNodes: GenreTreeNode[] = NODES_WITH_POP.filter((node) => node.id !== "a-pop" && node.id !== "a-pop-child");
    const withPopContainer = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />).container;
    const withoutPopRadius = (() => {
      const { container } = render(<GenreTreeWheelRadialPopCore nodes={noPopNodes} />);
      return getWheelRadius(container);
    })();

    // Removing the only pop branch must not grow the wheel to clear a mainstream circle that no
    // longer has anything reaching toward it — it should be no larger than with the pop branch.
    expect(withoutPopRadius).toBeLessThanOrEqual(getWheelRadius(withPopContainer));
  });

  it("renders no center subtree when the 'Mainstream Pop' root has no children", () => {
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);
    expect(container.querySelector(".gtv-wheel-center-sector")).toBeFalsy();
    expect(container.querySelector(".gtv-wheel-chip--center.gtv-wheel-chip--circle")).toBeTruthy();
  });

  describe("with the backdrop measured", () => {
    stubBackdropLayout();

    it("draws an underground-scene node and its descendants darker than their commercial sibling, at the same depth", () => {
      const nodes: GenreTreeNode[] = [
        ...NODES_WITH_POP,
        { id: "a-edm", parentId: "root-a", name: "EDM", itemCount: 1, scene: "commercial" },
        { id: "a-ug", parentId: "root-a", name: "Underground", itemCount: 1, scene: "underground" },
        { id: "a-edm-child", parentId: "a-edm", name: "House", itemCount: 1 },
        { id: "a-ug-child", parentId: "a-ug", name: "Dub", itemCount: 1 },
      ];
      const { container } = render(<GenreTreeWheelRadialPopCore nodes={nodes} />);
      const dotFill = (id: string) => container.querySelector(`#group-${id} .gtv-node-dot`)!.getAttribute("fill");
      const radius = (id: string) => Math.hypot(...nodeCoords(container, id));

      expect(dotFill("a-ug")).not.toBe(dotFill("a-edm"));
      expect(dotFill("a-ug-child")).not.toBe(dotFill("a-edm-child"));
      expect(radius("a-ug")).toBeCloseTo(radius("a-edm"));
      expect(container.querySelector(".gtv-wheel-scene-band")).toBeNull();

      const sectors = container.querySelectorAll(".gtv-wheel-backdrop .gtv-wheel-scene-sector");
      expect(sectors).toHaveLength(1);
    });
  });

  describe("root chip on the scene boundary", () => {
    stubBackdropLayout();
    const angleOfNode = (container: HTMLElement, id: string) => {
      const [x, y] = nodeCoords(container, id);
      return (Math.atan2(x, -y) * 180) / Math.PI;
    };
    const chipAngle = (container: HTMLElement) =>
      parseFloat(
        (chipFor(container, "Rock").closest(".gtv-wheel-slot") as HTMLElement).style.getPropertyValue("--gtv-chip-angle"),
      );
    const UG: GenreTreeNode[] = [
      ...NODES_WITH_POP,
      { id: "a-ug", parentId: "a-core", name: "Underground", itemCount: 1, scene: "underground" },
    ];

    it("moves the chip onto the boundary parent, off the sector centre", () => {
      const withScene = render(<GenreTreeWheelRadialPopCore nodes={UG} />).container;
      expect(chipAngle(withScene)).toBeCloseTo(angleOfNode(withScene, "a-core"), 3);
      cleanup();
      const plain = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />).container;
      expect(chipAngle(plain)).toBeCloseTo(90, 3);
    });
  });

  describe("backdrop", () => {
    stubBackdropLayout();
    const UNDERGROUND_NODES: GenreTreeNode[] = [
      ...NODES_WITH_POP,
      { id: "a-ug", parentId: "root-a", name: "Underground", itemCount: 1, scene: "underground" },
    ];

    it("draws the underground ring in the backdrop, not the D3-rendered node svg", () => {
      const { container } = render(<GenreTreeWheelRadialPopCore nodes={UNDERGROUND_NODES} />);
      const backdrop = container.querySelector(".gtv-wheel-backdrop")!;
      const arc = backdrop.querySelector(".gtv-wheel-scene-sector");
      expect(arc).not.toBeNull();
      expect(container.querySelectorAll(".gtv-wheel-scene-sector")).toHaveLength(1);
      expect(Number(arc!.getAttribute("data-end-angle"))).toBeGreaterThan(Number(arc!.getAttribute("data-start-angle")));
    });

    it("still draws the underground ring when there is a single root", () => {
      const nodes: GenreTreeNode[] = [
        CENTER_NODE,
        { id: "root-a", parentId: null, name: "Root A", itemCount: 2 },
        { id: "a-ug", parentId: "root-a", name: "Underground", itemCount: 1, scene: "underground" },
      ];
      const { container } = render(<GenreTreeWheelRadialPopCore nodes={nodes} />);
      expect(container.querySelectorAll(".gtv-wheel-scene-sector")).toHaveLength(1);
      expect(container.querySelector(".gtv-wheel-backdrop-sector")!.getAttribute("fill")).toBe("transparent");
    });

    it("gives a muted root's underground ring the same grey as its sector", () => {
      const nodes = UNDERGROUND_NODES.map((node) =>
        node.id === "root-a" || node.id === "a-ug" ? { ...node, muted: true } : node,
      );
      const { container } = render(<GenreTreeWheelRadialPopCore nodes={nodes} />);
      const ring = container.querySelector(".gtv-wheel-scene-sector")!;
      expect(ring.getAttribute("fill")).toBe(MUTED_SECTOR_FILL);
      const sectorFills = Array.from(container.querySelectorAll(".gtv-wheel-backdrop-sector")).map((el) => el.getAttribute("fill"));
      expect(sectorFills[0]).toBe(MUTED_SECTOR_FILL);
    });

    it("fills every zone of every muted root with the same grey", () => {
      const nodes = UNDERGROUND_NODES.map((node) => ({ ...node, muted: true }));
      const { container } = render(<GenreTreeWheelRadialPopCore nodes={nodes} />);
      const fills = Array.from(container.querySelectorAll(".gtv-wheel-backdrop-sector, .gtv-wheel-scene-sector")).map((el) =>
        el.getAttribute("fill"),
      );
      expect(fills.length).toBeGreaterThan(2);
      expect(new Set(fills)).toEqual(new Set([MUTED_SECTOR_FILL]));
    });

    it("keeps the same ring element when the viewport grows instead of re-mounting it", () => {
      const { container, rerender } = render(<GenreTreeWheelRadialPopCore nodes={UNDERGROUND_NODES} />);
      const arc = container.querySelector(".gtv-wheel-scene-sector");
      rerender(<GenreTreeWheelRadialPopCore nodes={UNDERGROUND_NODES} />);
      expect(container.querySelector(".gtv-wheel-scene-sector")).toBe(arc);
    });
  });

  it("draws no underground background slice when no node is underground", () => {
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);
    expect(container.querySelector(".gtv-wheel-scene-sector")).toBeNull();
  });

  it("develops every root's core branch and renders its pop branch inside the wheel's own circle", () => {
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);

    const rootASector = coreSectorForRoot(container, "root-a")!;
    expect(rootASector.querySelector("#group-a-core-child")).toBeTruthy();
    expect(rootASector.querySelector("#group-a-pop-child")).toBeFalsy();

    expect(popSectorForRoot(container, "root-a")).toBeTruthy();
    expect(popSectorForRoot(container, "root-a")?.querySelector("#group-a-pop")).toBeTruthy();
  });

  it("draws a link from the root's own position out to its depth-1 child, for both its core and pop branches", () => {
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);

    const wheelRadius = getWheelRadius(container);
    // root-a is the default top root, landing at 90deg (LANDING_ANGLE).
    const { x: rootX, y: rootY } = getRadialPointOnCircle(90, wheelRadius);

    const endpointsMatch = (d: string, targetX: number, targetY: number) => {
      const { start, end } = linkPathEndpoints(d);
      // d3 path strings keep 3 decimals.
      return (
        Math.abs(start[0] - rootX) < 1e-3 &&
        Math.abs(start[1] - rootY) < 1e-3 &&
        Math.abs(end[0] - targetX) < 1e-3 &&
        Math.abs(end[1] - targetY) < 1e-3
      );
    };

    const [coreChildX, coreChildY] = nodeCoords(container, "a-core");
    const coreLinks = container.querySelectorAll("path.gtv-link");
    expect(
      Array.from(coreLinks).some((link) => endpointsMatch(link.getAttribute("d")!, coreChildX, coreChildY)),
    ).toBe(true);

    const [popChildX, popChildY] = nodeCoords(container, "a-pop");
    const popLinks = container.querySelectorAll("path.gtv-link");
    expect(
      Array.from(popLinks).some((link) => endpointsMatch(link.getAttribute("d")!, popChildX, popChildY)),
    ).toBe(true);
  });

  it("draws every link beneath every node, so no branch's links cover another branch's labels", () => {
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);
    const links = Array.from(container.querySelectorAll("path.gtv-link"));
    const firstNode = container.querySelector("g.node")!;
    expect(links.length).toBeGreaterThan(0);
    expect(
      links.every((link) => link.compareDocumentPosition(firstNode) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
  });

  it("skips a root that has no children, mounting no core sector for it", () => {
    const nodesWithChildlessRoot: GenreTreeNode[] = [
      ...NODES_WITH_POP,
      { id: "root-d", parentId: null, name: "Folk", itemCount: 0 },
    ];
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={nodesWithChildlessRoot} />);

    expect(container.querySelectorAll(".gtv-wheel-core-sector").length).toBe(3);
    const svg = container.querySelector(".gtv-wheel-stage svg:not(.gtv-wheel-backdrop)") as SVGSVGElement;
    expect(svg.querySelector("#group-root-d")).toBeFalsy();
  });

  it("omits the pop sector for a root that has no pop branch", () => {
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);

    for (const rootId of ["root-b", "root-c"]) {
      expect(popSectorForRoot(container, rootId)).toBeFalsy();
    }
  });

  it("fires onRootSelect on mount with the default root and again on click", () => {
    const onRootSelect = vi.fn();
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} onRootSelect={onRootSelect} />);
    expect(onRootSelect).toHaveBeenCalledWith("root-a");

    fireEvent.click(chipFor(container, "Jazz"));
    expect(onRootSelect).toHaveBeenLastCalledWith("root-c");
  });

  it("gives the selected root and center chips an accent border proportional to their size", () => {
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);
    const jazz = chipFor(container, "Jazz");
    expect(jazz.style.borderColor).toBe("");

    fireEvent.click(jazz);
    expect(jazz.style.borderColor).not.toBe("");
    expect(parseFloat(jazz.style.borderWidth)).toBeCloseTo((parseFloat(jazz.style.width) / 2) * 0.2);

    const center = container.querySelector(".gtv-wheel-chip--center") as HTMLButtonElement;
    fireEvent.click(center);
    expect(parseFloat(center.style.borderWidth)).toBeCloseTo((parseFloat(center.style.width) / 2) * 0.2);
    expect(jazz.style.borderColor).toBe("");
  });

  it("fires onNodeClick with the root node's data when its chip is clicked", () => {
    const onNodeClick = vi.fn();
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} onNodeClick={onNodeClick} />);

    fireEvent.click(chipFor(container, "Jazz"));

    expect(onNodeClick).toHaveBeenCalledTimes(1);
    expect(onNodeClick.mock.calls[0][0]).toEqual(expect.objectContaining({ id: "root-c" }));
  });

  it("does not fire onNodeClick on its chip while a reparent is in progress", () => {
    const onNodeClick = vi.fn();
    const { container } = render(
      <GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} reparentingNodeId="root-c" onNodeClick={onNodeClick} />,
    );

    fireEvent.click(chipFor(container, "Jazz"));

    expect(onNodeClick).not.toHaveBeenCalled();
  });

  it("fires onNodeClick with a pop-hierarchy node's data when its body is clicked", () => {
    const onNodeClick = vi.fn();
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} onNodeClick={onNodeClick} />);

    const popGroup = popSectorForRoot(container, "root-a")?.querySelector("#group-a-pop") as SVGGElement;
    fireEvent.click(popGroup);

    expect(onNodeClick).toHaveBeenCalledTimes(1);
    expect(onNodeClick.mock.calls[0][0]).toEqual(expect.objectContaining({ id: "a-pop" }));
  });

  it("fires onNodeClick with a core-hierarchy node's data when its body is clicked", () => {
    const onNodeClick = vi.fn();
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} onNodeClick={onNodeClick} />);

    const coreGroup = container.querySelector("#group-a-core-child") as SVGGElement;
    fireEvent.click(coreGroup);

    expect(onNodeClick).toHaveBeenCalledTimes(1);
    expect(onNodeClick.mock.calls[0][0]).toEqual(expect.objectContaining({ id: "a-core-child" }));
  });

  it("fires onNodeClick with a center-subtree node's data when its body is clicked", () => {
    const onNodeClick = vi.fn();
    const nodesWithCenterChildren: GenreTreeNode[] = [
      ...NODES_WITH_POP,
      { id: "pop-child", parentId: "pop", name: "Radio Hits", itemCount: 1 },
    ];
    const { container } = render(
      <GenreTreeWheelRadialPopCore nodes={nodesWithCenterChildren} onNodeClick={onNodeClick} />,
    );

    const centerChildGroup = container.querySelector(".gtv-wheel-center-sector #group-pop-child") as SVGGElement;
    fireEvent.click(centerChildGroup);

    expect(onNodeClick).toHaveBeenCalledTimes(1);
    expect(onNodeClick.mock.calls[0][0]).toEqual(expect.objectContaining({ id: "pop-child" }));
  });

  it("still fires onRootSelect on click but leaves every chip's angle unchanged when allowWheelRotation is false", () => {
    const onRootSelect = vi.fn();
    const { container } = render(
      <GenreTreeWheelRadialPopCore
        nodes={NODES_WITH_POP}
        onRootSelect={onRootSelect}
        allowWheelRotation={false}
      />,
    );
    const angleFor = (name: string) =>
      (chipFor(container, name).closest(".gtv-wheel-slot") as HTMLElement).style.getPropertyValue(
        "--gtv-chip-angle",
      );
    const initialAngles = ["Rock", "Electronic", "Jazz"].map(angleFor);

    fireEvent.click(chipFor(container, "Jazz"));

    expect(onRootSelect).toHaveBeenLastCalledWith("root-c");
    expect(["Rock", "Electronic", "Jazz"].map(angleFor)).toEqual(initialAngles);
  });

  it("draws the wheel's circle outline", () => {
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);
    expect(container.querySelector(".gtv-wheel-circle")).toBeTruthy();
  });

  it("develops every root when there are more than 3, one core sector per root", () => {
    const nodesWithMoreRoots: GenreTreeNode[] = [
      ...NODES_WITH_POP,
      { id: "root-d", parentId: null, name: "Folk", itemCount: 0 },
      { id: "d-child", parentId: "root-d", name: "Bluegrass", itemCount: 0 },
      { id: "root-e", parentId: null, name: "Metal", itemCount: 0 },
      { id: "e-child", parentId: "root-e", name: "Doom", itemCount: 0 },
    ];
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={nodesWithMoreRoots} />);

    expect(container.querySelectorAll(".gtv-wheel-core-sector").length).toBe(5);
    for (const name of ["Rock", "Electronic", "Jazz", "Folk", "Metal"]) {
      expect(chipFor(container, name).className).toContain("gtv-wheel-chip--selected");
    }
    expect(coreSectorForRoot(container, "root-d")?.querySelector("#group-d-child")).toBeTruthy();
    expect(coreSectorForRoot(container, "root-e")?.querySelector("#group-e-child")).toBeTruthy();
  });

  it("falls back to the first remaining root when the top root disappears from nodes", () => {
    const { container, rerender } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);
    fireEvent.click(chipFor(container, "Jazz"));
    expect(chipFor(container, "Jazz").className).toContain("gtv-wheel-chip--selected");

    const withoutJazz = NODES_WITH_POP.filter((n) => n.id !== "root-c" && n.id !== "c-child");
    rerender(<GenreTreeWheelRadialPopCore nodes={withoutJazz} />);

    expect(chipFor(container, "Jazz")).toBeUndefined();
    const rootASector = coreSectorForRoot(container, "root-a")!;
    expect(rootASector.querySelector("#group-a-core-child")).toBeTruthy();
  });

  it("adds the reparent-target overlay to eligible nodes in the pop sector and forwards the selection", () => {
    const onReparent = vi.fn();
    const { container } = render(
      <GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} reparentingNodeId="a-pop-child" onReparent={onReparent} />,
    );

    const popGroup = popSectorForRoot(container, "root-a")?.querySelector("#group-a-pop") as SVGGElement;
    fireEvent.mouseEnter(popGroup);
    const overlayTarget = container.querySelector(
      "#select-as-new-parent-group-a-pop foreignObject",
    ) as SVGForeignObjectElement;
    expect(overlayTarget).toBeTruthy();
    fireEvent.click(overlayTarget);

    expect(onReparent).toHaveBeenCalledWith("a-pop-child", "a-pop");
  });

  it("keeps the reparent-target overlay when the pointer re-enters before the removal delay", () => {
    vi.useFakeTimers();
    try {
      const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} reparentingNodeId="a-pop-child" />);
      const popGroup = popSectorForRoot(container, "root-a")?.querySelector("#group-a-pop") as SVGGElement;

      fireEvent.mouseEnter(popGroup);
      fireEvent.mouseLeave(popGroup);
      fireEvent.mouseEnter(popGroup);
      vi.advanceTimersByTime(200);

      expect(container.querySelector("#select-as-new-parent-group-a-pop")).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("adds the reparent-target overlay to eligible nodes in a core sector and forwards the selection", () => {
    const onReparent = vi.fn();
    const { container } = render(
      <GenreTreeWheelRadialPopCore
        nodes={NODES_WITH_POP}
        reparentingNodeId="a-core-child"
        onReparent={onReparent}
      />,
    );

    const coreGroup = coreSectorForRoot(container, "root-a")?.querySelector("#group-a-core") as SVGGElement;
    fireEvent.mouseEnter(coreGroup);
    const overlayTarget = container.querySelector(
      "#select-as-new-parent-group-a-core foreignObject",
    ) as SVGForeignObjectElement;
    expect(overlayTarget).toBeTruthy();
    fireEvent.click(overlayTarget);

    expect(onReparent).toHaveBeenCalledWith("a-core-child", "a-core");
  });

  it("adds the reparent-target overlay to eligible nodes in the expanded center subtree and forwards the selection", () => {
    const onReparent = vi.fn();
    const nodesWithCenterChildren: GenreTreeNode[] = [
      ...NODES_WITH_POP,
      { id: "pop-child", parentId: "pop", name: "Radio Hits", itemCount: 1 },
      { id: "pop-grandchild", parentId: "pop-child", name: "Top 40", itemCount: 1 },
    ];
    const { container } = render(
      <GenreTreeWheelRadialPopCore
        nodes={nodesWithCenterChildren}
        reparentingNodeId="pop-grandchild"
        onReparent={onReparent}
      />,
    );

    const centerChildGroup = container.querySelector(".gtv-wheel-center-sector #group-pop-child") as SVGGElement;
    fireEvent.mouseEnter(centerChildGroup);
    const overlayTarget = container.querySelector(
      "#select-as-new-parent-group-pop-child foreignObject",
    ) as SVGForeignObjectElement;
    expect(overlayTarget).toBeTruthy();
    fireEvent.click(overlayTarget);

    expect(onReparent).toHaveBeenCalledWith("pop-grandchild", "pop-child");
  });

  it("zoom-in button and fit-to-frame button both rescale the shared transform", () => {
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);
    const transformDiv = (container.querySelector(".gtv-wheel-stage") as HTMLElement).parentElement as HTMLElement;
    const getScale = () => {
      const match = transformDiv.style.transform.match(/scale\(([^)]+)\)/);
      return match ? Number(match[1]) : NaN;
    };
    const baseScale = getScale();

    fireEvent.click(container.querySelector('[aria-label="Zoom in"]') as HTMLButtonElement);
    expect(getScale()).toBeGreaterThan(baseScale);

    fireEvent.click(container.querySelector('[aria-label="Zoom out"]') as HTMLButtonElement);
    fireEvent.click(container.querySelector('[aria-label="Fit to frame"]') as HTMLButtonElement);
    expect(Number.isNaN(getScale())).toBe(false);
  });

  it("fit-to-frame button fits the popped tree's actually-rendered nodes/links, not just the reserved wheel circle's own box", () => {
    // popSvgRef's declared width/height cover only the reserved wheel-circle radius; the pop/core
    // wedges it renders (via renderPopSubtree) draw outward past that with `overflow: visible`, so
    // measuring the svg element's own box instead of its rendered .gtv-node-rect/.gtv-link content
    // undersizes the fit and crops the tree. This pins the fit to the real content bounds.
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);
    const wheelContainer = container.querySelector(".gtv-wheel-container") as HTMLElement;
    const circle = container.querySelector(".gtv-wheel-circle") as HTMLElement;
    const transformDiv = (container.querySelector(".gtv-wheel-stage") as HTMLElement).parentElement as HTMLElement;
    const getScale = () => {
      const match = transformDiv.style.transform.match(/scale\(([^)]+)\)/);
      return match ? Number(match[1]) : NaN;
    };

    const popGroup = container.querySelector(".gtv-wheel-pop-layer > g");
    const rectSpy = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      if (this === wheelContainer) return makeRect(0, 0, 800, 600);
      if (this === circle) return makeRect(300, 200, 200, 200);
      if (this === popGroup) return makeRect(0, 0, 2000, 2000);
      return makeRect(0, 0, 0, 0);
    });

    fireEvent.click(container.querySelector('[aria-label="Fit to frame"]') as HTMLButtonElement);

    // Fitting the 2000x2000 rendered content into an 800x600 viewport (with ZOOM_FIT_PADDING
    // clearance) must shrink well below 1 — fitting only the 200x200 reserved circle would cap at
    // scale 1 instead, cropping everything past it.
    expect(getScale()).toBeLessThan(0.5);

    rectSpy.mockRestore();
  });

  it("fit-to-frame also fits the placed pop labels when the origin reports a screen matrix", () => {
    // jsdom has no getScreenCTM, so the label-aware fit only runs when the test stubs it. The labels
    // can only enlarge the fitted content, so the label-aware scale never exceeds the plain one.
    const measureFitScale = (screenMatrix: DOMMatrix | undefined) => {
      const proto = SVGElement.prototype;
      if (screenMatrix) Object.defineProperty(proto, "getScreenCTM", { configurable: true, value: () => screenMatrix });
      try {
        const { container, unmount } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);
        const wheelContainer = container.querySelector(".gtv-wheel-container") as HTMLElement;
        const circle = container.querySelector(".gtv-wheel-circle") as HTMLElement;
        const transformDiv = (container.querySelector(".gtv-wheel-stage") as HTMLElement).parentElement as HTMLElement;
        const popGroup = container.querySelector(".gtv-wheel-pop-layer > g");
        const rectSpy = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
          if (this === wheelContainer) return makeRect(0, 0, 800, 600);
          if (this === circle) return makeRect(300, 200, 200, 200);
          if (this === popGroup) return makeRect(0, 0, 2000, 2000);
          return makeRect(0, 0, 0, 0);
        });
        fireEvent.click(container.querySelector('[aria-label="Fit to frame"]') as HTMLButtonElement);
        const match = transformDiv.style.transform.match(/scale\(([^)]+)\)/)!;
        rectSpy.mockRestore();
        unmount();
        return Number(match[1]);
      } finally {
        Reflect.deleteProperty(proto, "getScreenCTM");
      }
    };

    const plainScale = measureFitScale(undefined);
    const labelScale = measureFitScale({ e: 400, f: 300 } as DOMMatrix);
    expect(labelScale).toBeGreaterThan(0);
    expect(labelScale).toBeLessThanOrEqual(plainScale);
  });

  it("reads a bounded number of rects across rerenders and zooms, whatever the node count", () => {
    // The fit measures the wheel circle and the pop group, not every node: rect reads must not grow with the tree.
    const bulk = Array.from({ length: 50 }, (_, i) => ({ id: `bulk-${i}`, parentId: "pop", name: `Bulk ${i}`, itemCount: 1 }));
    const countReads = (nodes: GenreTreeNode[]) => {
      const { container, rerender, unmount } = render(<GenreTreeWheelRadialPopCore nodes={nodes} />);
      const viewport = container.querySelector(".gtv-wheel-container") as HTMLElement;
      // fitToFrame bails before reading any element when the viewport has no size, so give it one.
      const spy = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
        return this === viewport ? makeRect(0, 0, 800, 600) : makeRect(0, 0, 0, 0);
      });
      rerender(<GenreTreeWheelRadialPopCore nodes={nodes} />);
      rerender(<GenreTreeWheelRadialPopCore nodes={nodes} />);
      fireEvent.wheel(viewport, { ctrlKey: true, deltaY: -100, clientX: 50, clientY: 50 });
      const reads = spy.mock.calls.length;
      spy.mockRestore();
      unmount();
      return reads;
    };

    const small = countReads(NODES_WITH_POP);
    const large = countReads([...NODES_WITH_POP, ...bulk]);
    expect(large).toBe(small);
    expect(small).toBeLessThan(40);
  });

  it("refits and measures the rebuilt content group when the nodes change, but not on an unchanged rerender", () => {
    const { container, rerender } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);
    const viewport = container.querySelector(".gtv-wheel-container") as HTMLElement;
    const read = new Set<Element>();
    const spy = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      read.add(this);
      return this === viewport ? makeRect(0, 0, 800, 600) : makeRect(0, 0, 0, 0);
    });

    rerender(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);
    expect(spy.mock.calls.length).toBe(0);

    const extra = { id: "pop-extra", parentId: "pop", name: "Extra", itemCount: 1 };
    rerender(<GenreTreeWheelRadialPopCore nodes={[...NODES_WITH_POP, extra]} />);
    expect(spy.mock.calls.length).toBeGreaterThan(0);
    expect(read.has(container.querySelector(".gtv-wheel-pop-layer > g")!)).toBe(true);
    spy.mockRestore();
  });

  describe("region label", () => {
    // Viewport 800x600 with the wheel center far to its left, so the viewport center sits at 90°
    // (root-a "Rock"'s sector) and well outside the mainstream circle.
    function renderZoomedIntoRock({ chipOnScreen = false } = {}) {
      vi.useFakeTimers();
      const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);
      const wheelContainer = container.querySelector(".gtv-wheel-container") as HTMLElement;
      const circle = container.querySelector(".gtv-wheel-circle") as HTMLElement;
      const rockChip = container.querySelector("#group-root-a") as Element;
      vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
        if (this === wheelContainer) return makeRect(0, 0, 800, 600);
        if (this === circle) return makeRect(-1000, 200, 200, 200);
        if (this === rockChip && chipOnScreen) return makeRect(10, 10, 40, 20);
        if (this.matches(".gtv-wheel-floating-controls")) return makeRect(700, 500, 80, 80);
        return makeRect(0, 0, 0, 0);
      });
      fireEvent.click(within(container).getByRole("button", { name: "Zoom in" }));
      act(() => vi.advanceTimersByTime(1000));
      return container;
    }

    afterEach(() => vi.restoreAllMocks());

    it("names the current root in an empty spot once its chip is off-screen, and keeps it there", () => {
      const container = renderZoomedIntoRock();

      const label = container.querySelector(".gtv-wheel-region-label") as HTMLElement;
      expect(label.textContent).toBe("Rock");
      const left = label.style.getPropertyValue("--gtv-region-label-x");
      act(() => vi.advanceTimersByTime(1000));
      expect(label.style.getPropertyValue("--gtv-region-label-x")).toBe(left);
    });

    it("shows no label while the current root's chip is on screen", () => {
      const container = renderZoomedIntoRock({ chipOnScreen: true });

      expect(container.querySelector(".gtv-wheel-region-label")).toBeNull();
    });

    describe("with an obscuredInset from the host", () => {
      // The label's CSS y is in stage space: the stage's inline transform (origin 0 0) maps it to the
      // viewport, which starts at y 0 here. The CSS also centers the box on that y (translate -50%).
      function labelScreenCenterY(label: Element) {
        const stage = label.closest<HTMLElement>("[style*='translate(']");
        const match = /translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\((-?[\d.]+)\)/.exec(stage?.style.transform ?? "");
        if (!match) throw new Error("stage transform not found");
        const [, , panY, scale] = match.map(Number);
        return panY + scale * parseFloat((label as HTMLElement).style.getPropertyValue("--gtv-region-label-y"));
      }

      function stubRockGeometry(container: HTMLElement) {
        const wheelContainer = container.querySelector(".gtv-wheel-container") as HTMLElement;
        const circle = container.querySelector(".gtv-wheel-circle") as HTMLElement;
        vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
          if (this === wheelContainer) return makeRect(0, 0, 800, 600);
          if (this === circle) return makeRect(-1000, 200, 200, 200);
          if (this.matches(".gtv-wheel-region-label"))
            return makeRect(0, labelScreenCenterY(this) - REGION_LABEL_TARGET_PX / 2, 100, REGION_LABEL_TARGET_PX);
          if (this.matches(".gtv-wheel-floating-controls")) return makeRect(700, 500, 80, 80);
          return makeRect(0, 0, 0, 0);
        });
      }

      it("keeps its relayout on schedule when the host re-renders with an equal inset object", () => {
        vi.useFakeTimers();
        const { container, rerender } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} obscuredInset={{ bottom: 0 }} />);
        stubRockGeometry(container);
        fireEvent.click(within(container).getByRole("button", { name: "Zoom in" }));
        for (let i = 0; i < 10; i++) {
          act(() => vi.advanceTimersByTime(50));
          rerender(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} obscuredInset={{ bottom: 0 }} />);
        }
        expect(container.querySelector(".gtv-wheel-region-label")).not.toBeNull();
      });

      it("moves the label out of a band the host now covers", () => {
        vi.useFakeTimers();
        const { container, rerender } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);
        stubRockGeometry(container);
        fireEvent.click(within(container).getByRole("button", { name: "Zoom in" }));
        act(() => vi.advanceTimersByTime(1000));
        const shownCenterY = labelScreenCenterY(container.querySelector(".gtv-wheel-region-label") as HTMLElement);
        // The covered band starts at shownCenterY on screen: a relocated label's box must end above it, or be gone.
        rerender(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} obscuredInset={{ bottom: 600 - shownCenterY }} />);
        act(() => vi.advanceTimersByTime(1000));
        const label = container.querySelector(".gtv-wheel-region-label");
        expect(label === null || labelScreenCenterY(label) + REGION_LABEL_TARGET_PX / 2 <= shownCenterY).toBe(true);
      });
    });
  });

  it("renders the zoom buttons inside the floating bottom-right wrapper, out of the host's top-left corner", () => {
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);

    for (const name of ["Zoom in", "Zoom out", "Fit to frame"]) {
      const button = within(container).getByRole("button", { name });
      expect(button.closest(".gtv-wheel-floating-controls")).not.toBeNull();
    }
  });

  it("renders floatingControlsLeading before the zoom buttons, and no slot without it", () => {
    const { container } = render(
      <GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} floatingControlsLeading={<span data-testid="leading" />} />,
    );
    const controls = container.querySelector(".gtv-wheel-floating-controls") as HTMLElement;
    const leading = controls.querySelector(".gtv-floating-controls-leading") as HTMLElement;
    expect(leading.querySelector("[data-testid='leading']")).not.toBeNull();
    expect(leading.nextElementSibling?.classList.contains("gtv-zoom-controls")).toBe(true);
    cleanup();
    expect(
      render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />).container.querySelector(".gtv-floating-controls-leading"),
    ).toBeNull();
  });

  it("shows the busy indicator and aria-busy only when busy", () => {
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} busy />);
    expect(container.querySelector(".gtv-wheel-floating-controls [role='status']")?.textContent).toBe("Updating genre tree…");
    expect((container.firstElementChild as HTMLElement).getAttribute("aria-busy")).toBe("true");
    cleanup();
    const idle = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />).container;
    expect(idle.querySelector("[role='status']")).toBeNull();
  });

  it("shows only fit on a touch screen under auto, and every zoom button elsewhere", () => {
    const buttons = (showZoomControls: "auto" | "always" | "never", coarse: boolean) => {
      vi.stubGlobal("matchMedia", (query: string) => ({
        matches: coarse && query === "(pointer: coarse)",
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }));
      const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} showZoomControls={showZoomControls} />);
      const names = Array.from(container.querySelectorAll(".gtv-zoom-controls button"), (b) => b.getAttribute("aria-label"));
      cleanup();
      vi.unstubAllGlobals();
      return names;
    };
    expect(buttons("auto", false)).toEqual(["Zoom in", "Zoom out", "Fit to frame"]);
    expect(buttons("auto", true)).toEqual(["Fit to frame"]);
    expect(buttons("always", true)).toEqual(["Zoom in", "Zoom out", "Fit to frame"]);
    expect(buttons("never", true)).toEqual([]);
  });

  it("adds the zoom buttons back when the pointer stops being coarse", () => {
    let coarse = true;
    const listeners = new Set<() => void>();
    vi.stubGlobal("matchMedia", (query: string) => ({
      get matches() {
        return coarse && query === "(pointer: coarse)";
      },
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    }));
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);
    expect(container.querySelectorAll(".gtv-zoom-controls button")).toHaveLength(1);
    coarse = false;
    act(() => listeners.forEach((listener) => listener()));
    expect(container.querySelectorAll(".gtv-zoom-controls button")).toHaveLength(3);
    vi.unstubAllGlobals();
  });

  it("lays the floating zoom controls out in a row, with no orientation modifier", () => {
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} showZoomControls="always" />);
    expect(container.querySelector('[role="group"][aria-label="Zoom controls"]')?.classList.contains("flex-row")).toBe(true);
    expect(container.querySelector(".gtv-wheel-floating-controls--horizontal")).toBeNull();
  });

  it("disables the zoom-in button once the maximum scale is reached", () => {
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);
    const zoomInButton = container.querySelector('[aria-label="Zoom in"]') as HTMLButtonElement;

    for (let i = 0; i < 30; i++) {
      fireEvent.click(zoomInButton);
    }

    expect(zoomInButton.disabled).toBe(true);
  });

  it("disables the zoom-out button once the minimum scale is reached", () => {
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);
    const zoomOutButton = container.querySelector('[aria-label="Zoom out"]') as HTMLButtonElement;

    for (let i = 0; i < 30; i++) {
      fireEvent.click(zoomOutButton);
    }

    expect(zoomOutButton.disabled).toBe(true);
  });

  it("does not add a reparent overlay to a pop node being reparented itself", () => {
    const onReparent = vi.fn();
    const { container } = render(
      <GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} reparentingNodeId="a-pop" onReparent={onReparent} />,
    );

    const popGroup = popSectorForRoot(container, "root-a")?.querySelector("#group-a-pop") as SVGGElement;
    fireEvent.mouseEnter(popGroup);

    expect(container.querySelector("#select-as-new-parent-group-a-pop")).toBeFalsy();
  });

  it("renders only the center chip and mounts no core sectors when nodes only contains the required center root", () => {
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={[CENTER_NODE]} />);
    expect(container.querySelectorAll(".gtv-wheel-chip").length).toBe(1);
    expect(container.querySelector(".gtv-wheel-center-node .gtv-wheel-chip")).toBeTruthy();
    expect(container.querySelectorAll(".gtv-wheel-core-sector").length).toBe(0);
  });

  it("still develops the lone ring root's core sector when it's the only root besides the center (no sibling to bisect a sector against)", () => {
    const nodes: GenreTreeNode[] = [
      CENTER_NODE,
      { id: "root-a", parentId: null, name: "Rock", itemCount: 5 },
      { id: "a-core", parentId: "root-a", name: "Punk", itemCount: 3 },
    ];
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={nodes} />);

    expect(container.querySelectorAll(".gtv-wheel-core-sector").length).toBe(1);
    expect(container.querySelector("#group-a-core")).toBeTruthy();
  });

  it("renders a root's multiple core children as distinct branches at distinct angles, without throwing", () => {
    const nodes: GenreTreeNode[] = [
      CENTER_NODE,
      { id: "root-a", parentId: null, name: "Blues/Rock", itemCount: 5 },
      { id: "blues", parentId: "root-a", name: "Blues", itemCount: 2 },
      { id: "rock-music", parentId: "root-a", name: "Rock Music", itemCount: 2 },
    ];
    expect(() => render(<GenreTreeWheelRadialPopCore nodes={nodes} />)).not.toThrow();
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={nodes} />);

    expect(container.querySelectorAll(".gtv-wheel-core-sector").length).toBe(1);
    const branches = coreSectorForRoot(container, "root-a")!.querySelectorAll(".gtv-wheel-core-branch");
    expect(branches.length).toBe(2);
    expect(container.querySelector("#group-blues")).toBeTruthy();
    expect(container.querySelector("#group-rock-music")).toBeTruthy();

    const [bluesX, bluesY] = nodeCoords(container, "blues");
    const [rockX, rockY] = nodeCoords(container, "rock-music");
    expect([bluesX, bluesY]).not.toEqual([rockX, rockY]);
  });

  it("fans a root's core branches across its own sector rather than a fixed 80deg wedge", () => {
    // root-a weighs 3 vs root-b's 1, so its sector spans 270deg — far past POP_WEDGE_SPAN_DEGREES.
    const nodes: GenreTreeNode[] = [
      CENTER_NODE,
      { id: "root-a", parentId: null, name: "Blues/Rock", itemCount: 5 },
      { id: "blues", parentId: "root-a", name: "Blues", itemCount: 2 },
      { id: "rock-music", parentId: "root-a", name: "Rock Music", itemCount: 2 },
      { id: "root-b", parentId: null, name: "Jazz", itemCount: 1 },
    ];
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={nodes} />);
    const angleOf = (id: string) => {
      const [x, y] = nodeCoords(container, id);
      return (Math.atan2(x, -y) * 180) / Math.PI;
    };

    expect(Math.abs(angleOf("rock-music") - angleOf("blues"))).toBeGreaterThan(POP_WEDGE_SPAN_DEGREES);
  });

  it("renders a root's multiple pop children as distinct branches instead of dropping the extras", () => {
    const nodes: GenreTreeNode[] = [
      CENTER_NODE,
      { id: "root-a", parentId: null, name: "Rock", itemCount: 5 },
      { id: "a-core", parentId: "root-a", name: "Punk", itemCount: 1 },
      { id: "pop-1", parentId: "root-a", name: "Pop One", itemCount: 2, side: "pop" },
      { id: "pop-2", parentId: "root-a", name: "Pop Two", itemCount: 2, side: "pop" },
    ];
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={nodes} />);

    expect(container.querySelectorAll(".gtv-wheel-pop-sector").length).toBe(1);
    const branches = popSectorForRoot(container, "root-a")!.querySelectorAll(".gtv-wheel-pop-branch");
    expect(branches.length).toBe(2);
    expect(container.querySelector("#group-pop-1")).toBeTruthy();
    expect(container.querySelector("#group-pop-2")).toBeTruthy();

    const [pop1X, pop1Y] = nodeCoords(container, "pop-1");
    const [pop2X, pop2Y] = nodeCoords(container, "pop-2");
    expect([pop1X, pop1Y]).not.toEqual([pop2X, pop2Y]);
  });

  it("draws the pop children of the Mainstream Pop center", () => {
    const nodes: GenreTreeNode[] = [
      ...NODES_WITH_POP,
      { id: "teen-pop", parentId: CENTER_NODE.id, name: "Teen Pop", itemCount: 1, side: "pop" },
    ];
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={nodes} />);

    expect(container.querySelector("#group-teen-pop")).toBeTruthy();
  });

  describe("node info panel", () => {

    it("ignores an externally-controlled selectedNodeId equal to the center node itself", () => {
      const { container, rerender } = render(
        <GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} selectedNodeId={null} />,
      );
      const wheelContainer = container.querySelector(".gtv-wheel-container") as HTMLElement;
      const rectSpy = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
        this: Element,
      ) {
        if (this === wheelContainer) return makeRect(0, 0, 800, 600);
        return makeRect(400, 0, 10, 10);
      });

      rerender(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} selectedNodeId="pop" />);

      expect(container.querySelector(".gtv-wheel-chip--center.gtv-wheel-chip--circle")).toBeTruthy();
      expect(container.querySelector(".gtv-info-panel")).toBeFalsy();

      rectSpy.mockRestore();
    });

  });

  describe("collapsibleRootId", () => {
    const WORLD_NODES: GenreTreeNode[] = [
      CENTER_NODE,
      { id: "root-w", parentId: null, name: "World", itemCount: 4 },
      { id: "w-a", parentId: "root-w", name: "Celtic", itemCount: 2 },
      { id: "w-a-child", parentId: "w-a", name: "Irish", itemCount: 1 },
      { id: "w-b", parentId: "root-w", name: "Andean", itemCount: 1 },
      { id: "root-b", parentId: null, name: "Electronic", itemCount: 3 },
      { id: "b-child", parentId: "root-b", name: "Techno", itemCount: 1 },
    ];
    const wheelStyle = (container: HTMLElement, name: string) => {
      const wheel = container.querySelector(".gtv-wheel-container") as HTMLElement;
      return parseFloat(wheel.style.getPropertyValue(name));
    };

    it("is folded by default: draws the root's chip and none of its descendants", () => {
      const { container } = render(<GenreTreeWheelRadialPopCore nodes={WORLD_NODES} collapsibleRootId="root-w" />);
      expect(chipFor(container, "World")).toBeTruthy();
      expect(container.querySelector("#group-w-a")).toBeNull();
      expect(container.querySelector("#group-w-a-child")).toBeNull();
      expect(chipFor(container, "Electronic")).toBeTruthy();
    });

    it("unfolds when controlled as expanded: no chip, direct children on the ring, their children one step out", () => {
      const { container } = render(
        <GenreTreeWheelRadialPopCore nodes={WORLD_NODES} collapsibleRootId="root-w" collapsibleRootCollapsed={false} />,
      );
      expect(container.querySelector("#group-root-w")).toBeNull();
      const ring = wheelStyle(container, "--gtv-wheel-radius");
      expect(Math.hypot(...nodeCoords(container, "w-a"))).toBeCloseTo(ring, 1);
      expect(Math.hypot(...nodeCoords(container, "w-b"))).toBeCloseTo(ring, 1);
      expect(Math.hypot(...nodeCoords(container, "w-a-child"))).toBeCloseTo(ring + POP_TREE_DEPTH_RADIAL_SPACING, 1);
    });

    it("draws the expanded root's name as a centered label, and keeps the other roots", () => {
      const { container } = render(
        <GenreTreeWheelRadialPopCore nodes={WORLD_NODES} collapsibleRootId="root-w" collapsibleRootCollapsed={false} />,
      );
      const label = container.querySelector("#gtv-root-label-root-w");
      expect(label).not.toBeNull();
      expect(d3.select<Element, { name: string; centered?: boolean }>(label!).datum()).toMatchObject({ name: "World", centered: true });
      expect(label!.getAttribute("data-gtv-root-id")).toBe("root-w");
      expect(chipFor(container, "Electronic")).toBeTruthy();
    });

    it("keeps the expanded root's label at the same place when a scene boundary moves its chip, not on the chip's angle", () => {
      const celticNodes = (withScene: boolean): GenreTreeNode[] => [
        CENTER_NODE,
        { id: "root-w", parentId: null, name: "World", itemCount: 4 },
        { id: "w-a", parentId: "root-w", name: "Celtic", itemCount: 3 },
        { id: "w-a-1", parentId: "w-a", name: "Underground", itemCount: 1, ...(withScene ? { scene: "underground" as const } : {}) },
        { id: "w-a-2", parentId: "w-a", name: "Irish", itemCount: 1 },
        { id: "w-a-3", parentId: "w-a", name: "Scottish", itemCount: 1 },
        { id: "root-b", parentId: null, name: "Electronic", itemCount: 3 },
        { id: "b-child", parentId: "root-b", name: "Techno", itemCount: 1 },
      ];
      const measure = (withScene: boolean) => {
        const { container } = render(
          <GenreTreeWheelRadialPopCore nodes={celticNodes(withScene)} collapsibleRootId="root-w" collapsibleRootCollapsed={false} />,
        );
        const label = d3.select<Element, { x: number; y: number }>(container.querySelector("#gtv-root-label-root-w")!).datum();
        const [x, y] = nodeCoords(container, "w-a");
        const result = { label: [label.x, label.y], celticDeg: (Math.atan2(y, x) * 180) / Math.PI };
        cleanup();
        return result;
      };
      const withScene = measure(true);
      const withoutScene = measure(false);
      expect(withScene.label).toEqual(withoutScene.label);
      expect(Math.abs(withScene.celticDeg - withoutScene.celticDeg)).toBeGreaterThan(10);
    });

    it("keeps every root drawn with an unknown id or an id that is not a top-level root", () => {
      const unknown = render(<GenreTreeWheelRadialPopCore nodes={WORLD_NODES} collapsibleRootId="missing" />).container;
      expect(unknown.querySelector("#group-w-a")).not.toBeNull();
      cleanup();
      const child = render(<GenreTreeWheelRadialPopCore nodes={WORLD_NODES} collapsibleRootId="w-a" />).container;
      expect(child.querySelector("#group-w-a")).not.toBeNull();
    });

    it("never folds the center: a selection inside Mainstream Pop's subtree reports no unfold", () => {
      const onCollapsibleRootCollapsedChange = vi.fn();
      const nodes: GenreTreeNode[] = [...WORLD_NODES, { id: "pop-a", parentId: "pop", name: "Dance Pop", itemCount: 2, side: "core" }];
      const { container } = render(
        <GenreTreeWheelRadialPopCore
          nodes={nodes}
          collapsibleRootId="pop"
          collapsibleRootCollapsed
          selectedNodeId="pop-a"
          onCollapsibleRootCollapsedChange={onCollapsibleRootCollapsedChange}
        />,
      );
      expect(container.querySelector(".gtv-wheel-middle-circle")).not.toBeNull();
      expect(onCollapsibleRootCollapsedChange).not.toHaveBeenCalled();
    });

    it("unfolds on a selection inside the subtree and reports the change once", () => {
      const onCollapsibleRootCollapsedChange = vi.fn();
      const { container, rerender } = render(
        <GenreTreeWheelRadialPopCore
          nodes={WORLD_NODES}
          collapsibleRootId="root-w"
          collapsibleRootCollapsed
          onCollapsibleRootCollapsedChange={onCollapsibleRootCollapsedChange}
          selectedNodeId="w-a-child"
          onSelectedNodeChange={vi.fn()}
        />,
      );
      expect(container.querySelector("#group-w-a-child")).not.toBeNull();
      expect(onCollapsibleRootCollapsedChange).toHaveBeenCalledTimes(1);
      expect(onCollapsibleRootCollapsedChange).toHaveBeenCalledWith(false);
      rerender(
        <GenreTreeWheelRadialPopCore
          nodes={WORLD_NODES}
          collapsibleRootId="root-w"
          collapsibleRootCollapsed
          onCollapsibleRootCollapsedChange={onCollapsibleRootCollapsedChange}
          selectedNodeId="w-a-child"
          onSelectedNodeChange={vi.fn()}
        />,
      );
      expect(onCollapsibleRootCollapsedChange).toHaveBeenCalledTimes(1);
    });

    it("stays folded when the selection is the root itself", () => {
      const onCollapsibleRootCollapsedChange = vi.fn();
      const { container } = render(
        <GenreTreeWheelRadialPopCore
          nodes={WORLD_NODES}
          collapsibleRootId="root-w"
          collapsibleRootCollapsed
          onCollapsibleRootCollapsedChange={onCollapsibleRootCollapsedChange}
          selectedNodeId="root-w"
        />,
      );
      expect(container.querySelector("#group-w-a")).toBeNull();
      expect(onCollapsibleRootCollapsedChange).not.toHaveBeenCalled();
    });

    it("unfolds on a focus inside the subtree", () => {
      const onCollapsibleRootCollapsedChange = vi.fn();
      render(
        <GenreTreeWheelRadialPopCore
          nodes={WORLD_NODES}
          collapsibleRootId="root-w"
          focusNodeId="w-a"
          onFocusChange={vi.fn()}
          onCollapsibleRootCollapsedChange={onCollapsibleRootCollapsedChange}
        />,
      );
      expect(onCollapsibleRootCollapsedChange).toHaveBeenCalledWith(false);
    });

    it("clears a selected descendant on fold, with reason collapse, and leaves the root selected", () => {
      const onSelectedNodeChange = vi.fn();
      const { rerender } = render(
        <GenreTreeWheelRadialPopCore
          nodes={WORLD_NODES}
          collapsibleRootId="root-w"
          collapsibleRootCollapsed={false}
          selectedNodeId="w-a"
          onSelectedNodeChange={onSelectedNodeChange}
        />,
      );
      expect(onSelectedNodeChange).not.toHaveBeenCalled();
      rerender(
        <GenreTreeWheelRadialPopCore
          nodes={WORLD_NODES}
          collapsibleRootId="root-w"
          collapsibleRootCollapsed
          selectedNodeId="w-a"
          onSelectedNodeChange={onSelectedNodeChange}
        />,
      );
      expect(onSelectedNodeChange).toHaveBeenCalledTimes(1);
      expect(onSelectedNodeChange).toHaveBeenCalledWith(null, { reason: "collapse" });
    });

    it("clears a focused descendant on fold with onFocusChange(null, \"collapse\")", () => {
      const onFocusChange = vi.fn();
      const { rerender } = render(
        <GenreTreeWheelRadialPopCore
          nodes={WORLD_NODES}
          collapsibleRootId="root-w"
          collapsibleRootCollapsed={false}
          focusNodeId="w-a"
          onFocusChange={onFocusChange}
        />,
      );
      rerender(
        <GenreTreeWheelRadialPopCore
          nodes={WORLD_NODES}
          collapsibleRootId="root-w"
          collapsibleRootCollapsed
          focusNodeId="w-a"
          onFocusChange={onFocusChange}
        />,
      );
      expect(onFocusChange).toHaveBeenCalledWith(null, "collapse");
    });

    it("selects the root when its folded chip is clicked", () => {
      const onSelectedNodeChange = vi.fn();
      const onNodeClick = vi.fn();
      const { container } = render(
        <GenreTreeWheelRadialPopCore
          nodes={WORLD_NODES}
          collapsibleRootId="root-w"
          onSelectedNodeChange={onSelectedNodeChange}
          onNodeClick={onNodeClick}
        />,
      );
      fireEvent.click(chipFor(container, "World"));
      expect(onNodeClick).toHaveBeenCalledWith(expect.objectContaining({ id: "root-w" }), expect.anything());
      expect(onSelectedNodeChange).toHaveBeenCalledWith(expect.objectContaining({ id: "root-w" }));
    });

    it("forwards clicks on the expanded root's centered label to the root", () => {
      const onNodeClick = vi.fn();
      const { container } = render(
        <GenreTreeWheelRadialPopCore
          nodes={WORLD_NODES}
          collapsibleRootId="root-w"
          collapsibleRootCollapsed={false}
          onNodeClick={onNodeClick}
        />,
      );
      const label = Array.from(container.querySelectorAll(".gtv-root-label text")).find((el) => el.textContent === "World")!;
      fireEvent.click(label);
      expect(onNodeClick).toHaveBeenCalledWith(expect.objectContaining({ id: "root-w" }), expect.anything());
    });

    it("keeps every root drawn with uncontrolled default expanded", () => {
      const { container } = render(
        <GenreTreeWheelRadialPopCore nodes={WORLD_NODES} collapsibleRootId="root-w" defaultCollapsibleRootCollapsed={false} />,
      );
      expect(container.querySelector("#group-root-w")).toBeNull();
      expect(container.querySelector("#group-w-a")).not.toBeNull();
    });

    it("draws every root without the prop", () => {
      const plain = render(<GenreTreeWheelRadialPopCore nodes={WORLD_NODES} />).container;
      expect(plain.querySelector("#group-root-w")).not.toBeNull();
      expect(plain.querySelector("#group-w-a")).not.toBeNull();
    });
  });


  describe("bottomRootId", () => {
    const normalized = (deg: number) => ((deg % 360) + 360) % 360;
    const chipAngleOf = (container: HTMLElement, name: string) =>
      normalized(
        parseFloat(
          (chipFor(container, name).closest(".gtv-wheel-slot") as HTMLElement).style.getPropertyValue("--gtv-chip-angle"),
        ),
      );
    const ANGLES = (container: HTMLElement) => ["Rock", "Electronic", "Jazz"].map((name) => chipAngleOf(container, name));

    it("centers the anchored root at the bottom (180deg) on mount", () => {
      const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} bottomRootId="root-b" />);
      expect(chipAngleOf(container, "Electronic")).toBeCloseTo(180, 3);
    });

    it("keeps the ring order when anchoring a root", () => {
      const plain = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />).container;
      const plainAngles = ANGLES(plain);
      cleanup();
      const anchored = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} bottomRootId="root-b" />).container;
      const shift = normalized(180 - plainAngles[1]);
      ANGLES(anchored).forEach((angle, i) => expect(angle).toBeCloseTo(normalized(plainAngles[i] + shift), 3));
    });

    it.each([
      ["with wheel rotation", true],
      ["without wheel rotation", false],
    ])("fires onRootSelect on click and keeps the anchored ring still %s", (_label, allowWheelRotation) => {
      const onRootSelect = vi.fn();
      const { container } = render(
        <GenreTreeWheelRadialPopCore
          nodes={NODES_WITH_POP}
          onRootSelect={onRootSelect}
          allowWheelRotation={allowWheelRotation}
          bottomRootId="root-b"
        />,
      );
      const initial = ANGLES(container);

      fireEvent.click(chipFor(container, "Jazz"));

      expect(onRootSelect).toHaveBeenLastCalledWith("root-c");
      expect(ANGLES(container)).toEqual(initial);
      expect(chipAngleOf(container, "Electronic")).toBeCloseTo(180, 3);
    });

    it("stays centered at the bottom when the weights change", () => {
      const { container, rerender } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} bottomRootId="root-b" />);
      const grown = NODES_WITH_POP.map((node) => (node.id === "root-a" ? { ...node, itemCount: 50 } : node));
      rerender(<GenreTreeWheelRadialPopCore nodes={grown} bottomRootId="root-b" />);
      expect(chipAngleOf(container, "Electronic")).toBeCloseTo(180, 3);
    });

    it("keeps the anchored root's chip on its sector bisector, off the scene boundary", () => {
      const nodes: GenreTreeNode[] = [
        ...NODES_WITH_POP,
        { id: "a-ug", parentId: "a-core", name: "Underground", itemCount: 1, scene: "underground" },
      ];
      const { container } = render(<GenreTreeWheelRadialPopCore nodes={nodes} bottomRootId="root-a" />);
      expect(chipAngleOf(container, "Rock")).toBeCloseTo(180, 3);
    });

    it.each([
      ["absent", undefined],
      ["unknown", "missing"],
      ["not a ring root", "a-core"],
    ])("keeps the default landing when the id is %s", (_label, bottomRootId) => {
      const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} bottomRootId={bottomRootId} />);
      expect(chipAngleOf(container, "Rock")).toBeCloseTo(90, 3);
    });
  });

  describe("focus", () => {
    it("centers the focus node's pop child as the disc, rings its other children, and backs out to all genres", () => {
      const onFocusChange = vi.fn();
      const onRootSelect = vi.fn();
      const { container, rerender, getByRole } = render(
        <GenreTreeWheelRadialPopCore
          nodes={NODES_WITH_POP}
          focusNodeId={null}
          onFocusChange={onFocusChange}
          onRootSelect={onRootSelect}
        />,
      );
      rerender(
        <GenreTreeWheelRadialPopCore
          nodes={NODES_WITH_POP}
          focusNodeId="root-a"
          onFocusChange={onFocusChange}
          onRootSelect={onRootSelect}
        />,
      );
      expect(container.querySelector(".gtv-wheel-chip--center")?.getAttribute("aria-label")).toBe("Pop Rock");
      expect(onRootSelect).toHaveBeenLastCalledWith("a-core");
      expect(chipFor(container, "Rock")).toBeUndefined();

      fireEvent.click(getByRole("button", { name: "All genres" }));
      expect(onFocusChange).toHaveBeenCalledWith(null, "root");
    });

    it("sizes ring chips by their own itemCount, not their subtree's sum", () => {
      const { container } = render(
        <GenreTreeWheelRadialPopCore
          nodes={[
            CENTER_NODE,
            { id: "root-a", parentId: null, name: "Rock", itemCount: 5 },
            { id: "a-child", parentId: "root-a", name: "Punk", itemCount: 5 },
            { id: "root-b", parentId: null, name: "Blues", itemCount: 5 },
            { id: "b-child", parentId: "root-b", name: "Delta", itemCount: 0 },
          ]}
        />,
      );
      expect(chipFor(container, "Rock").style.width).toBe(chipFor(container, "Blues").style.width);
    });

    it("draws a forceMaxRootRadius root at the largest root size, whatever its itemCount", () => {
      const { container } = render(
        <GenreTreeWheelRadialPopCore
          nodes={[
            CENTER_NODE,
            { id: "root-a", parentId: null, name: "Rock", itemCount: 500 },
            { id: "a-child", parentId: "root-a", name: "Punk", itemCount: 5 },
            { id: "root-w", parentId: null, name: "World", itemCount: 2, forceMaxRootRadius: true },
            { id: "root-b", parentId: null, name: "Blues", itemCount: 1 },
          ]}
        />,
      );
      expect(chipFor(container, "World").style.width).toBe(chipFor(container, "Rock").style.width);
      expect(chipFor(container, "Blues").style.width).not.toBe(chipFor(container, "Rock").style.width);
    });

    it("draws ring chips at the middle size when every itemCount is 0", () => {
      const nodes = NODES_WITH_POP.map((node) => ({ ...node, itemCount: 0 }));
      const { container } = render(
        <GenreTreeWheelRadialPopCore nodes={nodes} focusNodeId="root-a" onFocusChange={vi.fn()} />,
      );
      // 10 nodes put the density cap at LOW_DENSITY_DOT_MAX_RADIUS; the middle of [NODE_DOT_MIN_RADIUS, cap] in area.
      const midRadius = Math.sqrt((NODE_DOT_MIN_RADIUS ** 2 + LOW_DENSITY_DOT_MAX_RADIUS ** 2) / 2);
      expect(parseFloat(chipFor(container, "Punk").style.width)).toBeCloseTo(2 * midRadius, 3);
    });

    it("resets an unzoomable focus via onFocusChange(null, \"rejected\") instead of throwing", () => {
      const onFocusChange = vi.fn();
      const { container } = render(
        <GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} focusNodeId="nope" onFocusChange={onFocusChange} />,
      );
      expect(container.querySelector(".gtv-wheel-chip--center")?.getAttribute("aria-label")).toBe("Mainstream Pop");
      expect(onFocusChange).toHaveBeenCalledTimes(1);
      expect(onFocusChange).toHaveBeenCalledWith(null, "rejected");
    });

    it("refocuses on the top-level root when a selection lies outside the zoom", () => {
      const onFocusChange = vi.fn();
      const { rerender } = render(
        <GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} focusNodeId="root-a" onFocusChange={onFocusChange} />,
      );
      rerender(
        <GenreTreeWheelRadialPopCore
          nodes={NODES_WITH_POP}
          focusNodeId="root-a"
          onFocusChange={onFocusChange}
          selectedNodeId="b-child"
        />,
      );
      expect(onFocusChange).toHaveBeenLastCalledWith("root-b", "search");

      rerender(
        <GenreTreeWheelRadialPopCore
          nodes={NODES_WITH_POP}
          focusNodeId="a-core"
          onFocusChange={onFocusChange}
          selectedNodeId="root-c"
        />,
      );
      expect(onFocusChange).toHaveBeenLastCalledWith(null, "search");
    });

    it("refocuses on the whole tree when a selection outside the zoom descends from Mainstream Pop", () => {
      const nodes: GenreTreeNode[] = [
        ...NODES_WITH_POP,
        { id: "pop-child", parentId: "pop", name: "Radio Hits", itemCount: 1 },
        { id: "pop-grandchild", parentId: "pop-child", name: "Top 40", itemCount: 1 },
      ];
      const onFocusChange = vi.fn();
      render(
        <GenreTreeWheelRadialPopCore
          nodes={nodes}
          focusNodeId="root-a"
          onFocusChange={onFocusChange}
          selectedNodeId="pop-grandchild"
        />,
      );
      expect(onFocusChange).toHaveBeenLastCalledWith(null, "search");
    });

    it("refocuses deep selections on their top-level root, not the nearest ancestor", () => {
      const onFocusChange = vi.fn();
      render(
        <GenreTreeWheelRadialPopCore
          nodes={NODES_WITH_POP}
          focusNodeId="root-b"
          onFocusChange={onFocusChange}
          selectedNodeId="a-core-child"
        />,
      );
      expect(onFocusChange).toHaveBeenLastCalledWith("root-a", "search");
    });

    it("zooms in on double-click of a ring chip, its label, or a deep node", () => {
      const onFocusChange = vi.fn();
      const { container, rerender } = render(
        <GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} focusNodeId={null} onFocusChange={onFocusChange} />,
      );
      fireEvent.doubleClick(chipFor(container, "Rock"));
      expect(onFocusChange).toHaveBeenLastCalledWith("root-a", "zoom-in");

      const rockLabel = Array.from(container.querySelectorAll("g.gtv-root-label text")).find(
        (text) => text.textContent === "Rock",
      )!;
      onFocusChange.mockClear();
      fireEvent.doubleClick(rockLabel);
      expect(onFocusChange).toHaveBeenLastCalledWith("root-a", "zoom-in");

      fireEvent.doubleClick(container.querySelector("#group-a-core") as Element);
      expect(onFocusChange).toHaveBeenLastCalledWith("a-core", "zoom-in");

      onFocusChange.mockClear();
      fireEvent.doubleClick(chipFor(container, "Mainstream Pop"));
      expect(onFocusChange).not.toHaveBeenCalled();

      rerender(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} focusNodeId="root-a" onFocusChange={onFocusChange} />);
      fireEvent.doubleClick(container.querySelector(".gtv-wheel-chip--center") as Element);
      expect(onFocusChange).toHaveBeenLastCalledWith("a-pop", "zoom-in");
    });

    it("ignores double-click without focus props", () => {
      const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);
      fireEvent.doubleClick(chipFor(container, "Rock"));
      expect(screen.queryByRole("navigation", { name: "Breadcrumb" })).toBeNull();
    });

    it("shows a breadcrumb of home and the parent views, and hides it at the root view", () => {
      const onFocusChange = vi.fn();
      const { getByRole, queryByRole, rerender } = render(
        <GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} focusNodeId="a-core" onFocusChange={onFocusChange} />,
      );
      const crumbs = within(getByRole("navigation", { name: "Breadcrumb" }));
      expect(crumbs.getAllByRole("button").map((button) => button.getAttribute("aria-label") ?? button.textContent)).toEqual([
        "All genres",
        "Rock",
        "Punk",
      ]);
      expect(crumbs.getByRole("button", { name: "Punk" }).getAttribute("aria-current")).toBe("page");
      fireEvent.click(crumbs.getByRole("button", { name: "Rock" }));
      expect(onFocusChange).toHaveBeenLastCalledWith("root-a", "back");
      fireEvent.click(crumbs.getByRole("button", { name: "All genres" }));
      expect(onFocusChange).toHaveBeenLastCalledWith(null, "root");

      rerender(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} focusNodeId={null} onFocusChange={onFocusChange} />);
      expect(queryByRole("navigation", { name: "Breadcrumb" })).toBeNull();
    });

    const DIAMOND: GenreTreeNode[] = [
      CENTER_NODE,
      { id: "rock", parentId: null, name: "Rock", itemCount: 4 },
      { id: "left", parentId: "rock", name: "Left", itemCount: 2 },
      { id: "right", parentId: "rock", name: "Right", itemCount: 2 },
      { id: "pop-left", parentId: "left", genreId: "shared", name: "Shared", itemCount: 1 },
      { id: "pop-right", parentId: "right", genreId: "shared", name: "Shared", itemCount: 1 },
      { id: "child-left", parentId: "pop-left", genreId: "child", name: "Child", itemCount: 0 },
      { id: "child-right", parentId: "pop-right", genreId: "child", name: "Child", itemCount: 0 },
    ];

    it("draws every path to a genre with several parents in one branching breadcrumb", () => {
      const onFocusChange = vi.fn();
      const onSelectedNodeChange = vi.fn();
      const { getByRole } = render(
        <GenreTreeWheelRadialPopCore
          nodes={DIAMOND}
          focusNodeId="pop-left"
          onFocusChange={onFocusChange}
          onSelectedNodeChange={onSelectedNodeChange}
        />,
      );
      const nav = getByRole("navigation", { name: "Breadcrumb" });
      expect(nav.classList.contains("gtv-wheel-breadcrumb")).toBe(true);
      expect(nav.classList.contains("gtv-branching-breadcrumb")).toBe(true);
      const crumbs = within(nav);
      fireEvent.click(crumbs.getByRole("button", { name: "Alternative paths" }));
      expect(crumbs.getAllByRole("button", { name: "Rock" })).toHaveLength(1);
      expect(crumbs.getAllByRole("button", { name: "Shared" })).toHaveLength(1);
      expect(crumbs.getByRole("button", { name: "Left" })).toBeDefined();

      fireEvent.click(crumbs.getByRole("button", { name: "Shared" }));
      expect(onSelectedNodeChange).toHaveBeenLastCalledWith(expect.objectContaining({ id: "pop-left" }));
      fireEvent.click(crumbs.getByRole("button", { name: "Right" }));
      expect(onFocusChange).toHaveBeenLastCalledWith("right", "back");
      expect(onSelectedNodeChange).toHaveBeenLastCalledWith(null);
    });

    it("handles ctrl+wheel only for its own portaled branching breadcrumb", () => {
      const slots = [document.createElement("div"), document.createElement("div")];
      document.body.append(...slots);
      const { unmount } = render(
        <>
          {slots.map((slot, index) => (
            <GenreTreeWheelRadialPopCore
              key={index}
              nodes={DIAMOND}
              focusNodeId="pop-left"
              onFocusChange={vi.fn()}
              renderBreadcrumb={(breadcrumb) => createPortal(breadcrumb, slot)}
            />
          ))}
        </>,
      );
      const [first, second] = slots.map((slot) => within(slot).getByRole("navigation", { name: "Breadcrumb" }));
      const ownerClass = (nav: HTMLElement) => nav.className.split(" ").find((name) => name.startsWith("gtv-breadcrumb-owner-"));
      expect(ownerClass(first)).toBeDefined();
      expect(ownerClass(first)).not.toBe(ownerClass(second));

      const event = new WheelEvent("wheel", { ctrlKey: true, deltaY: -2, bubbles: true, cancelable: true });
      act(() => {
        first.dispatchEvent(event);
      });
      expect(event.defaultPrevented).toBe(true);

      unmount();
      slots.forEach((slot) => slot.remove());
    });

    it("keeps occurrence and genre keys distinct when their strings collide", () => {
      const nodes: GenreTreeNode[] = [
        CENTER_NODE,
        { id: "shared", parentId: "pop", name: "Root", itemCount: 2 },
        { id: "left", parentId: "shared", name: "Left", itemCount: 1 },
        { id: "right", parentId: "shared", name: "Right", itemCount: 1 },
        { id: "target-left", parentId: "left", genreId: "shared", name: "Target", itemCount: 1 },
        { id: "target-right", parentId: "right", genreId: "shared", name: "Target", itemCount: 1 },
        { id: "child-left", parentId: "target-left", genreId: "child", name: "Child", itemCount: 0 },
        { id: "child-right", parentId: "target-right", genreId: "child", name: "Child", itemCount: 0 },
      ];
      const { getByRole } = render(
        <GenreTreeWheelRadialPopCore nodes={nodes} focusNodeId="target-left" onFocusChange={vi.fn()} />,
      );
      const crumbs = within(getByRole("navigation", { name: "Breadcrumb" }));
      fireEvent.click(crumbs.getByRole("button", { name: "Alternative paths" }));
      expect(crumbs.getByRole("button", { name: "Root" })).toBeDefined();
      expect(crumbs.getByRole("button", { name: "Right" })).toBeDefined();
      expect(crumbs.getByRole("button", { name: "Target" })).toBeDefined();
    });

    it("marks a single-path breadcrumb passed through renderBreadcrumb as not branching", () => {
      const { getByRole } = render(
        <GenreTreeWheelRadialPopCore
          nodes={DIAMOND}
          focusNodeId="left"
          onFocusChange={vi.fn()}
          renderBreadcrumb={(breadcrumb) => breadcrumb}
        />,
      );
      const nav = getByRole("navigation", { name: "Breadcrumb" });
      expect(nav.classList.contains("gtv-branching-breadcrumb")).toBe(false);
      expect(within(nav).queryByRole("button", { name: "Alternative paths" })).toBeNull();
    });

    it.each([
      ["default placement", undefined],
      ["renderBreadcrumb", (breadcrumb: ReactElement) => breadcrumb],
    ])("draws the host's home icon in the root crumb (%s)", (_placement, renderBreadcrumb) => {
      const onFocusChange = vi.fn();
      const { getByRole, getByTestId } = render(
        <GenreTreeWheelRadialPopCore
          nodes={NODES_WITH_POP}
          focusNodeId="a-core"
          onFocusChange={onFocusChange}
          renderBreadcrumb={renderBreadcrumb}
          breadcrumbHomeIcon={<svg data-testid="home-icon" aria-hidden="true" />}
        />,
      );
      const home = getByRole("button", { name: "All genres" });
      expect(home.contains(getByTestId("home-icon"))).toBe(true);
      fireEvent.click(home);
      expect(onFocusChange).toHaveBeenLastCalledWith(null, "root");
    });

    it("renders the breadcrumb through renderBreadcrumb, and not inside the wheel, when a host supplies it", () => {
      const onFocusChange = vi.fn();
      const target = document.createElement("div");
      document.body.appendChild(target);
      const { container, queryByRole, rerender } = render(
        <GenreTreeWheelRadialPopCore
          nodes={NODES_WITH_POP}
          focusNodeId="a-core"
          onFocusChange={onFocusChange}
          renderBreadcrumb={(breadcrumb) => createPortal(breadcrumb, target)}
        />,
      );
      expect(target.querySelector("nav")!.classList.contains("gtv-wheel-breadcrumb")).toBe(false);
      const crumbs = within(target.querySelector("nav")!);
      expect(crumbs.getAllByRole("button").map((button) => button.getAttribute("aria-label") ?? button.textContent)).toEqual(["All genres", "Rock", "Punk"]);
      fireEvent.click(crumbs.getByRole("button", { name: "Rock" }));
      expect(onFocusChange).toHaveBeenLastCalledWith("root-a", "back");
      expect(container.querySelector(".gtv-wheel-breadcrumb")).toBeNull();

      rerender(
        <GenreTreeWheelRadialPopCore
          nodes={NODES_WITH_POP}
          focusNodeId="a-core"
          onFocusChange={onFocusChange}
          renderBreadcrumb={() => null}
        />,
      );
      expect(target.querySelector("nav")).toBeNull();
      expect(queryByRole("navigation", { name: "Breadcrumb" })).toBeNull();
      target.remove();
    });

    it("selects the focused node from the breadcrumb's current item, even when its pop child is the center", () => {
      const onSelectedNodeChange = vi.fn();
      const { getByRole, rerender } = render(
        <GenreTreeWheelRadialPopCore
          nodes={NODES_WITH_POP}
          focusNodeId="a-core"
          onFocusChange={vi.fn()}
          onSelectedNodeChange={onSelectedNodeChange}
        />,
      );
      const crumbs = () => within(getByRole("navigation", { name: "Breadcrumb" }));
      fireEvent.click(crumbs().getByRole("button", { name: "Punk" }));
      expect(onSelectedNodeChange).toHaveBeenLastCalledWith(expect.objectContaining({ id: "a-core" }));

      const onFocusChange = vi.fn();
      rerender(
        <GenreTreeWheelRadialPopCore
          nodes={NODES_WITH_POP}
          focusNodeId="root-a"
          onFocusChange={onFocusChange}
          selectedNodeId={null}
          onSelectedNodeChange={onSelectedNodeChange}
        />,
      );
      fireEvent.click(crumbs().getByRole("button", { name: "Rock" }));
      expect(onSelectedNodeChange).toHaveBeenLastCalledWith(expect.objectContaining({ id: "root-a" }));

      rerender(
        <GenreTreeWheelRadialPopCore
          nodes={NODES_WITH_POP}
          focusNodeId="root-a"
          onFocusChange={onFocusChange}
          selectedNodeId="root-a"
          onSelectedNodeChange={onSelectedNodeChange}
        />,
      );
      expect(onFocusChange).not.toHaveBeenCalled();
    });

    it("keeps an ancestor with several pop children in the trail", () => {
      const nodes: GenreTreeNode[] = [
        ...NODES_WITH_POP,
        { id: "a-pop-2", parentId: "root-a", name: "Power Pop", itemCount: 1, side: "pop" },
      ];
      const { getByRole } = render(
        <GenreTreeWheelRadialPopCore nodes={nodes} focusNodeId="a-core" onFocusChange={vi.fn()} />,
      );
      const crumbs = within(getByRole("navigation", { name: "Breadcrumb" }));
      expect(crumbs.getAllByRole("button").map((button) => button.getAttribute("aria-label") ?? button.textContent)).toEqual([
        "All genres",
        "Rock",
        "Punk",
      ]);
    });

    it("collapses a long trail behind a button that expands it until the focus changes", () => {
      const nodes: GenreTreeNode[] = [
        ...NODES_WITH_POP,
        { id: "d1", parentId: "a-core-child", name: "Crust", itemCount: 1 },
        { id: "d2", parentId: "d1", name: "D-beat", itemCount: 1 },
        { id: "d3", parentId: "d2", name: "Stenchcore", itemCount: 1 },
        { id: "d4", parentId: "d3", name: "Neocrust", itemCount: 1 },
      ];
      const { getByRole, rerender } = render(
        <GenreTreeWheelRadialPopCore nodes={nodes} focusNodeId="d2" onFocusChange={vi.fn()} />,
      );
      const crumbs = () => within(getByRole("navigation", { name: "Breadcrumb" }));
      expect(crumbs().queryByRole("button", { name: "Rock" })).toBeNull();
      expect(crumbs().queryByRole("button", { name: "Punk" })).toBeNull();
      expect(crumbs().getByRole("button", { name: "Hardcore" })).toBeDefined();
      expect(crumbs().getByRole("button", { name: "Crust" })).toBeDefined();

      const showFullPath = crumbs().getByRole("button", { name: "Show full path" });
      expect(showFullPath.getAttribute("aria-expanded")).toBe("false");
      fireEvent.click(showFullPath);
      expect(crumbs().queryByRole("button", { name: "Show full path" })).toBeNull();
      expect(crumbs().getByRole("button", { name: "Rock" })).toBeDefined();
      expect(crumbs().getByRole("button", { name: "Punk" })).toBeDefined();

      rerender(<GenreTreeWheelRadialPopCore nodes={nodes} focusNodeId="d3" onFocusChange={vi.fn()} />);
      expect(crumbs().getByRole("button", { name: "Show full path" })).toBeDefined();
      expect(crumbs().queryByRole("button", { name: "Rock" })).toBeNull();
    });

    it("forwards clicks on a label-only center's label to its chip", () => {
      const onNodeClick = vi.fn();
      const { container } = render(
        <GenreTreeWheelRadialPopCore
          nodes={NODES_WITH_POP}
          focusNodeId="a-core"
          onFocusChange={vi.fn()}
          onNodeClick={onNodeClick}
        />,
      );
      const label = Array.from(container.querySelectorAll(".gtv-root-label text")).find((el) => el.textContent === "Punk")!;
      fireEvent.click(label);
      expect(onNodeClick).toHaveBeenCalledWith(expect.objectContaining({ id: "a-core" }), expect.anything());
    });

    it("forwards clicks on a ring root's label to its chip", () => {
      const onNodeClick = vi.fn();
      const { container } = render(
        <GenreTreeWheelRadialPopCore
          nodes={NODES_WITH_POP}
          focusNodeId={null}
          onFocusChange={vi.fn()}
          onNodeClick={onNodeClick}
        />,
      );
      const label = Array.from(container.querySelectorAll(".gtv-root-label text")).find((el) => el.textContent === "Rock")!;
      fireEvent.click(label);
      expect(onNodeClick).toHaveBeenCalledWith(expect.objectContaining({ id: "root-a" }), expect.anything());
    });

    it("shows no panel for an unknown selectedNodeId", () => {
      const { container } = render(
        <GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} focusNodeId="root-a" onFocusChange={vi.fn()} selectedNodeId="nope" />,
      );
      expect(container.querySelector(".gtv-info-panel")).toBeNull();
    });
  });

  it("carries a chip's angle across the wrap point so it transitions the short way, not the raw re-wrapped angle", () => {
    // Six roots of equal weight sit at even 60 degree steps: Rock at 90, Blues at 30.
    const names = ["Rock", "Electronic", "Jazz", "Folk", "Metal", "Blues"];
    const nodes: GenreTreeNode[] = [
      CENTER_NODE,
      ...names.flatMap((name, index) => [
        { id: `root-${index}`, parentId: null, name, itemCount: 0 },
        { id: `child-${index}`, parentId: `root-${index}`, name: `${name} child`, itemCount: 0 },
      ]),
    ];
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={nodes} />);
    const angleFor = (name: string) =>
      (chipFor(container, name).closest(".gtv-wheel-slot") as HTMLElement).style.getPropertyValue("--gtv-chip-angle");
    expect(angleFor("Blues")).toBe("30deg");

    // Electronic landing at 90 moves Blues to 330: the short path from 30 is -30.
    fireEvent.click(chipFor(container, "Electronic"));

    expect(angleFor("Blues")).toBe("-30deg");
  });

  it("starts a pan drag from a pointerdown on a wheel chip", () => {
    const { container } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} />);
    const transformDiv = (container.querySelector(".gtv-wheel-stage") as HTMLElement).parentElement as HTMLElement;

    fireEvent.pointerDown(chipFor(container, "Electronic"), { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 80, clientY: 70 });
    fireEvent.pointerUp(window);

    expect(transformDiv.style.transform).toBe("translate(-20px, -30px) scale(1)");
  });

  it("forbids reparenting a node under its own descendants", () => {
    const { container } = render(
      <GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} reparentingNodeId="a-core" />,
    );

    const descendant = container.querySelector("#group-a-core-child") as SVGGElement;
    expect(descendant.className.baseVal).toContain("gtv-node--forbidden");
  });

  it("keeps a rendered node element and calls the latest onNodeClick when a parent rerenders with the same nodes", () => {
    const firstClick = vi.fn();
    const latestClick = vi.fn();
    const { container, rerender } = render(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} onNodeClick={firstClick} />);
    const popGroup = popSectorForRoot(container, "root-a")?.querySelector("#group-a-pop") as SVGGElement;

    rerender(<GenreTreeWheelRadialPopCore nodes={NODES_WITH_POP} onNodeClick={latestClick} />);

    expect(popSectorForRoot(container, "root-a")?.querySelector("#group-a-pop")).toBe(popGroup);
    fireEvent.click(popGroup);
    expect(firstClick).not.toHaveBeenCalled();
    expect(latestClick).toHaveBeenCalledTimes(1);
    expect(latestClick.mock.calls[0][0]).toEqual(expect.objectContaining({ id: "a-pop" }));
  });
});
