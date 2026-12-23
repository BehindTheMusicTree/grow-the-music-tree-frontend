import { useState } from "react";
import { GenreNodeAncestryGraph } from "@behindthemusictree/genre-tree-view";

const nodes = Object.entries({ G: "Selected genre", A: "First parent", B: "Second parent", C: "An ancestor with a long name", D: "Shared ancestor", E: "Another ancestor", F: "Direct root" }).map(([id, name]) => ({ id, name, fill: "#344056", textColor: "#fff" }));
const edges = [["C", "A"], ["D", "A"], ["D", "B"], ["E", "B"], ["A", "G"], ["B", "G"], ["D", "G"], ["F", "G"]].map(([parentId, childId]) => ({ parentId, childId }));

const routingNodes = Object.entries({ L: "Left root", M: "Middle root", R: "Right root", A: "First level", B: "Second level", C: "Third level", G: "Selected genre" }).map(([id, name]) => ({ id, name, fill: "#344056", textColor: "#fff" }));
const routingEdges = [["M", "A"], ["A", "B"], ["B", "C"], ["C", "G"], ["L", "G"], ["M", "G"], ["R", "G"]].map(([parentId, childId]) => ({ parentId, childId }));

const crossingNodes = Object.entries({ X: "Alpha root", Z: "Beta root", Y: "Gamma root", M: "Middle", P: "Parent one", Q: "Parent two", G: "Selected genre" }).map(([id, name]) => ({ id, name, fill: "#344056", textColor: "#fff" }));
const crossingEdges = [["Z", "M"], ["M", "P"], ["Y", "P"], ["X", "Q"], ["P", "G"], ["Q", "G"]].map(([parentId, childId]) => ({ parentId, childId }));

const fanNodes = [...Array.from({ length: 20 }, (_, i) => ({ id: `P${i}`, name: `Parent ${String(i).padStart(2, "0")}` })), { id: "G", name: "Selected genre" }].map((node) => ({ ...node, fill: "#344056", textColor: "#fff" }));
const fanEdges = fanNodes.filter(({ id }) => id !== "G").map(({ id }) => ({ parentId: id, childId: "G" }));

const fixtures = {
  fan: { nodes: fanNodes, edges: fanEdges },
  routing: { nodes: routingNodes, edges: routingEdges },
  crossing: { nodes: crossingNodes, edges: crossingEdges },
};

export function AncestryExample() {
  const [picked, setPicked] = useState<string>();
  const name = new URLSearchParams(window.location.search).get("ancestry");
  const fixture = name === "routing" || name === "crossing" || name === "fan" ? fixtures[name] : { nodes, edges };
  return (
    <main style={{ maxWidth: "36rem", padding: "0.75rem", margin: "auto" }}>
      <GenreNodeAncestryGraph currentId="G" nodes={fixture.nodes} edges={fixture.edges} onSelectNode={setPicked} />
      <output>{picked && `Selected UUID: ${picked}`}</output>
    </main>
  );
}
