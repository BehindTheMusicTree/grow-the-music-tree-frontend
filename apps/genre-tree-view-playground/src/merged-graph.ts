import type { GenreGraphLink, GenreGraphNode, GenreTreeNode } from "@behindthemusictree/genre-tree-view";
import sharedGraph from "./fixtures/merged-graph.json";
import { loadFixture } from "./playground-fixture";

export type MergedGraph = { nodes: GenreGraphNode[]; links: GenreGraphLink[] };

/** Merges the occurrences of a genre in a path-keyed tree into one node linked to all its parents. */
export function mergeOccurrences(rows: GenreTreeNode[]): MergedGraph {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const genreIdOf = (row: GenreTreeNode) => {
    if (row.genreId === undefined) throw new Error(`Row ${row.id} has no genreId`);
    return row.genreId;
  };
  const rowOf = (id: string) => {
    const row = byId.get(id);
    if (!row) throw new Error(`Unknown parent row ${id}`);
    return row;
  };
  const nodes = new Map<string, GenreGraphNode>();
  const links = new Map<string, GenreGraphLink>();
  for (const row of rows) {
    const id = genreIdOf(row);
    let root = row;
    while (root.parentId !== null) root = rowOf(root.parentId);
    const colorRootId = genreIdOf(root);
    const known = nodes.get(id);
    if (!known) {
      const { name, itemCount, tmtId, scene } = row;
      nodes.set(id, { id, name, itemCount, tmtId, scene, colorRootId });
    } else if (known.colorRootId !== colorRootId) {
      known.colorRootId = null;
    }
    if (row.parentId !== null) {
      const parentId = genreIdOf(rowOf(row.parentId));
      links.set(JSON.stringify([parentId, id]), { parentId, childId: id });
    }
  }
  return { nodes: [...nodes.values()], links: [...links.values()] };
}

/** `?merged` draws the small shared DAG, `?merged=world` the World fixture merged by genre. */
export async function loadMergedGraph(search: string): Promise<MergedGraph> {
  const values = new URLSearchParams(search).getAll("merged");
  if (values.length !== 1 || (values[0] !== "" && values[0] !== "world")) {
    throw new Error(`Expected exactly one merged or merged=world, got: ${values.join(", ")}`);
  }
  return values[0] === "world" ? mergeOccurrences(await loadFixture("world")) : (sharedGraph as MergedGraph);
}
