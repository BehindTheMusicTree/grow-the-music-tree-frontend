import { z } from "zod";
import type { GenreTreeNode } from "@behindthemusictree/genre-tree-view";
import type { GenreSelectionCount, GenreSelectionNode } from "@behindthemusictree/grow-core/genre-tree";
import { genreNodeSize, type GenreTreeSizeMetric } from "./size-metric";

// Grow sends side and scene as free strings; the tree renderer only knows these values, so anything else fails here.
const SideSchema = z.enum(["core", "pop"]);
const SceneSchema = z.enum(["commercial", "underground"]);

/** The tree nodes of a set of genres, as every tree renderer and the host's detail panel see them. */
export function toTreeNodes(
  nodes: GenreSelectionNode[],
  countsByGenreId: ReadonlyMap<string | null, GenreSelectionCount>,
  sizeMetric: GenreTreeSizeMetric,
  /** The open artist's footprint: every node outside it is muted. Omit it to mute nothing. */
  focusUuids?: ReadonlySet<string>,
  /** The collapsed root drawn at maximum radius, with its real item count. */
  maxRadiusRootId?: string | null,
): GenreTreeNode[] {
  return nodes.map((node) => ({
    id: node.uuid,
    parentId: node.displayParentId,
    name: node.name,
    itemCount: genreNodeSize(node, countsByGenreId.get(node.uuid), sizeMetric),
    side: node.side ? SideSchema.parse(node.side) : undefined,
    wikidataId: node.wikidataId,
    tmtId: node.tmtId,
    umbrella: node.isUmbrella,
    scene: node.scene ? SceneSchema.parse(node.scene) : undefined,
    muted: focusUuids ? !focusUuids.has(node.uuid) : undefined,
    ...(node.uuid === maxRadiusRootId ? { forceMaxRootRadius: true } : {}),
  }));
}
