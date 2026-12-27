import {
  expandOccurrences,
  occurrencePathOf,
  type GenreClassification,
} from "@behindthemusictree/grow-core/genre-tree";
import type { GenreTreeLayout } from "@behindthemusictree/grow-ui/genre-tree";

export const pathEndsAt = (path: string, genreUuid: string | null) => occurrencePathOf(path).at(-1) === genreUuid;

/** Whether `path` leads from a declared root to `genreUuid` through placement edges. */
export function isGenrePath(
  { rootIds, childIdsByParent }: GenreClassification,
  path: string,
  genreUuid: string | null,
): boolean {
  const uuids = occurrencePathOf(path);
  return (
    pathEndsAt(path, genreUuid) &&
    rootIds.includes(uuids[0]) &&
    uuids.slice(1).every((uuid, index) => childIdsByParent.get(uuids[index])?.includes(uuid))
  );
}

/** The zoom of one layout as the other names it; null when the genre has several places in the duplicates layout. */
export function zoomForLayout(
  classification: GenreClassification,
  zoom: string,
  layout: GenreTreeLayout,
): string | null {
  const uuid = occurrencePathOf(zoom).at(-1)!;
  if (layout === "merged") return uuid;
  const ids = expandOccurrences(classification).idsByGenre.get(uuid);
  return ids?.length === 1 ? ids[0] : null;
}
