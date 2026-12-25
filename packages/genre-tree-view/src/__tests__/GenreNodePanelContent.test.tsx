import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { GenreNodeAncestors, GenreNodeFamily, GenreNodeItemCount, useGenreNodeRelations } from "../GenreNodePanelContent";
import { useExposeNodeStyleResolver } from "../use-expose-node-style";
import type { GenreTreeNode } from "../types";

afterEach(cleanup);

const NODES: GenreTreeNode[] = [
  { id: "root", parentId: null, name: "Root", itemCount: 10 },
  { id: "mid", parentId: "root", name: "Mid", itemCount: 5 },
  { id: "leaf-a", parentId: "mid", name: "Leaf A", itemCount: 2 },
  { id: "leaf-b", parentId: "mid", name: "Leaf B", itemCount: 1 },
];
const resolver = (node: GenreTreeNode) => ({ fill: `fill-${node.id}`, textColor: "#fff" });

describe("useGenreNodeRelations", () => {
  it("returns the node with its parent, children and root-first ancestors, each styled", () => {
    const { result } = renderHook(() => useGenreNodeRelations(NODES, "mid", resolver));
    expect(result.current?.node.id).toBe("mid");
    expect(result.current?.fill).toBe("fill-mid");
    expect(result.current?.parentNode?.node.id).toBe("root");
    expect(result.current?.childNodes.map((c) => c.node.id)).toEqual(["leaf-a", "leaf-b"]);
    expect(result.current?.ancestorNodes.map((a) => a.fill)).toEqual(["fill-root"]);
  });

  it("is null for a missing selection, an unknown id, or before the resolver is published", () => {
    expect(renderHook(() => useGenreNodeRelations(NODES, null, resolver)).result.current).toBeNull();
    expect(renderHook(() => useGenreNodeRelations(NODES, "nope", resolver)).result.current).toBeNull();
    expect(renderHook(() => useGenreNodeRelations(NODES, "mid", null)).result.current).toBeNull();
  });

  it("has no parent and no ancestors for a root", () => {
    const { result } = renderHook(() => useGenreNodeRelations(NODES, "root", resolver));
    expect(result.current?.parentNode).toBeNull();
    expect(result.current?.ancestorNodes).toEqual([]);
  });
});

