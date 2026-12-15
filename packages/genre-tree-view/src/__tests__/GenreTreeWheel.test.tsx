import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import * as d3 from "d3";
import { GenreTreeWheel } from "../GenreTreeWheel";
import { calculateRootAnchorClearance } from "../NodeHelper";
import { CONNECTOR_COLOR, getItemCountRange, TEXT_COLOR } from "../constants";
import type { GenreTreeNode } from "../types";

afterEach(() => {
  cleanup();
});

const NODES: GenreTreeNode[] = [
  { id: "root-a", parentId: null, name: "Rock", itemCount: 5 },
  { id: "a-child", parentId: "root-a", name: "Punk", itemCount: 3 },
  { id: "root-b", parentId: null, name: "Electronic", itemCount: 0 },
  { id: "b-child", parentId: "root-b", name: "Techno", itemCount: 0 },
  { id: "root-c", parentId: null, name: "Jazz", itemCount: 0 },
];

function chipFor(container: HTMLElement, name: string) {
  return Array.from(container.querySelectorAll(".gtv-wheel-chip")).find((el) =>
    el.textContent?.startsWith(name),
  ) as HTMLButtonElement;
}

function getTransformDiv(container: HTMLElement) {
  return (container.querySelector(".gtv-wheel-stage") as HTMLElement).parentElement as HTMLElement;
}

function getScale(div: HTMLElement) {
  const match = div.style.transform.match(/scale\(([^)]+)\)/);
  return match ? Number(match[1]) : NaN;
}

// jsdom's getBoundingClientRect() always returns all-zero rects, which isn't enough to exercise
// fit-to-frame's actual scale computation — this fakes real rects for specific elements, keyed by
// identity since GenreTreeWheel has several DOM nodes of the same tag.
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

