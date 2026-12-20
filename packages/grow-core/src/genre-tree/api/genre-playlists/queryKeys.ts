import type { GenrePlaylistUuid } from "../../schemas/ids";

export const genrePlaylistQueryKeys = {
  // Shared by any number of backends that all use the reference tree; baseUrl is threaded into
  // these keys so their cache entries don't collide.
  reference: {
    all: ["referenceGenrePlaylists"] as const,
    list: (baseUrl: string, page: number) => ["referenceGenrePlaylists", baseUrl, "list", page] as const,
    full: (baseUrl: string) => ["referenceGenrePlaylists", baseUrl, "full"] as const,
    detail: (baseUrl: string, uuid: GenrePlaylistUuid) => ["referenceGenrePlaylists", baseUrl, uuid] as const,
  },
};