describe("content pieces", () => {
  it("lists ancestors and selects one on click", () => {
    const onSelectNode = vi.fn();
    const r = renderHook(() => useGenreNodeRelations(NODES, "leaf-a", resolver)).result.current!;
    render(<GenreNodeAncestors node={r.node} fill={r.fill} textColor={r.textColor} ancestorNodes={r.ancestorNodes} onSelectNode={onSelectNode} />);
    fireEvent.click(screen.getByRole("button", { name: "Mid" }));
    expect(onSelectNode).toHaveBeenCalledWith("mid");
  });

  it("ends the ancestors lineage on the selected node, not clickable, every dot at one size", () => {
    const r = renderHook(() => useGenreNodeRelations(NODES, "leaf-a", resolver)).result.current!;
    const { container } = render(
      <GenreNodeAncestors node={r.node} fill={r.fill} textColor={r.textColor} ancestorNodes={r.ancestorNodes} onSelectNode={() => {}} />,
    );
    const items = Array.from(container.querySelectorAll("li"));
    expect(items.map((li) => li.textContent)).toEqual(["Root", "Mid", "Leaf A"]);
    expect(items[2].querySelector("button")).toBeNull();
    expect(items[2].querySelector("[aria-current]")).not.toBeNull();
    const dots = Array.from(container.querySelectorAll<HTMLElement>(".gtv-info-panel-mini-dot"));
    expect(dots.map((dot) => dot.style.width)).toEqual(["32px", "32px", "32px"]);
  });

  it("renders no ancestors section for a root", () => {
    const { container } = render(
      <GenreNodeAncestors node={NODES[0]} fill="#000" textColor="#fff" ancestorNodes={[]} onSelectNode={() => {}} />,
    );
    expect(container.textContent).toBe("");
  });

  it("publishes the parent label's measured height so a wrapped label gets its room", () => {
    const r = renderHook(() => useGenreNodeRelations(NODES, "mid", resolver)).result.current!;
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ height: 42 } as DOMRect);
    const { container } = render(
      <GenreNodeFamily node={r.node} fill={r.fill} textColor={r.textColor} parentNodes={r.parentNode ? [r.parentNode] : []} childNodes={r.childNodes} onSelectNode={() => {}} />,
    );
    rect.mockRestore();
    const miniTree = container.querySelector<HTMLElement>(".gtv-info-panel-mini-tree")!;
    expect(miniTree.style.getPropertyValue("--gtv-mini-parent-label-height")).toBe("42px");
  });

  it("publishes the selected node's measured label height so a wrapped name stays inside the section", () => {
    const r = renderHook(() => useGenreNodeRelations(NODES, "mid", resolver)).result.current!;
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ height: 56 } as DOMRect);
    const { container } = render(
      <GenreNodeFamily node={r.node} fill={r.fill} textColor={r.textColor} parentNodes={r.parentNode ? [r.parentNode] : []} childNodes={r.childNodes} onSelectNode={() => {}} />,
    );
    rect.mockRestore();
    const miniTree = container.querySelector<HTMLElement>(".gtv-info-panel-mini-tree")!;
    expect(miniTree.style.getPropertyValue("--gtv-mini-node-label-height")).toBe("56px");
  });

  it("publishes the selected node's measured label width so a parentless node keeps it inside the mini tree", () => {
    const r = renderHook(() => useGenreNodeRelations(NODES, "root", resolver)).result.current!;
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ height: 16, width: 88 } as DOMRect);
    const { container } = render(
      <GenreNodeFamily node={r.node} fill={r.fill} textColor={r.textColor} parentNodes={r.parentNode ? [r.parentNode] : []} childNodes={r.childNodes} onSelectNode={() => {}} />,
    );
    rect.mockRestore();
    const miniTree = container.querySelector<HTMLElement>(".gtv-info-panel-mini-tree")!;
    expect(miniTree.style.getPropertyValue("--gtv-mini-node-label-width")).toBe("88px");
  });

  it("reserves the mini tree's label space from the parent's font size, only when there is a parent", () => {
    const familyOf = (id: string) => {
      const r = renderHook(() => useGenreNodeRelations(NODES, id, resolver)).result.current!;
      const { container } = render(
        <GenreNodeFamily node={r.node} fill={r.fill} textColor={r.textColor} parentNodes={r.parentNode ? [r.parentNode] : []} childNodes={r.childNodes} onSelectNode={() => {}} />,
      );
      return container.querySelector<HTMLElement>(".gtv-info-panel-mini-tree")!;
    };
    expect(familyOf("mid").style.getPropertyValue("--gtv-mini-parent-font-size")).toMatch(/^\d+(\.\d+)?px$/);
    expect(familyOf("root").style.getPropertyValue("--gtv-mini-parent-font-size")).toBe("");
  });

  it("draws every family dot at one size, whatever the selected node's count", () => {
    const related = (id: string, parentId: string | null) => ({
      node: { id, parentId, name: id, itemCount: 1 },
      fill: "#000",
      textColor: "#fff",
    });
    for (const itemCount of [0, 1, 500]) {
      const { container, unmount } = render(
        <GenreNodeFamily
          node={{ id: "self", parentId: "parent", name: "self", itemCount }}
          fill="#000"
          textColor="#fff"
          parentNodes={[related("parent", null)]}
          childNodes={[related("child", "self")]}
          onSelectNode={() => {}}
        />,
      );
      const dots = Array.from(container.querySelectorAll<HTMLElement>(".gtv-info-panel-mini-dot"));
      expect(dots.map((dot) => dot.style.width)).toEqual(["32px", "32px", "32px"]);
      unmount();
    }
  });

  it.each([0, 1, 3])("draws %i parents and reports the clicked one", (count) => {
    const parents = ["Soul", "Disco", "Funk"].slice(0, count).map((name) => ({
      node: { id: name.toLowerCase(), parentId: null, name, itemCount: 1 },
      fill: "#000",
      textColor: "#fff",
    }));
    const onSelectNode = vi.fn();
    render(
      <GenreNodeFamily
        node={{ id: "self", parentId: null, name: "Self", itemCount: 1 }}
        fill="#000"
        textColor="#fff"
        parentNodes={parents}
        childNodes={[]}
        onSelectNode={onSelectNode}
      />,
    );
    const buttons = screen.queryAllByRole("button").filter((button) => button.hasAttribute("title"));
    expect(buttons.map((button) => button.getAttribute("title"))).toEqual(parents.map((parent) => parent.node.name));
    expect(screen.queryByRole("list", { name: "Parents" }) !== null).toBe(count > 1);
    buttons.forEach((button) => fireEvent.click(button));
    expect(onSelectNode.mock.calls).toEqual(parents.map((parent) => [parent.node.id]));
  });

  it("shows the family and selects a child on click", () => {
    const onSelectNode = vi.fn();
    const { result } = renderHook(() => useGenreNodeRelations(NODES, "mid", resolver));
    const r = result.current!;
    render(<GenreNodeFamily node={r.node} fill={r.fill} textColor={r.textColor} parentNodes={r.parentNode ? [r.parentNode] : []} childNodes={r.childNodes} onSelectNode={onSelectNode} />);
    fireEvent.click(screen.getByRole("button", { name: "Leaf B" }));
    expect(onSelectNode).toHaveBeenCalledWith("leaf-b");
    fireEvent.click(screen.getByRole("button", { name: "Root" }));
    expect(onSelectNode).toHaveBeenCalledWith("root");
  });

  describe("overview genres", () => {
    const related = (id: string, parentId: string | null, itemCount: number, isOverview?: boolean) => ({
      node: { id, parentId, name: id, itemCount, isOverview },
      fill: `rgb(${itemCount}, 0, 0)`,
      textColor: "#fff",
    });
    const children = [
      related("a", "self", 3),
      related("ov1", "self", 9, true),
      related("b", "self", 5),
      related("ov2", "self", 1, true),
    ];
    const planet = (node: GenreTreeNode) => (node.isOverview ? <svg data-testid="planet" /> : null);
    const renderFamily = (
      props: { selfOverview?: boolean; parentOverview?: boolean; renderNodeIcon?: typeof planet } = {},
      onSelectNode: (nodeId: string) => void = () => {},
    ) =>
      render(
        <GenreNodeFamily
          node={{ id: "self", parentId: "parent", name: "self", itemCount: 20, isOverview: props.selfOverview }}
          fill="rgb(20, 0, 0)"
          textColor="#fff"
          parentNodes={[related("parent", null, 30, props.parentOverview)]}
          childNodes={children}
          onSelectNode={onSelectNode}
          renderNodeIcon={props.renderNodeIcon}
        />,
      ).container;
    const childNames = (container: HTMLElement) =>
      Array.from(container.querySelectorAll(".gtv-info-panel-mini-tree-children button")).map((b) =>
        b.getAttribute("title"),
      );

    it("lists ordinary children first, then overview ones, each by item count", () => {
      expect(childNames(renderFamily({ renderNodeIcon: planet }))).toEqual(["b", "a", "ov1", "ov2"]);
    });

    it("draws the injected icon in place of an overview child's dot, at its size and colour", () => {
      const onSelectNode = vi.fn();
      const container = renderFamily({ renderNodeIcon: planet }, onSelectNode);
      const icons = Array.from(container.querySelectorAll<HTMLElement>(".gtv-info-panel-mini-icon"));
      expect(icons.map((icon) => icon.closest("button")?.getAttribute("title"))).toEqual(["ov1", "ov2"]);
      expect(icons.map((icon) => icon.querySelector("[data-testid=planet]") !== null)).toEqual([true, true]);
      expect(icons.map((icon) => [icon.style.width, icon.style.height])).toEqual([
        ["32px", "32px"],
        ["32px", "32px"],
      ]);
      expect(icons.map((icon) => icon.style.color)).toEqual(["rgb(9, 0, 0)", "rgb(1, 0, 0)"]);
      expect(container.querySelectorAll(".gtv-info-panel-mini-dot")).toHaveLength(4);
      fireEvent.click(screen.getByRole("button", { name: "ov1" }));
      expect(onSelectNode).toHaveBeenCalledWith("ov1");
    });

    it("draws the icon for an overview parent and an overview selected node too", () => {
      const container = renderFamily({ renderNodeIcon: planet, selfOverview: true, parentOverview: true });
      for (const slot of [".gtv-info-panel-mini-tree-parent", ".gtv-info-panel-mini-tree-current"]) {
        const chip = container.querySelector(slot)!;
        expect(chip.querySelector(".gtv-info-panel-mini-icon [data-testid=planet]")).not.toBeNull();
        expect(chip.querySelector(".gtv-info-panel-mini-dot")).toBeNull();
      }
    });

    it("keeps the dot when the renderer returns a value React draws nothing for", () => {
      for (const empty of [false, true, "", undefined]) {
        const { container, unmount } = render(
          <GenreNodeFamily
            node={{ id: "self", parentId: null, name: "self", itemCount: 1 }}
            fill="#000"
            textColor="#fff"
            parentNodes={[]}
            childNodes={children}
            onSelectNode={() => {}}
            renderNodeIcon={() => empty}
          />,
        );
        expect(container.querySelectorAll(".gtv-info-panel-mini-icon")).toHaveLength(0);
        expect(container.querySelectorAll(".gtv-info-panel-mini-dot")).toHaveLength(5);
        unmount();
      }
    });

    it("keeps every dot without a renderer, still listing overview children last", () => {
      const container = renderFamily();
      expect(container.querySelectorAll(".gtv-info-panel-mini-icon")).toHaveLength(0);
      expect(container.querySelectorAll(".gtv-info-panel-mini-dot")).toHaveLength(6);
      expect(childNames(container)).toEqual(["b", "a", "ov1", "ov2"]);
    });
  });

  it("shows the item count with its label", () => {
    render(<GenreNodeItemCount node={NODES[1]} label="Tracks" />);
    expect(screen.getByText("Tracks")).toBeTruthy();
    expect(screen.getByText("5")).toBeTruthy();
  });
});

describe("useExposeNodeStyleResolver", () => {
  it("publishes one stable function that always reads the latest resolver", () => {
    const onChange = vi.fn();
    const { rerender } = renderHook(({ r }) => useExposeNodeStyleResolver(onChange, r), {
      initialProps: { r: resolver },
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    const published = onChange.mock.calls[0][0];
    rerender({ r: () => ({ fill: "next", textColor: "#000" }) });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(published(NODES[0])).toEqual({ fill: "next", textColor: "#000" });
  });

  it("does nothing without a listener", () => {
    expect(() => renderHook(() => useExposeNodeStyleResolver(undefined, resolver))).not.toThrow();
  });
});
