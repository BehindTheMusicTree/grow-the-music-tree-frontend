import type { GenreSelectionCount, GenreSelectionNode } from "@behindthemusictree/grow-core/genre-tree";

export type GenreTreeSizeMetric = "songs" | "views";

/** The size of a genre node. Songs come from its grouped count, which sizes as 0 until it loads. */
export const genreNodeSize = (node: GenreSelectionNode, count: GenreSelectionCount | undefined, metric: GenreTreeSizeMetric): number =>
  metric === "songs" ? (count?.catalogueCount ?? 0) : node.viewsCount;
