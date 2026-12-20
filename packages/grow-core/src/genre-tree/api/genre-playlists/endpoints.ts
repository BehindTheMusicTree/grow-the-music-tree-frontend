import type { GenrePlaylistUuid } from "../../schemas/ids";

/**
 * "Genre playlists" (backend path `genre-playlists/`) are the item-count-bearing nodes that back
 * the genre tree view — not to be confused with a Spotify-library "playlist" feature (out of scope
 * for this package).
 */
export const genrePlaylistEndpoints = {
  reference: {
    list: () => "genre-playlists/",
    detail: (uuid: GenrePlaylistUuid) => `genre-playlists/${uuid}/`,
    tracks: (uuid: GenrePlaylistUuid) => `genre-playlists/${uuid}/tracks/`,
    create: () => "genre-playlists/",
    update: (uuid: GenrePlaylistUuid) => `genre-playlists/${uuid}/`,
    delete: (uuid: GenrePlaylistUuid) => `genre-playlists/${uuid}/`,
    tree: () => "genre-playlists/tree/",
  },
};
