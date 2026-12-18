import { genreMusicSelectionKey, type GenreMusicSelection } from "../../../lib/genre-music-selection";
import type { GenreUuid } from "../../../schemas/ids";
import type { GenreSelection, GenreSelectionMode, GenreSelectionOrdering } from "../../../lib/genre-selection";
import type { GenreScope } from "../../../lib/reference-scope";

/**
 * Isolates a track list by backend, selection, mode and ordering. It sits under the `byGenre` prefix, where pages hold
 * `{ tracks, total, nextPage }` and Grow's optimistic song edits look them up (`editGenreSongPages`). A genre-tree
 * refresh invalidates it through `libraryQueryKeys.reference.songs.all`.
 */
export const genreSelectionTrackQueryKey = (
  scope: GenreScope, baseUrl: string, selection: GenreSelection, mode: GenreSelectionMode, ordering: GenreSelectionOrdering | undefined,
) => [...makeSongQueryKeys(scope).all, baseUrl, "genre", "selection", selection, mode, ordering ?? null] as const;

export const makeSongQueryKeys = (prefix: string) => ({
  all: [`${prefix}Songs`] as const,
  list: (page: number) => [`${prefix}Songs`, "list", page] as const,
  detail: (uuid: string | null) => [`${prefix}Songs`, "detail", uuid] as const,
  history: (uuid: string | null) => [`${prefix}Songs`, "history", uuid] as const,
  search: (params: { q: string; limit?: number; genre?: string; playable?: boolean }) =>
    [`${prefix}Songs`, "search", params] as const,
  // baseUrl keeps distinct backends sharing a scope (e.g. grow and its prototype proxy) apart.
  byGenre: (baseUrl: string, genreUuid: GenreUuid, selection?: GenreMusicSelection) => [`${prefix}Songs`, baseUrl, "genre", genreUuid, ...genreMusicSelectionKey(selection)] as const,
});
