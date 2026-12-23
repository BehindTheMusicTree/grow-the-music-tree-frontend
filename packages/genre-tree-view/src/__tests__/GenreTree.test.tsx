import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { GenreTree } from "../GenreTree";
import { getGenreTreeColorByTmtId, tintSurface } from "../constants";
import type { GenreTreeNode } from "../types";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mockPointer({ coarse }: { coarse: boolean }) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: coarse && query === "(pointer: coarse)",
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

const TREE: GenreTreeNode[] = [
  { id: "root", parentId: null, name: "Root", itemCount: 5, tmtId: "tmtg_zs7ty43dt0" },
  { id: "child-a", parentId: "root", name: "Child A", itemCount: 2 },
  { id: "child-b", parentId: "root", name: "Child B", itemCount: 0 },
];

describe("GenreTree", () => {
  it("renders one group per node and one link per edge", () => {
    const { container } = render(<GenreTree nodes={TREE} />);
    expect(container.querySelectorAll("g.node").length).toBe(3);
    expect(container.querySelectorAll("path.gtv-link").length).toBe(2);
  });

  it("mutes a muted node and the link into it, still dimming it under a selection", () => {
    const nodes = TREE.map((n) => (n.id === "child-b" ? { ...n, muted: true } : n));
    const { container } = render(<GenreTree nodes={nodes} selectedNodeId="child-a" />);
    const classOf = (id: string) => container.querySelector(`#group-${id}`)!.getAttribute("class")!;
    expect(classOf("child-b")).toContain("gtv-node--muted");
    expect(classOf("child-b")).toContain("gtv-node--dimmed");
    expect(classOf("child-a")).not.toContain("gtv-node--muted");
    expect(container.querySelectorAll("path.gtv-link--muted").length).toBe(1);
  });

  it("renders the busy indicator before the zoom buttons and marks the tree aria-busy only when busy", () => {
    const { container } = render(<GenreTree nodes={TREE} busy />);
    const controls = container.querySelector(".gtv-wheel-floating-controls") as HTMLElement;
    const status = controls.firstElementChild as HTMLElement;
    expect(status.getAttribute("role")).toBe("status");
    expect(status.textContent).toBe("Updating genre tree…");
    expect(status.nextElementSibling?.classList.contains("gtv-zoom-controls")).toBe(true);
    expect((container.firstElementChild as HTMLElement).getAttribute("aria-busy")).toBe("true");
    cleanup();
    const idle = render(<GenreTree nodes={TREE} />).container;
    expect(idle.querySelector("[role='status']")).toBeNull();
    expect((idle.firstElementChild as HTMLElement).hasAttribute("aria-busy")).toBe(false);
  });

  it("renders floatingControlsLeading before the zoom buttons, and no slot without it", () => {
    const { container } = render(
      <GenreTree nodes={TREE} floatingControlsLeading={<span data-testid="leading" />} />,
    );
    const controls = container.querySelector(".gtv-wheel-floating-controls") as HTMLElement;
    const leading = controls.querySelector(".gtv-floating-controls-leading") as HTMLElement;
    expect(leading.querySelector("[data-testid='leading']")).not.toBeNull();
    expect(leading.nextElementSibling?.classList.contains("gtv-zoom-controls")).toBe(true);
    cleanup();
    expect(
      render(<GenreTree nodes={TREE} />).container.querySelector(".gtv-floating-controls-leading"),
    ).toBeNull();
  });

  it("lays the floating zoom controls out in a row, with no orientation modifier", () => {
    const { container } = render(<GenreTree nodes={TREE} showZoomControls="always" />);
    expect(container.querySelector('[role="group"][aria-label="Zoom controls"]')?.classList.contains("flex-row")).toBe(true);
    expect(container.querySelector(".gtv-wheel-floating-controls--horizontal")).toBeNull();
  });

  it("shows only fit on a touch screen under auto, and every zoom button elsewhere", () => {
    const buttons = (showZoomControls: "auto" | "always" | "never", coarse: boolean) => {
      mockPointer({ coarse });
      const { container } = render(<GenreTree nodes={TREE} showZoomControls={showZoomControls} />);
      const names = Array.from(container.querySelectorAll(".gtv-zoom-controls button"), (b) => b.getAttribute("aria-label"));
      cleanup();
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
    vi.stubGlobal("matchMedia", () => ({
      get matches() {
        return coarse;
      },
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    }));
    const { container } = render(<GenreTree nodes={TREE} showZoomControls="auto" />);
    expect(container.querySelectorAll(".gtv-zoom-controls button")).toHaveLength(1);
    coarse = false;
    act(() => listeners.forEach((listener) => listener()));
    expect(container.querySelectorAll(".gtv-zoom-controls button")).toHaveLength(3);
  });

  it("uses the deterministic root-seeded color when rootColor is not provided", () => {
    const { container } = render(<GenreTree nodes={TREE} />);
    const rect = container.querySelector("#group-root .gtv-node-rect") as SVGRectElement;
    expect(rect.getAttribute("fill")).toBe(tintSurface(getGenreTreeColorByTmtId("tmtg_zs7ty43dt0")));
  });

  it("uses the explicit rootColor prop when provided", () => {
    const { container } = render(<GenreTree nodes={TREE} rootColor="#123456" />);
    const rect = container.querySelector("#group-root .gtv-node-rect") as SVGRectElement;
    expect(rect.getAttribute("fill")).toBe(tintSurface("#123456"));
  });

  it("renders no shadow filter for either instance while ELEVATION is disabled", () => {
    const otherTree: GenreTreeNode[] = [{ id: "other-root", parentId: null, name: "Other", itemCount: 1 }];
    const first = render(<GenreTree nodes={TREE} />);
    const second = render(<GenreTree nodes={otherTree} />);

    expect(first.container.querySelector("filter#gtv-card-shadow-root")).toBeFalsy();
    expect(second.container.querySelector("filter#gtv-card-shadow-other-root")).toBeFalsy();

    first.unmount();
    second.unmount();
  });

  it("re-renders stale groups away when the nodes prop changes", () => {
    const { container, rerender } = render(<GenreTree nodes={TREE} />);
    expect(container.querySelector("#group-child-b")).toBeTruthy();

    const trimmedTree: GenreTreeNode[] = [{ id: "root", parentId: null, name: "Root", itemCount: 5 }];
    rerender(<GenreTree nodes={trimmedTree} />);

    expect(container.querySelectorAll("g.node").length).toBe(1);
    expect(container.querySelector("#group-child-b")).toBeFalsy();
  });

  it("fires onNodeClick with the node's data when its body is clicked", () => {
    const onNodeClick = vi.fn();
    const { container } = render(<GenreTree nodes={TREE} onNodeClick={onNodeClick} />);

    const nodeGroup = container.querySelector("#group-child-a") as SVGGElement;
    fireEvent.click(nodeGroup);

    expect(onNodeClick).toHaveBeenCalledTimes(1);
    expect(onNodeClick.mock.calls[0][0]).toEqual(expect.objectContaining({ id: "child-a" }));
  });

  it("reports each occurrence of a shared genre by its own id, with the shared genreId", () => {
    const shared: GenreTreeNode[] = [
      { id: "root", parentId: null, name: "Root", itemCount: 20 },
      { id: "a", parentId: "root", name: "A", itemCount: 10 },
      { id: "b", parentId: "root", name: "B", itemCount: 10 },
      { id: "c-a", parentId: "a", genreId: "c", name: "C", itemCount: 10 },
      { id: "c-b", parentId: "b", genreId: "c", name: "C", itemCount: 10 },
    ];
    const onNodeClick = vi.fn();
    const { container, rerender } = render(<GenreTree nodes={shared} onNodeClick={onNodeClick} />);

    expect(container.querySelectorAll("g.node").length).toBe(5);
    fireEvent.click(container.querySelector("#group-c-a") as SVGGElement);
    fireEvent.click(container.querySelector("#group-c-b") as SVGGElement);

    expect(onNodeClick.mock.calls.map(([node]) => [node.id, node.parentId, node.genreId])).toEqual([
      ["c-a", "a", "c"],
      ["c-b", "b", "c"],
    ]);

    rerender(<GenreTree nodes={shared} selectedNodeId="c-b" onNodeClick={onNodeClick} />);
    expect(container.querySelector("#group-c-b")!.getAttribute("class")).not.toContain("gtv-node--dimmed");
    expect(container.querySelector("#group-c-a")!.getAttribute("class")).toContain("gtv-node--dimmed");
  });

  it("does not fire onNodeClick while a reparent is in progress", () => {
    const onNodeClick = vi.fn();
    const { container } = render(
      <GenreTree nodes={TREE} reparentingNodeId="child-a" onNodeClick={onNodeClick} />,
    );

    const rootGroup = container.querySelector("#group-root") as SVGGElement;
    fireEvent.click(rootGroup);

    expect(onNodeClick).not.toHaveBeenCalled();
  });

  describe("reparenting flow", () => {
    it("adds the reparent-target overlay only on eligible, non-forbidden nodes and forwards the selection", async () => {
      const onReparent = vi.fn();
      const { container } = render(
        <GenreTree nodes={TREE} reparentingNodeId="child-a" onReparent={onReparent} />,
      );

      const rootGroup = container.querySelector("#group-root") as SVGGElement;
      fireEvent.mouseEnter(rootGroup);
      expect(container.querySelector("#select-as-new-parent-group-root")).toBeTruthy();

      const overlayTarget = container.querySelector(
        "#select-as-new-parent-group-root foreignObject",
      ) as SVGForeignObjectElement;
      fireEvent.click(overlayTarget);

      expect(onReparent).toHaveBeenCalledWith("child-a", "root");
    });

    it("does not forbid any node when reparentingNodeId belongs to a different tree instance", () => {
      const { container } = render(<GenreTree nodes={TREE} reparentingNodeId="not-in-this-tree" />);

      const rootGroup = container.querySelector("#group-root") as SVGGElement;
      fireEvent.mouseEnter(rootGroup);
      expect(container.querySelector("#select-as-new-parent-group-root")).toBeTruthy();
    });

    it("excludes the node being reparented and its descendants from the overlay", () => {
      const { container } = render(<GenreTree nodes={TREE} reparentingNodeId="root" />);

      const rootGroup = container.querySelector("#group-root") as SVGGElement;
      fireEvent.mouseEnter(rootGroup);
      expect(container.querySelector("#select-as-new-parent-group-root")).toBeFalsy();

      const childGroup = container.querySelector("#group-child-a") as SVGGElement;
      fireEvent.mouseEnter(childGroup);
      expect(container.querySelector("#select-as-new-parent-group-child-a")).toBeFalsy();
    });

    it("does not add the overlay when no reparent is in progress", () => {
      const { container } = render(<GenreTree nodes={TREE} />);
      const rootGroup = container.querySelector("#group-root") as SVGGElement;
      fireEvent.mouseEnter(rootGroup);
      expect(container.querySelector("#select-as-new-parent-group-root")).toBeFalsy();
    });
  });

  describe("zoom and pan", () => {
    const getTransformDiv = (container: HTMLElement) =>
      (container.querySelector("svg") as SVGSVGElement).parentElement as HTMLElement;

    const getScale = (div: HTMLElement) => {
      const match = div.style.transform.match(/scale\(([^)]+)\)/);
      return match ? Number(match[1]) : NaN;
    };

    // jsdom's getBoundingClientRect() always returns all-zero rects, which isn't enough to
    // exercise fit-to-frame's actual scale computation — this fakes real rects for specific
    // elements, keyed by identity since GenreTree has several DOM nodes of the same tag.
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

    it("ctrl+wheel scales the shared transform, anchored on the cursor", async () => {
      const { container } = render(<GenreTree nodes={TREE} />);
      const wrapper = container.firstChild as HTMLElement;
      const transformDiv = getTransformDiv(container);
      const baseScale = getScale(transformDiv);

      fireEvent.wheel(wrapper, { ctrlKey: true, deltaY: -100, clientX: 50, clientY: 50 });

      await waitFor(() => expect(getScale(transformDiv)).toBeGreaterThan(baseScale));
    });

    it("plain wheel (no ctrlKey) also scales the shared transform, like Google Maps", async () => {
      const { container } = render(<GenreTree nodes={TREE} />);
      const wrapper = container.firstChild as HTMLElement;
      const transformDiv = getTransformDiv(container);
      const baseScale = getScale(transformDiv);

      fireEvent.wheel(wrapper, { deltaY: -100, clientX: 50, clientY: 50 });

      await waitFor(() => expect(getScale(transformDiv)).toBeGreaterThan(baseScale));
    });

    it("does not rescale when a zero delta resolves to the same clamped scale", () => {
      const { container } = render(<GenreTree nodes={TREE} />);
      const wrapper = container.firstChild as HTMLElement;
      const svg = container.querySelector("svg") as SVGSVGElement;
      const baseWidth = svg.getAttribute("width");

      fireEvent.wheel(wrapper, { ctrlKey: true, deltaY: 0 });

      expect(svg.getAttribute("width")).toBe(baseWidth);
    });

    it("drag-panning from empty background moves the shared transform", () => {
      const { container } = render(<GenreTree nodes={TREE} />);
      const svg = container.querySelector("svg") as SVGSVGElement;
      const transformDiv = getTransformDiv(container);

      fireEvent.pointerDown(svg, { button: 0, clientX: 100, clientY: 100 });
      fireEvent.pointerMove(window, { clientX: 80, clientY: 70 });
      fireEvent.pointerUp(window);

      expect(transformDiv.style.transform).toContain("translate(-20px, -30px)");
    });

    it("does not start a pan drag from a pointerdown on a node", () => {
      const { container } = render(<GenreTree nodes={TREE} />);
      const rootGroup = container.querySelector("#group-root") as SVGGElement;
      const scrollBySpy = vi.spyOn(window, "scrollBy").mockImplementation(() => {});

      fireEvent.pointerDown(rootGroup, { button: 0, clientX: 100, clientY: 100 });
      fireEvent.pointerMove(window, { clientX: 80, clientY: 70 });
      fireEvent.pointerUp(window);

      expect(scrollBySpy).not.toHaveBeenCalled();

      scrollBySpy.mockRestore();
    });

    it("ignores a non-primary-button pointerdown", () => {
      const { container } = render(<GenreTree nodes={TREE} />);
      const svg = container.querySelector("svg") as SVGSVGElement;
      const scrollBySpy = vi.spyOn(window, "scrollBy").mockImplementation(() => {});

      fireEvent.pointerDown(svg, { button: 2, clientX: 100, clientY: 100 });
      fireEvent.pointerMove(window, { clientX: 80, clientY: 70 });
      fireEvent.pointerUp(window);

      expect(scrollBySpy).not.toHaveBeenCalled();

      scrollBySpy.mockRestore();
    });

    it("zoom-in button scales the shared transform up, anchored on the viewport center", () => {
      const { container } = render(<GenreTree nodes={TREE} />);
      const transformDiv = getTransformDiv(container);
      const baseScale = getScale(transformDiv);

      fireEvent.click(container.querySelector('[aria-label="Zoom in"]') as HTMLButtonElement);

      expect(getScale(transformDiv)).toBeGreaterThan(baseScale);
    });

    it("zoom-out button scales the shared transform down", () => {
      const { container } = render(<GenreTree nodes={TREE} />);
      const transformDiv = getTransformDiv(container);
      const baseScale = getScale(transformDiv);

      fireEvent.click(container.querySelector('[aria-label="Zoom out"]') as HTMLButtonElement);

      expect(getScale(transformDiv)).toBeLessThan(baseScale);
    });

    it("renders the zoom buttons inside the floating bottom-right wrapper, out of the host's top-left corner", () => {
      const { container } = render(<GenreTree nodes={TREE} />);

      for (const name of ["Zoom in", "Zoom out", "Fit to frame"]) {
        const button = within(container).getByRole("button", { name });
        expect(button.closest(".gtv-wheel-floating-controls")).not.toBeNull();
      }
    });

    it("disables the zoom-in button once the max scale is reached", () => {
      const { container } = render(<GenreTree nodes={TREE} />);
      const zoomIn = container.querySelector('[aria-label="Zoom in"]') as HTMLButtonElement;
      const scrollBySpy = vi.spyOn(window, "scrollBy").mockImplementation(() => {});

      for (let i = 0; i < 20; i++) fireEvent.click(zoomIn);

      expect(zoomIn.disabled).toBe(true);

      scrollBySpy.mockRestore();
    });

    it("disables the zoom-out button once the min scale is reached", () => {
      const { container } = render(<GenreTree nodes={TREE} />);
      const zoomOut = container.querySelector('[aria-label="Zoom out"]') as HTMLButtonElement;
      const scrollBySpy = vi.spyOn(window, "scrollBy").mockImplementation(() => {});

      for (let i = 0; i < 20; i++) fireEvent.click(zoomOut);

      expect(zoomOut.disabled).toBe(true);

      scrollBySpy.mockRestore();
    });

    it("does not start a pan drag from a pointerdown on the zoom controls", () => {
      const { container } = render(<GenreTree nodes={TREE} />);
      const zoomControls = container.querySelector(".gtv-zoom-controls") as HTMLElement;
      const scrollBySpy = vi.spyOn(window, "scrollBy").mockImplementation(() => {});

      fireEvent.pointerDown(zoomControls, { button: 0, clientX: 100, clientY: 100 });
      fireEvent.pointerMove(window, { clientX: 80, clientY: 70 });
      fireEvent.pointerUp(window);

      expect(scrollBySpy).not.toHaveBeenCalled();

      scrollBySpy.mockRestore();
    });

    it("fit-to-frame button rescales the shared transform to fit content larger than the viewport", () => {
      const { container } = render(<GenreTree nodes={TREE} />);
      const wrapper = container.firstChild as HTMLElement;
      const transformDiv = getTransformDiv(container);
      const baseScale = getScale(transformDiv);

      const rectSpy = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
        this: Element,
      ) {
        if (this === wrapper) return makeRect(0, 0, 800, 600);
        if (this.matches(".gtv-node-rect, .gtv-link")) return makeRect(0, 0, 2000, 1500);
        return makeRect(0, 0, 0, 0);
      });

      fireEvent.click(container.querySelector('[aria-label="Fit to frame"]') as HTMLButtonElement);

      expect(getScale(transformDiv)).toBeLessThan(baseScale);

      rectSpy.mockRestore();
    });

    it("fit-to-frame is a no-op when the target element isn't measurable", () => {
      const { container } = render(<GenreTree nodes={TREE} />);
      const transformDiv = getTransformDiv(container);
      const baseScale = getScale(transformDiv);

      fireEvent.click(container.querySelector('[aria-label="Fit to frame"]') as HTMLButtonElement);

      expect(getScale(transformDiv)).toBe(baseScale);
    });

    describe("node info panel", () => {

      it("ignores a selectedNodeId that matches no node", () => {
        const { container, rerender } = render(<GenreTree nodes={TREE} selectedNodeId={null} />);

        rerender(<GenreTree nodes={TREE} selectedNodeId="missing" />);

        expect(container.querySelector(".gtv-info-panel")).toBeFalsy();
      });

      it("leaves the panel to its ancestor when selectedNodeId is set on a non-interactive tree", () => {
        const { container, rerender } = render(
          <GenreTree nodes={TREE} interactive={false} selectedNodeId={null} />,
        );

        rerender(<GenreTree nodes={TREE} interactive={false} selectedNodeId="child-a" />);

        expect(container.querySelector(".gtv-info-panel")).toBeFalsy();
      });
    });
  });
});
