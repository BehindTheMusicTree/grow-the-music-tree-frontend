import { z } from "zod";
import type { GenreGraphNode, GenreTreeNode } from "@behindthemusictree/genre-tree-view";
import type {
  GenreClassification,
  GenreOccurrences,
  GenreSelectionCount,
  GenreSelectionNode,
} from "@behindthemusictree/grow-core/genre-tree";
import { genreNodeSize, type GenreTreeSizeMetric } from "./size-metric";

// Grow sends side and scene as free strings; the tree renderer only knows these values, so anything else fails here.
const SideSchema = z.enum(["core", "pop"]);
const SceneSchema = z.enum(["commercial", "underground"]);

type NodeContext = {
  countsByGenreId: ReadonlyMap<string | null, GenreSelectionCount>;
  sizeMetric: GenreTreeSizeMetric;
  /** The open artist's footprint: every node outside it is muted. Omit it to mute nothing. */
  focusUuids?: ReadonlySet<string>;
};

/** What a genre looks like in either layout. */
function toNodeContent(genre: GenreSelectionNode, { countsByGenreId, sizeMetric, focusUuids }: NodeContext) {
  return {
    name: genre.name,
    itemCount: genreNodeSize(genre, countsByGenreId.get(genre.uuid), sizeMetric),
    wikidataId: genre.wikidataId,
    tmtId: genre.tmtId,
    umbrella: genre.isUmbrella,
    scene: genre.scene ? SceneSchema.parse(genre.scene) : undefined,
    muted: focusUuids ? !focusUuids.has(genre.uuid) : undefined,
  };
}

/** One tree node per occurrence, as the duplicates renderer and the detail panel see them. */
export function toTreeNodes(
  occurrences: GenreOccurrences,
  classification: GenreClassification,
  countsByGenreId: NodeContext["countsByGenreId"],
  sizeMetric: GenreTreeSizeMetric,
  focusUuids?: ReadonlySet<string>,
): GenreTreeNode[] {
  return occurrences.all.map(({ id, parentId, genreUuid, depth }) => {
    const genre = classification.nodesByUuid.get(genreUuid)!;
    return {
      ...toNodeContent(genre, { countsByGenreId, sizeMetric, focusUuids }),
      id,
      parentId,
      genreId: genreUuid,
      side: depth === 1 && genre.side ? SideSchema.parse(genre.side) : undefined,
    };
  });
}

/** One node per placed genre, as the merged renderer sees them. */
export function toGraphNodes(
  classification: GenreClassification,
  countsByGenreId: NodeContext["countsByGenreId"],
  sizeMetric: GenreTreeSizeMetric,
  focusUuids?: ReadonlySet<string>,
): GenreGraphNode[] {
  return Array.from(classification.nodesByUuid.values(), (genre) => ({
    ...toNodeContent(genre, { countsByGenreId, sizeMetric, focusUuids }),
    id: genre.uuid,
    colorRootId:
      genre.classificationRootId && classification.nodesByUuid.has(genre.classificationRootId)
        ? genre.classificationRootId
        : null,
  }));
}
