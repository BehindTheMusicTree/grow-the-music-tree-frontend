import type { GenreNodeRelations, GenreNodeStyle } from "@behindthemusictree/genre-tree-view";
import { toGenreUuid, type GenreUuid } from "@behindthemusictree/grow-core/genre-tree";

/** How the tree draws the selected genre and its relatives, keyed by genre uuid. */
export function toGenreNodeStyles(relations: GenreNodeRelations | null): ReadonlyMap<GenreUuid, GenreNodeStyle> {
  const styles = new Map<GenreUuid, GenreNodeStyle>();
  if (!relations) return styles;
  const drawn = [relations, relations.parentNode, ...relations.childNodes, ...relations.ancestorNodes];
  for (const entry of drawn) {
    const genreUuid = entry && toGenreUuid(entry.node.genreId ?? entry.node.id);
    if (entry && genreUuid) styles.set(genreUuid, { fill: entry.fill, textColor: entry.textColor });
  }
  return styles;
}
