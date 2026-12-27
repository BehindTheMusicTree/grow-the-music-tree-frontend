import type { GenreSelectionEdge, GenreSelectionNode } from "../useGenreSelection";

/** Where a genre is drawn: every path from a declared root to the genre, none preferred over another. */
export interface GenreClassification {
  /** Genres reachable from a declared root, in the order of the tree response. */
  nodesByUuid: ReadonlyMap<string, GenreSelectionNode>;
  /** Parents over all placement edges, including parents that are not reachable themselves. */
  parentIdsByChild: ReadonlyMap<string, readonly string[]>;
  childIdsByParent: ReadonlyMap<string, readonly string[]>;
  /** `${parentUuid}.${childUuid}` of the placement edges of type "succession". */
  successionLinkKeys: ReadonlySet<string>;
  rootIds: readonly string[];
  /** Placement edges between reachable genres. */
  links: readonly { parentId: string; childId: string }[];
}

export interface GenreOccurrence {
  /** Genre uuids from the root to this genre, joined by ".". */
  id: string;
  parentId: string | null;
  genreUuid: string;
  depth: number;
}

export interface GenreOccurrences {
  all: readonly GenreOccurrence[];
  byId: ReadonlyMap<string, GenreOccurrence>;
  idsByGenre: ReadonlyMap<string, readonly string[]>;
}

const PATH_SEPARATOR = ".";

export const occurrenceIdOf = (path: readonly string[]): string => path.join(PATH_SEPARATOR);
export const occurrencePathOf = (occurrenceId: string): string[] => occurrenceId.split(PATH_SEPARATOR);

const isPlacementType = (type: string | null) => type === "classification" || type === "succession";

export function getPlacementParentIds(edges: readonly GenreSelectionEdge[]): ReadonlyMap<string, readonly string[]> {
  const parentIdsByChild = new Map<string, string[]>();
  for (const { childId, parentId, type } of edges) {
    if (!isPlacementType(type)) continue;
    const parents = parentIdsByChild.get(childId);
    if (!parents) parentIdsByChild.set(childId, [parentId]);
    else if (!parents.includes(parentId)) parents.push(parentId);
  }
  return parentIdsByChild;
}

/** Throws on a cycle among placement edges, or on a placement edge naming an unknown genre. */
export function buildGenreClassification(
  nodes: readonly GenreSelectionNode[],
  edges: readonly GenreSelectionEdge[],
): GenreClassification {
  const indexByUuid = new Map<string, number>(nodes.map((node, index) => [node.uuid, index]));
  const parentIdsByChild = getPlacementParentIds(edges);
  const childIdsByParent = new Map<string, string[]>();
  for (const [childId, parentIds] of parentIdsByChild) {
    for (const parentId of parentIds) {
      if (!indexByUuid.has(parentId) || !indexByUuid.has(childId)) {
        throw new Error(`Genre classification edge ${parentId} -> ${childId} names an unknown genre`);
      }
      const children = childIdsByParent.get(parentId);
      if (children) children.push(childId);
      else childIdsByParent.set(parentId, [childId]);
    }
  }
  for (const children of childIdsByParent.values()) {
    children.sort((a, b) => indexByUuid.get(a)! - indexByUuid.get(b)!);
  }

  assertAcyclic(childIdsByParent);

  const rootIds: string[] = nodes
    .filter((node) => !parentIdsByChild.has(node.uuid) && node.classificationRootId === node.uuid && !node.isUnacceptedRoot)
    .map((node) => node.uuid);

  // A Set iterates what is added to it during the iteration.
  const reached = new Set<string>(rootIds);
  for (const uuid of reached) {
    for (const child of childIdsByParent.get(uuid) ?? []) reached.add(child);
  }

  return {
    nodesByUuid: new Map(nodes.filter((node) => reached.has(node.uuid)).map((node) => [node.uuid, node])),
    parentIdsByChild,
    childIdsByParent,
    successionLinkKeys: new Set(
      edges.filter((edge) => edge.type === "succession").map((edge) => occurrenceIdOf([edge.parentId, edge.childId])),
    ),
    rootIds,
    links: Array.from(reached).flatMap((parentId) =>
      (childIdsByParent.get(parentId) ?? []).map((childId) => ({ parentId, childId })),
    ),
  };
}

function assertAcyclic(childIdsByParent: ReadonlyMap<string, readonly string[]>): void {
  const done = new Set<string>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const visit = (uuid: string) => {
    if (done.has(uuid)) return;
    if (onStack.has(uuid)) {
      throw new Error(`Genre classification cycle: ${[...stack.slice(stack.indexOf(uuid)), uuid].join(" -> ")}`);
    }
    onStack.add(uuid);
    stack.push(uuid);
    for (const child of childIdsByParent.get(uuid) ?? []) visit(child);
    stack.pop();
    onStack.delete(uuid);
    done.add(uuid);
  };
  for (const uuid of childIdsByParent.keys()) visit(uuid);
}

/** Every path from a declared root: a genre with several paths occurs once per path. */
export function expandOccurrences({ rootIds, childIdsByParent }: GenreClassification): GenreOccurrences {
  const all: GenreOccurrence[] = [];
  const byId = new Map<string, GenreOccurrence>();
  const idsByGenre = new Map<string, string[]>();
  const add = (genreUuid: string, parent: GenreOccurrence | null) => {
    const occurrence: GenreOccurrence = {
      id: parent ? occurrenceIdOf([parent.id, genreUuid]) : genreUuid,
      parentId: parent?.id ?? null,
      genreUuid,
      depth: parent ? parent.depth + 1 : 0,
    };
    all.push(occurrence);
    byId.set(occurrence.id, occurrence);
    const ids = idsByGenre.get(genreUuid);
    if (ids) ids.push(occurrence.id);
    else idsByGenre.set(genreUuid, [occurrence.id]);
    for (const child of childIdsByParent.get(genreUuid) ?? []) add(child, occurrence);
  };
  for (const root of rootIds) add(root, null);
  return { all, byId, idsByGenre };
}

/** Every genre below `uuid` through any path, not including `uuid`. */
export function getDescendantUuids({ childIdsByParent }: GenreClassification, uuid: string): ReadonlySet<string> {
  const descendants = new Set<string>(childIdsByParent.get(uuid) ?? []);
  for (const descendant of descendants) {
    for (const child of childIdsByParent.get(descendant) ?? []) descendants.add(child);
  }
  return descendants;
}
