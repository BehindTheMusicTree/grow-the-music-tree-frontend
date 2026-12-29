import type { GenreCatalogueCounts, SubgenreScope } from "../schemas/genre-music";

export type GenreMusicSelection =
  | { coverage: "genreOnly"; subgenres?: never }
  | { coverage: "genreAndSubgenres"; subgenres: SubgenreScope };

export type GenreMusicCounts = Pick<GenreCatalogueCounts, "genreOnlyTracksCount" | "genreAndSubgenresTracksCount">;

/** What a genre plays and counts when the user has not chosen a coverage. */
export const DEFAULT_GENRE_MUSIC_SELECTION: GenreMusicSelection = { coverage: "genreAndSubgenres", subgenres: "all" };

export function genreMusicCount(counts: GenreMusicCounts, selection = DEFAULT_GENRE_MUSIC_SELECTION): number {
  if (selection.coverage === "genreOnly") return counts.genreOnlyTracksCount;
  const scopes = counts.genreAndSubgenresTracksCount;
  if (selection.subgenres === "all") return scopes.all;
  if (!("global" in scopes)) throw new Error("Regional genres only support all subgenres");
  return scopes[selection.subgenres];
}

export function genreMusicQueryParams(selection?: GenreMusicSelection): Record<string, string> {
  if (!selection) return {};
  return selection.coverage === "genreOnly"
    ? { coverage: "genre_only" as const }
    : { coverage: "genre_and_subgenres" as const, subgenres: selection.subgenres };
}

export function genreMusicSelectionKey(selection?: GenreMusicSelection): readonly string[] {
  return selection ? [selection.coverage, ...(selection.coverage === "genreAndSubgenres" ? [selection.subgenres] : [])] : [];
}
