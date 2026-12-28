import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { GenreNodeAncestryGraph } from "../../GenreNodeAncestryGraph";
import { assignTurnSlots, layoutAncestry } from "../../ancestry-layout";
import { countAncestryCrossings } from "../../ancestry-ordering";

const nodes = ["G", "A", "B", "C", "D"].map((id) => ({ id, name: id, fill: "#000", textColor: "#fff" }));
const edges = [["C", "A"], ["D", "A"], ["D", "B"], ["A", "G"], ["B", "G"]].map(([parentId, childId]) => ({ parentId, childId }));

const layout = (relations = edges) => layoutAncestry("G", nodes, relations);

describe("GenreNodeAncestryGraph", () => {
  it("joins branches at a single ancestor and leaves the current genre at the bottom", () => {
    const onSelectNode = vi.fn();
    const { container } = render(<GenreNodeAncestryGraph currentId="G" nodes={nodes} edges={edges} onSelectNode={onSelectNode} />);
    expect(screen.getAllByRole("listitem").map((item) => item.textContent?.[0])).toEqual(["C", "D", "A", "B", "G"]);
    expect(screen.getAllByRole("button", { name: "D" })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "A" })).toHaveAccessibleDescription("Parents: C, D");
    expect(screen.getByRole("button", { name: "B" })).toHaveAccessibleDescription("Parents: D");
    expect(screen.queryByRole("button", { name: "G" })).toBeNull();
    expect(container.querySelectorAll("svg[aria-hidden] path.gtv-ancestry-edge")).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: "D" }));
    expect(onSelectNode).toHaveBeenCalledWith("D");
  });

  it("draws the host icon on the current genre only", () => {
    render(<GenreNodeAncestryGraph currentId="G" currentIcon={<svg role="img" aria-label="Globe" />} nodes={nodes} edges={edges} onSelectNode={vi.fn()} />);
    expect(screen.getAllByRole("img", { name: "Globe", hidden: true })).toHaveLength(1);
    expect(screen.getAllByRole("listitem").at(-1)).toContainElement(screen.getByRole("img", { name: "Globe", hidden: true }));
  });

  it("keeps shortcut edges and sorts independently of input order", () => {
    const relations = [...edges, { parentId: "D", childId: "G" }];
    const result = layout(relations);
    expect(result.rows.map((row) => row.map(({ id }) => id))).toEqual([["C", "D"], ["A", "B"], ["G"]]);
    expect(result.links.filter(({ lane }) => lane !== null)).toEqual([{ parentId: "D", childId: "G", lane: { side: "right", index: 0 } }]);
    expect(layoutAncestry("G", [...nodes].reverse(), [...relations].reverse()).links).toEqual(result.links);
  });

  it("aligns roots at the top even when their paths to the current genre have different lengths", () => {
    const relations = [...edges, { parentId: "E", childId: "B" }, { parentId: "F", childId: "G" }, { parentId: "X", childId: "D" }];
    const graphNodes = [...nodes, ...["E", "F", "X"].map((id) => ({ ...nodes[0], id, name: id }))];
    const result = layoutAncestry("G", graphNodes, relations);
    expect(result.rows.map((row) => row.map(({ id }) => id))).toEqual([["C", "F", "X", "E"], ["D"], ["A", "B"], ["G"]]);
    expect(countAncestryCrossings(result.rows, result.parentsByChild)).toBe(1);
    expect(result.links).toHaveLength(relations.length);
    expect(result.links.filter(({ lane }) => lane !== null)).toEqual([
      { parentId: "C", childId: "A", lane: { side: "left", index: 0 } },
      { parentId: "E", childId: "B", lane: { side: "right", index: 0 } },
      { parentId: "F", childId: "G", lane: { side: "left", index: 1 } },
    ]);
    expect(result.links.map(({ parentId, childId }) => ({ parentId, childId }))).toEqual(
      expect.arrayContaining(relations),
    );
  });

  it("routes the Americas to the right of the Mediterranean without crossing the European branch", () => {
    const relations = [
      ["World", "Europe"], ["Europe", "Western Europe"], ["World", "the Americas"], ["World", "Mediterranea"],
      ["Western Europe", "France"], ["Mediterranea", "France"], ["the Americas", "South America"], ["the Americas", "the Caribbean"],
      ["France", "Guiana"], ["South America", "Guiana"], ["the Caribbean", "Guiana"],
    ].map(([parentId, childId]) => ({ parentId, childId }));
    const ids = new Set(relations.flatMap(({ parentId, childId }) => [parentId, childId]));
    const graph = layoutAncestry("Guiana", Array.from(ids, (id) => ({ ...nodes[0], id, name: id })), relations);
    expect(countAncestryCrossings(graph.rows, graph.parentsByChild)).toBe(0);
    expect(graph.links.filter(({ lane }) => lane).map(({ childId, lane }) => [childId, lane?.side])).toEqual([
      ["Mediterranea", "left"], ["the Americas", "right"],
    ]);
  });

  it("gives lanes from opposite sides distinct turn slots when they end in the same row", () => {
    const names = { X: "a", Z: "b", Y: "c", M: "m", P: "p", Q: "q", G: "g" };
    const crossingNodes = Object.entries(names).map(([id, name]) => ({ id, name, fill: "#000", textColor: "#fff" }));
    const relations = [["Z", "M"], ["M", "P"], ["Y", "P"], ["X", "Q"], ["P", "G"], ["Q", "G"]].map(([parentId, childId]) => ({ parentId, childId }));
    const result = layoutAncestry("G", crossingNodes, relations);
    expect(result.rows.map((row) => row.map(({ id }) => id))).toEqual([["X", "Z", "Y"], ["M"], ["Q", "P"], ["G"]]);
    expect(result.links.filter(({ lane }) => lane !== null)).toEqual([
      { parentId: "X", childId: "Q", lane: { side: "left", index: 0 } },
      { parentId: "Y", childId: "P", lane: { side: "right", index: 0 } },
    ]);
    expect(countAncestryCrossings(result.rows, result.parentsByChild)).toBe(0);
    expect(countAncestryCrossings([[...result.rows[0]], result.rows[1], [result.rows[2][1], result.rows[2][0]], result.rows[3]], result.parentsByChild)).toBe(2);
    expect(layoutAncestry("G", [...crossingNodes].reverse(), [...relations].reverse()).rows).toEqual(result.rows);
    expect(result.turnSlots).toBe(2);
  });

  it("counts lanes per side and per row gap, splitting a centred parent between sides", () => {
    const names = { L: "Left root", M: "Middle root", R: "Right root", A: "First level", B: "Second level", C: "Third level", G: "Selected genre" };
    const routingNodes = Object.entries(names).map(([id, name]) => ({ id, name, fill: "#000", textColor: "#fff" }));
    const relations = [["M", "A"], ["A", "B"], ["B", "C"], ["C", "G"], ["L", "G"], ["M", "G"], ["R", "G"]].map(([parentId, childId]) => ({ parentId, childId }));
    const result = layoutAncestry("G", routingNodes, relations);
    expect(result.links.find(({ parentId, childId }) => parentId === "M" && childId === "G")?.lane).toEqual({ side: "right", index: 0 });
    expect(result.laneCounts).toEqual({ left: 1, right: 2 });
    expect(result.turnSlots).toBe(3);
  });

  it("orders turn slots from the longest horizontal run to the shortest, then by key", () => {
    expect(assignTurnSlots([{ key: "a", from: 0, to: 10 }, { key: "b", from: 50, to: 5 }, { key: "c", from: 8, to: 10 }])).toEqual(
      new Map([["b", 0], ["a", 1], ["c", 2]]),
    );
    expect(assignTurnSlots([{ key: "y", from: 0, to: 4 }, { key: "x", from: 9, to: 5 }])).toEqual(new Map([["x", 0], ["y", 1]]));
  });

  it("keeps homonyms separate and hides a root's empty section", () => {
    const { rerender } = render(<GenreNodeAncestryGraph currentId="G" nodes={nodes.map((node) => ["C", "D"].includes(node.id) ? { ...node, name: "Same" } : node)} edges={edges} onSelectNode={vi.fn()} />);
    expect(within(screen.getByRole("list")).getAllByRole("button", { name: "Same" })).toHaveLength(2);
    rerender(<GenreNodeAncestryGraph currentId="G" nodes={nodes.slice(0, 1)} edges={[]} onSelectNode={vi.fn()} />);
    expect(screen.queryByText("Ancestors")).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Genre ancestry" })).not.toBeInTheDocument();
  });

  it("rejects unknown endpoints, disconnected nodes and cycles", () => {
    expect(() => layout([...edges, { parentId: "unknown", childId: "G" }])).toThrow("Unknown ancestry endpoint");
    expect(() => layout(edges.slice(1))).toThrow("Disconnected ancestry");
    expect(() => layout([...edges, { parentId: "A", childId: "D" }])).toThrow("Cyclic ancestry");
  });
});
