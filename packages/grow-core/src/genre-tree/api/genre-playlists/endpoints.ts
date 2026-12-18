import type { GenrePlaylistUuid } from "../../schemas/ids";

/**
 * "Genre playlists" (backend path `genre-playlists/`) are the item-count-bearing nodes that back
 * the genre tree view — not to be confused with a Spotify-library "playlist" feature (out of scope
 * for this package). Scope-parameterized identically for grow's reference tree and personal trees.
 */
const makeGenrePlaylistEndpoints = (prefix: string) => ({
  list: () => `${prefix}genre-playlists/`,
  detail: (uuid: GenrePlaylistUuid) => `${prefix}genre-playlists/${uuid}/`,
  tracks: (uuid: GenrePlaylistUuid) => `${prefix}genre-playlists/${uuid}/tracks/`,
  create: () => `${prefix}genre-playlists/`,
  update: (uuid: GenrePlaylistUuid) => `${prefix}genre-playlists/${uuid}/`,
  delete: (uuid: GenrePlaylistUuid) => `${prefix}genre-playlists/${uuid}/`,
});

export const genrePlaylistEndpoints = {
  me: makeGenrePlaylistEndpoints("me/"),
  reference: { ...makeGenrePlaylistEndpoints(""), tree: () => "genre-playlists/tree/" },
};
