import type { V1LibrarySongsSelectionRetrieveData } from "@behindthemusictree/grow-api";
import type { GenreUuid } from "../schemas/ids";
import { CriteriaMinimumSchema, type CriteriaMinimum } from "../schemas/criteria/minimum";
import type { GenreSelectionNode } from "../useGenreSelection";
import { genreMusicQueryParams, type GenreMusicSelection } from "./genre-music-selection";

export type GenreSelection = {
  artistUuid?: string;
} & (
  | { genre: GenreUuid; selection?: GenreMusicSelection }
  | { genre: "genreless"; selection?: never }
);

export type GenreSelectionMode = "catalogue" | "playable";

export type GenreSelectionOrdering = NonNullable<V1LibrarySongsSelectionRetrieveData["query"]["ordering"]>;

/**
 * The coverage a reference genre plays when the user has not chosen one. Only the global tree offers global
 * subgenres; regional trees support all subgenres alone.
 */
export function defaultGenreSelectionMusic(treeName: string): GenreMusicSelection {
  return { coverage: "genreAndSubgenres", subgenres: treeName === "global" ? "global" : "all" };
}

/** The genre a selection node names, in the shape the create and rename popups take. Fails on a malformed node. */
export function toCriteriaMinimum(node: GenreSelectionNode): CriteriaMinimum {
  return CriteriaMinimumSchema.parse({ uuid: node.uuid, name: node.name, side: node.side, wikidataId: node.wikidataId });
}

export function genreSelectionParams({ genre, selection, artistUuid }: GenreSelection) {
  return { genre, ...(artistUuid ? { artist: artistUuid } : {}), ...genreMusicQueryParams(selection) };
}

export function genreSelectionTrackParams(
  selection: GenreSelection,
  mode: GenreSelectionMode,
  page: { pageSize: number; from?: string; cursor?: string; withTotal?: boolean; ordering?: GenreSelectionOrdering },
) {
  return {
    ...genreSelectionParams(selection),
    page_size: page.pageSize,
    ...(mode === "playable" ? { playable: true } : { playable_first: true }),
    ...(page.ordering && { ordering: page.ordering }),
    // The cursor already encodes the starting position. Grow rejects `from` with `cursor`.
    ...(page.cursor ? { cursor: page.cursor } : {
      ...(page.from && { from: page.from }),
      ...(page.withTotal && { with_total: true }),
    }),
  } satisfies V1LibrarySongsSelectionRetrieveData["query"];
}

export function getGenreSelectionCursor(next: string | null): string | null {
  if (next === null) return null;
  // Use only the cursor; the backend may return its own origin instead of the injected proxy URL.
  const url = new URL(next, "https://selection.invalid");
  const cursor = url.searchParams.get("cursor");
  if (!cursor || url.searchParams.getAll("cursor").length !== 1) {
    throw new Error("Invalid continuation in genre selection response");
  }
  return cursor;
}
