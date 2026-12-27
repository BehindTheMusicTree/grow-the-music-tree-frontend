import { useState, type ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { CENTER_NODE_NAME } from "../constants";
import { GenreTreeMergedRadial } from "../GenreTreeMergedRadial";
import type { FocusChangeReason } from "../GenreTreeWheelRadialPopCoreBase";
import type { GenreGraphLink, GenreGraphNode } from "../types";

const node = (id: string, extra: Partial<GenreGraphNode> = {}): GenreGraphNode => ({
  id,
  name: id.toUpperCase(),
  itemCount: 1,
  colorRootId: "r",
  ...extra,
});
const link = (parentId: string, childId: string): GenreGraphLink => ({ parentId, childId });

// r > a, r > b, a > x, b > x, and w > f > x: x has three parents.
const NODES = [node("r"), node("a"), node("b"), node("x"), node("w", { name: "World" }), node("f"), node("y")];
const LINKS = [link("r", "a"), link("r", "b"), link("a", "x"), link("b", "x"), link("w", "f"), link("f", "x"), link("f", "y")];

afterEach(cleanup);

type Props = ComponentProps<typeof GenreTreeMergedRadial>;

function Zoomable({
  initialFocus = null,
  onFocus,
  ...props
}: Omit<Props, "focusNodeId" | "onFocusChange" | "nodes" | "links"> & {
  initialFocus?: string | null;
  onFocus?: (id: string | null, reason: FocusChangeReason) => void;
}) {
  const [focus, setFocus] = useState(initialFocus);
  return (
    <GenreTreeMergedRadial
      {...props}
      nodes={NODES}
      links={LINKS}
      focusNodeId={focus}
      onFocusChange={(id, reason) => {
        onFocus?.(id, reason);
        setFocus(id);
      }}
    />
  );
}

const dot = (container: HTMLElement, id: string) => container.querySelector<SVGGElement>(`#group-${id}`);
const linkCount = (container: HTMLElement, selector = "path.gtv-link:not(.gtv-link--ancestor)") =>
  Array.from(container.querySelectorAll(selector)).reduce(
    (total, path) => total + (path.getAttribute("d")?.match(/M/g)?.length ?? 0),
    0,
  );

describe("GenreTreeMergedRadial", () => {
  it("draws a shared genre once, with a link from each parent", () => {
    const { container } = render(<GenreTreeMergedRadial nodes={NODES} links={LINKS} />);
    expect(container.querySelectorAll("#group-x")).toHaveLength(1);
    expect(container.querySelectorAll(".gtv-wheel-pop-layer g.node")).toHaveLength(NODES.length);
    expect(linkCount(container)).toBe(LINKS.length);
  });

  it("makes only the roots and the focus keyboard targets", () => {
    const { container } = render(<Zoomable initialFocus="a" />);
        expect(dot(container, "a")).toHaveAttribute("role", "button");
    expect(dot(container, "a")).toHaveAttribute("tabindex", "0");
    expect(screen.queryByRole("button", { name: "X" })).not.toBeInTheDocument();
    cleanup();
    render(<GenreTreeMergedRadial nodes={NODES} links={LINKS} />);
    expect(screen.getByRole("button", { name: "R" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "A" })).not.toBeInTheDocument();
  });

  it("selects a clicked genre and highlights every path to it", async () => {
    const onSelectedNodeChange = vi.fn();
    const { container } = render(
      <GenreTreeMergedRadial nodes={NODES} links={LINKS} onSelectedNodeChange={onSelectedNodeChange} />,
    );
    fireEvent.click(dot(container, "x")!);
    // The callback fires before React draws the selection, so wait for the highlight itself.
    await waitFor(() => expect(linkCount(container, "path.gtv-link--ancestor")).toBe(6));
    expect(onSelectedNodeChange).toHaveBeenCalledWith(expect.objectContaining({ id: "x" }));
    expect(dot(container, "x")).not.toHaveClass("gtv-node--dimmed");
    expect(dot(container, "a")).toHaveClass("gtv-node--dimmed-related");
    expect(dot(container, "y")).toHaveClass("gtv-node--dimmed");
  });

  it("selects a root from the keyboard", () => {
    const onSelectedNodeChange = vi.fn();
    render(<GenreTreeMergedRadial nodes={NODES} links={LINKS} onSelectedNodeChange={onSelectedNodeChange} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "R" }), { key: "Enter" });
    expect(onSelectedNodeChange).toHaveBeenCalledWith(expect.objectContaining({ id: "r" }));
  });

  it("zooms on a double-click and goes home from the breadcrumb", () => {
    const onFocus = vi.fn();
    const { container } = render(<Zoomable onFocus={onFocus} />);
    fireEvent.doubleClick(dot(container, "a")!);
    expect(onFocus).toHaveBeenCalledWith("a", "zoom-in");
    expect(dot(container, "x")).not.toBeNull();
    expect(dot(container, "b")).toBeNull();
    expect(linkCount(container)).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "All genres" }));
    expect(onFocus).toHaveBeenCalledWith(null, "root");
    expect(dot(container, "b")).not.toBeNull();
  });

  it("does not zoom into a genre without children", () => {
    const onFocus = vi.fn();
    const { container } = render(<Zoomable onFocus={onFocus} />);
    fireEvent.doubleClick(dot(container, "x")!);
    expect(onFocus).not.toHaveBeenCalled();
  });

  it.each(["x", "unknown"])("rejects the focus %s once and draws the whole graph", (focus) => {
    const onFocusChange = vi.fn();
    const props = { nodes: NODES, links: LINKS, focusNodeId: focus };
    const { container, rerender } = render(<GenreTreeMergedRadial {...props} onFocusChange={onFocusChange} />);
    rerender(<GenreTreeMergedRadial {...props} onFocusChange={(id: string | null, reason: FocusChangeReason) => onFocusChange(id, reason)} />);
    expect(onFocusChange.mock.calls).toEqual([[null, "rejected"]]);
    expect(container.querySelectorAll(".gtv-wheel-pop-layer g.node")).toHaveLength(NODES.length);
  });

  it("folds the collapsible root but keeps what another root reaches", () => {
    const { container } = render(<GenreTreeMergedRadial nodes={NODES} links={LINKS} collapsibleRootId="w" />);
    expect(dot(container, "w")).not.toBeNull();
    expect(dot(container, "f")).toBeNull();
    expect(dot(container, "y")).toBeNull();
    expect(dot(container, "x")).not.toBeNull();
    expect(linkCount(container)).toBe(4);
  });

  it("unfolds for a selection reachable only through the folded root", () => {
    const onCollapsedChange = vi.fn();
    const { container } = render(
      <GenreTreeMergedRadial
        nodes={NODES}
        links={LINKS}
        collapsibleRootId="w"
        selectedNodeId="y"
        onCollapsibleRootCollapsedChange={onCollapsedChange}
      />,
    );
    expect(dot(container, "y")).not.toBeNull();
    expect(onCollapsedChange.mock.calls).toEqual([[false]]);
  });

  it("stays folded for a selection another root reaches", () => {
    const onCollapsedChange = vi.fn();
    const { container } = render(
      <GenreTreeMergedRadial
        nodes={NODES}
        links={LINKS}
        collapsibleRootId="w"
        selectedNodeId="x"
        onCollapsibleRootCollapsedChange={onCollapsedChange}
      />,
    );
    expect(dot(container, "f")).toBeNull();
    expect(onCollapsedChange).not.toHaveBeenCalled();
  });

  it("clears a selection and a zoom that folding takes away", () => {
    const onSelectedNodeChange = vi.fn();
    const onFocusChange = vi.fn();
    const props = {
      nodes: NODES,
      links: LINKS,
      collapsibleRootId: "w",
      selectedNodeId: "y",
      focusNodeId: "f",
      onSelectedNodeChange,
      onFocusChange,
    };
    const { rerender } = render(<GenreTreeMergedRadial {...props} collapsibleRootCollapsed={false} />);
    rerender(<GenreTreeMergedRadial {...props} collapsibleRootCollapsed />);
    expect(onSelectedNodeChange).toHaveBeenCalledWith(null, { reason: "collapse" });
    expect(onFocusChange).toHaveBeenCalledWith(null, "collapse");
  });

  it("resets the zoom for a selection outside it", () => {
    const onFocus = vi.fn();
    const { container, rerender } = render(<Zoomable initialFocus="a" onFocus={onFocus} selectedNodeId={null} />);
    rerender(<Zoomable initialFocus="a" onFocus={onFocus} selectedNodeId="b" />);
    expect(onFocus.mock.calls).toEqual([[null, "search"]]);
    expect(dot(container, "b")).not.toBeNull();
    expect(dot(container, "a")).toHaveClass("gtv-node--dimmed");
  });

  it("drops the highlight when the controlled selection is cleared", () => {
    const { container, rerender } = render(<GenreTreeMergedRadial nodes={NODES} links={LINKS} selectedNodeId="x" />);
    expect(dot(container, "a")).toHaveClass("gtv-node--dimmed-related");
    rerender(<GenreTreeMergedRadial nodes={NODES} links={LINKS} selectedNodeId={null} />);
    expect(container.querySelector(".gtv-node--dimmed, .gtv-node--dimmed-related")).toBeNull();
    expect(linkCount(container, "path.gtv-link--ancestor")).toBe(0);
  });

  it("colors by root, keeps Mainstream Pop white and shades a genre whose parents are all underground", () => {
    const resolve = vi.fn();
    const nodes = [
      node("p", { name: CENTER_NODE_NAME, colorRootId: "p" }),
      node("u", { colorRootId: null, scene: "underground" }),
      node("c", { colorRootId: null }),
      node("m", { colorRootId: null }),
    ];
    render(
      <GenreTreeMergedRadial
        nodes={nodes}
        links={[link("u", "c"), link("u", "m"), link("p", "m")]}
        onNodeStyleResolverChange={resolve}
      />,
    );
    const fill = (i: number) => resolve.mock.calls[0][0](nodes[i]).fill;
    expect(fill(0)).not.toBe(fill(3));
    expect(fill(1)).toBe(fill(2));
    expect(fill(2)).not.toBe(fill(3));
  });
});