describe("GenreTreeWheel", () => {
  it("keeps a white Mainstream Pop chip and its published style readable", () => {
    const nodes: GenreTreeNode[] = [
      { id: "pop", parentId: null, name: "Mainstream Pop", itemCount: 5, tmtId: "tmtg_s0s0qe2xn6" },
      { id: "hyperpop", parentId: "pop", name: "Hyperpop", itemCount: 3 },
    ];
    const onNodeStyleResolverChange = vi.fn();
    const { container } = render(<GenreTreeWheel nodes={nodes} onNodeStyleResolverChange={onNodeStyleResolverChange} />);

    const chip = chipFor(container, "Mainstream Pop");
    expect(chip.style.getPropertyValue("--gtv-chip-color")).toBe("#FFFFFF");
    expect(chip.style.getPropertyValue("--gtv-chip-text-color")).toBe(TEXT_COLOR);
    expect(chip.style.getPropertyValue("--gtv-chip-border-color")).toBe(CONNECTOR_COLOR);
    const resolveStyle = onNodeStyleResolverChange.mock.calls.at(-1)![0];
    expect(resolveStyle(nodes[1])).toEqual({ fill: "#FFFFFF", textColor: TEXT_COLOR });
  });

  it("mutes the chip of a muted root only", () => {
    const nodes = NODES.map((n) => (n.id === "root-a" ? { ...n, muted: true } : n));
    const { container } = render(<GenreTreeWheel nodes={nodes} />);
    expect(chipFor(container, "Rock")!.className).toContain("gtv-wheel-chip--muted");
    expect(chipFor(container, "Jazz")!.className).not.toContain("gtv-wheel-chip--muted");
  });

  it("renders a chip for every root, including the selected one, and only that root's descendant nodes", () => {
    const { container } = render(<GenreTreeWheel nodes={NODES} />);
    expect(container.querySelectorAll(".gtv-wheel-chip").length).toBe(3);
    expect(chipFor(container, "Rock")).toBeTruthy();
    expect(chipFor(container, "Rock")!.className).toContain("gtv-wheel-chip--selected");
    expect(chipFor(container, "Electronic")).toBeTruthy();
    expect(chipFor(container, "Jazz")).toBeTruthy();
    // The selected root's own card is hidden from the SVG tree — its tree grows directly out of
    // its chip (which now carries the same "#group-<id>" id for InfoPanel navigation) — but its
    // descendants still render there.
    const svg = container.querySelector(".gtv-wheel-stage svg:not(.gtv-wheel-backdrop)") as SVGSVGElement;
    expect(svg.querySelector("#group-root-a")).toBeFalsy();
    expect(svg.querySelector("#group-a-child")).toBeTruthy();
    expect(svg.querySelector("#group-root-b")).toBeFalsy();
    expect(svg.querySelector("#group-root-c")).toBeFalsy();
  });

  it("fires onNodeClick with the root node's data when its chip is clicked", () => {
    const onNodeClick = vi.fn();
    const { container } = render(<GenreTreeWheel nodes={NODES} onNodeClick={onNodeClick} />);

    fireEvent.click(chipFor(container, "Electronic"));

    expect(onNodeClick).toHaveBeenCalledTimes(1);
    expect(onNodeClick.mock.calls[0][0]).toEqual(expect.objectContaining({ id: "root-b" }));
  });

  it("does not fire onNodeClick on its chip while a reparent is in progress", () => {
    const onNodeClick = vi.fn();
    const { container } = render(
      <GenreTreeWheel nodes={NODES} reparentingNodeId="root-b" onNodeClick={onNodeClick} />,
    );

    fireEvent.click(chipFor(container, "Electronic"));

    expect(onNodeClick).not.toHaveBeenCalled();
  });

  it("fires onNodeClick with a descendant node's data when its body is clicked", () => {
    const onNodeClick = vi.fn();
    const { container } = render(<GenreTreeWheel nodes={NODES} onNodeClick={onNodeClick} />);

    const nodeGroup = container.querySelector("#group-a-child") as SVGGElement;
    fireEvent.click(nodeGroup);

    expect(onNodeClick).toHaveBeenCalledTimes(1);
    expect(onNodeClick.mock.calls[0][0]).toEqual(expect.objectContaining({ id: "a-child" }));
  });

  it("renders floatingControlsLeading before the zoom buttons, and no slot without it", () => {
    const { container } = render(
      <GenreTreeWheel nodes={NODES} floatingControlsLeading={<span data-testid="leading" />} />,
    );
    const controls = container.querySelector(".gtv-wheel-floating-controls") as HTMLElement;
    const leading = controls.querySelector(".gtv-floating-controls-leading") as HTMLElement;
    expect(leading.querySelector("[data-testid='leading']")).not.toBeNull();
    expect(leading.nextElementSibling?.classList.contains("gtv-zoom-controls")).toBe(true);
    cleanup();
    expect(
      render(<GenreTreeWheel nodes={NODES} />).container.querySelector(".gtv-floating-controls-leading"),
    ).toBeNull();
  });

  it("shows the busy indicator and aria-busy only when busy", () => {
    const { container } = render(<GenreTreeWheel nodes={NODES} busy />);
    expect(container.querySelector(".gtv-wheel-floating-controls [role='status']")?.textContent).toBe("Updating genre tree…");
    expect((container.firstElementChild as HTMLElement).getAttribute("aria-busy")).toBe("true");
    cleanup();
    const idle = render(<GenreTreeWheel nodes={NODES} />).container;
    expect(idle.querySelector("[role='status']")).toBeNull();
  });

  it("lays the floating zoom controls out in a row, with no orientation modifier", () => {
    const { container } = render(<GenreTreeWheel nodes={NODES} showZoomControls="always" />);
    expect(container.querySelector('[role="group"][aria-label="Zoom controls"]')?.classList.contains("flex-row")).toBe(true);
    expect(container.querySelector(".gtv-wheel-floating-controls--horizontal")).toBeNull();
  });

  it("fires onRootSelect on mount with the default root", () => {
    const onRootSelect = vi.fn();
    render(<GenreTreeWheel nodes={NODES} onRootSelect={onRootSelect} />);
    expect(onRootSelect).toHaveBeenCalledWith("root-a");
  });

  it("swaps the visible subtree and fires onRootSelect when a different chip is clicked", () => {
    const onRootSelect = vi.fn();
    const { container } = render(<GenreTreeWheel nodes={NODES} onRootSelect={onRootSelect} />);

    fireEvent.click(chipFor(container, "Electronic"));

    const svg = container.querySelector(".gtv-wheel-stage svg:not(.gtv-wheel-backdrop)") as SVGSVGElement;
    expect(svg.querySelector("#group-root-a")).toBeFalsy();
    expect(svg.querySelector("#group-root-b")).toBeFalsy();
    expect(svg.querySelector("#group-b-child")).toBeTruthy();
    expect(onRootSelect).toHaveBeenLastCalledWith("root-b");
    expect(chipFor(container, "Electronic").className).toContain("gtv-wheel-chip--selected");
    expect(chipFor(container, "Rock").className).not.toContain("gtv-wheel-chip--selected");
  });

  it("updates the wheel's rotation custom property after a click", () => {
    const { container } = render(<GenreTreeWheel nodes={NODES} />);
    const wheel = container.querySelector(".gtv-wheel") as HTMLElement;
    expect(wheel.style.getPropertyValue("--gtv-wheel-rotation")).toBe("0deg");

    fireEvent.click(chipFor(container, "Electronic"));

    expect(wheel.style.getPropertyValue("--gtv-wheel-rotation")).not.toBe("0deg");
  });

  it("still swaps the selected root but leaves the wheel's rotation unchanged when allowWheelRotation is false", () => {
    const onRootSelect = vi.fn();
    const { container } = render(
      <GenreTreeWheel nodes={NODES} onRootSelect={onRootSelect} allowWheelRotation={false} />,
    );
    const wheel = container.querySelector(".gtv-wheel") as HTMLElement;
    const initialRotation = wheel.style.getPropertyValue("--gtv-wheel-rotation");

    fireEvent.click(chipFor(container, "Electronic"));

    expect(wheel.style.getPropertyValue("--gtv-wheel-rotation")).toBe(initialRotation);
    expect(onRootSelect).toHaveBeenLastCalledWith("root-b");
    expect(chipFor(container, "Electronic").className).toContain("gtv-wheel-chip--selected");
  });

  it("falls back to the first remaining root when the selected root disappears from nodes", () => {
    const { container, rerender } = render(<GenreTreeWheel nodes={NODES} />);
    fireEvent.click(chipFor(container, "Jazz"));
    expect(chipFor(container, "Jazz").className).toContain("gtv-wheel-chip--selected");

    const withoutRootC = NODES.filter((n) => n.id !== "root-c");
    rerender(<GenreTreeWheel nodes={withoutRootC} />);

    expect(chipFor(container, "Jazz")).toBeUndefined();
    expect(chipFor(container, "Rock").className).toContain("gtv-wheel-chip--selected");
  });

  it("renders no chips and mounts no subtree when nodes is empty", () => {
    const onRootSelect = vi.fn();
    const { container } = render(<GenreTreeWheel nodes={[]} onRootSelect={onRootSelect} />);
    expect(container.querySelectorAll(".gtv-wheel-chip").length).toBe(0);
    expect(container.querySelectorAll("g.node").length).toBe(0);
    expect(onRootSelect).not.toHaveBeenCalled();
  });

  it("falls back to no selection when every root is removed from nodes", () => {
    const { container, rerender } = render(<GenreTreeWheel nodes={NODES} />);
    rerender(<GenreTreeWheel nodes={[]} />);
    expect(container.querySelectorAll(".gtv-wheel-chip").length).toBe(0);
    expect(container.querySelectorAll("g.node").length).toBe(0);
  });

  it("ctrl+wheel scales the shared stage that anchors both the tree and the wheel", async () => {
    const { container } = render(<GenreTreeWheel nodes={NODES} />);
    const wheelContainer = container.querySelector(".gtv-wheel-container") as HTMLElement;
    const transformDiv = getTransformDiv(container);
    const baseScale = getScale(transformDiv);

    fireEvent.wheel(wheelContainer, { ctrlKey: true, deltaY: -100, clientX: 50, clientY: 50 });

    await waitFor(() => expect(getScale(transformDiv)).toBeGreaterThan(baseScale));
  });

  it("drag-panning the container moves the shared stage that both the tree and wheel sit inside", () => {
    const { container } = render(<GenreTreeWheel nodes={NODES} />);
    const wheelContainer = container.querySelector(".gtv-wheel-container") as HTMLElement;
    const transformDiv = getTransformDiv(container);
    const stage = container.querySelector(".gtv-wheel-stage") as HTMLElement;

    fireEvent.pointerDown(wheelContainer, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 80, clientY: 70 });
    fireEvent.pointerUp(window);

    expect(transformDiv.style.transform).toContain("translate(-20px, -30px)");
    expect(transformDiv.contains(stage.querySelector(".gtv-wheel-tree-anchor"))).toBe(true);
    expect(transformDiv.contains(stage.querySelector(".gtv-wheel"))).toBe(true);
  });

  it("starts a pan drag from a pointerdown on a wheel chip", () => {
    const { container } = render(<GenreTreeWheel nodes={NODES} />);
    const transformDiv = getTransformDiv(container);
    const chip = chipFor(container, "Electronic");

    fireEvent.pointerDown(chip, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 80, clientY: 70 });
    fireEvent.pointerUp(window);

    expect(transformDiv.style.transform).toBe("translate(-20px, -30px) scale(1)");
  });

  it("zoom-in button scales the shared stage, keeping the tree and wheel visually linked", () => {
    const { container } = render(<GenreTreeWheel nodes={NODES} />);
    const transformDiv = getTransformDiv(container);
    const baseScale = getScale(transformDiv);

    fireEvent.click(container.querySelector('[aria-label="Zoom in"]') as HTMLButtonElement);

    expect(getScale(transformDiv)).toBeGreaterThan(baseScale);
  });

  it("renders the zoom buttons inside the floating bottom-right wrapper, out of the host's top-left corner", () => {
    const { container } = render(<GenreTreeWheel nodes={NODES} />);

    for (const name of ["Zoom in", "Zoom out", "Fit to frame"]) {
      const button = within(container).getByRole("button", { name });
      expect(button.closest(".gtv-wheel-floating-controls")).not.toBeNull();
    }
  });

  it("disables the zoom-in button once the maximum scale is reached", () => {
    const { container } = render(<GenreTreeWheel nodes={NODES} />);
    const zoomInButton = container.querySelector('[aria-label="Zoom in"]') as HTMLButtonElement;

    for (let i = 0; i < 30; i++) {
      fireEvent.click(zoomInButton);
    }

    expect(zoomInButton.disabled).toBe(true);
  });

  it("disables the zoom-out button once the minimum scale is reached", () => {
    const { container } = render(<GenreTreeWheel nodes={NODES} />);
    const zoomOutButton = container.querySelector('[aria-label="Zoom out"]') as HTMLButtonElement;

    for (let i = 0; i < 30; i++) {
      fireEvent.click(zoomOutButton);
    }

    expect(zoomOutButton.disabled).toBe(true);
  });

  it("draws the wheel's circle outline", () => {
    const { container } = render(<GenreTreeWheel nodes={NODES} />);
    expect(container.querySelector(".gtv-wheel-circle")).toBeTruthy();
  });

  it("renders an optional center label, and omits it when not provided", () => {
    const { container, rerender } = render(<GenreTreeWheel nodes={NODES} />);
    expect(container.querySelector(".gtv-wheel-center-label")).toBeFalsy();

    rerender(<GenreTreeWheel nodes={NODES} centerLabel="TheMusicTree" />);
    expect(container.querySelector(".gtv-wheel-center-label")?.textContent).toBe("TheMusicTree");
  });

  it("sizes a root's chip from its own itemCount, which is already the subtree total", () => {
    const nodesWithTotals: GenreTreeNode[] = [
      { id: "root-big", parentId: null, name: "Big", itemCount: 9 },
      { id: "big-child", parentId: "root-big", name: "Filled", itemCount: 9 },
      { id: "root-flat", parentId: null, name: "Flat", itemCount: 0 },
    ];
    const { container } = render(<GenreTreeWheel nodes={nodesWithTotals} />);

    expect(parseFloat(chipFor(container, "Big").style.width)).toBeGreaterThan(parseFloat(chipFor(container, "Flat").style.width));
  });

  it("reserves anchor clearance from the selected root's own local subtree size, not the cross-root chip scale", () => {
    // root-a (selected by default, index 0) has a much smaller subtree than root-b — under the
    // cross-root scale used to size the chips, root-a's chip would be near MIN_NODE_HEIGHT, but the
    // hidden root inside its own mounted <GenreTree> always renders at its *local* max regardless of
    // how it compares to root-b. Reserving clearance off the cross-root scale (the bug) would
    // under-reserve space for it, drawing the tree's links into the chip instead of stopping at its
    // edge.
    const nodes: GenreTreeNode[] = [
      { id: "root-a", parentId: null, name: "Small", itemCount: 1 },
      { id: "a-child", parentId: "root-a", name: "SmallChild", itemCount: 1 },
      { id: "root-b", parentId: null, name: "Big", itemCount: 500 },
      { id: "b-child", parentId: "root-b", name: "BigChild", itemCount: 500 },
    ];
    const { container } = render(<GenreTreeWheel nodes={nodes} />);
    const stage = container.querySelector(".gtv-wheel-stage") as HTMLElement;

    const rootItemCountRange = getItemCountRange([{ itemCount: 2 }, { itemCount: 1000 }]);
    const expectedHalfExtent = calculateRootAnchorClearance(d3, [nodes[0], nodes[1]], 2, rootItemCountRange, "HEIGHT");

    expect(stage.style.getPropertyValue("--gtv-wheel-chip-half-height")).toBe(`${expectedHalfExtent}px`);
  });

  it("fit-to-frame button rescales the shared transform to fit the circle and tree anchor", () => {
    const { container } = render(<GenreTreeWheel nodes={NODES} />);
    const wheelContainer = container.querySelector(".gtv-wheel-container") as HTMLElement;
    const circle = container.querySelector(".gtv-wheel-circle") as HTMLElement;
    const transformDiv = getTransformDiv(container);
    const baseScale = getScale(transformDiv);

    const rectSpy = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      if (this === wheelContainer) return makeRect(0, 0, 800, 600);
      if (this === circle) return makeRect(0, 200, 1200, 1200);
      if (this.matches(".gtv-node-rect, .gtv-link")) return makeRect(200, 0, 400, 200);
      return makeRect(0, 0, 0, 0);
    });

    fireEvent.click(container.querySelector('[aria-label="Fit to frame"]') as HTMLButtonElement);

    expect(getScale(transformDiv)).toBeLessThan(baseScale);

    rectSpy.mockRestore();
  });

  it("fit-to-frame is a no-op when no target element is measurable", () => {
    const { container } = render(<GenreTreeWheel nodes={NODES} />);
    const transformDiv = getTransformDiv(container);
    const baseScale = getScale(transformDiv);

    fireEvent.click(container.querySelector('[aria-label="Fit to frame"]') as HTMLButtonElement);

    expect(getScale(transformDiv)).toBe(baseScale);
  });

  describe("node info panel", () => {

    it("ignores an externally-controlled selectedNodeId that matches no node", () => {
      const { container, rerender } = render(
        <GenreTreeWheel nodes={NODES} selectedNodeId={null} />,
      );

      rerender(<GenreTreeWheel nodes={NODES} selectedNodeId="does-not-exist" />);

      expect(container.querySelector(".gtv-info-panel")).toBeFalsy();
      expect(chipFor(container, "Rock").className).toContain("gtv-wheel-chip--selected");
    });

  });

});
