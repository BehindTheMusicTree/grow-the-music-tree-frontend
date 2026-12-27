// Data hooks + view state
export * from "./useGenre";
export * from "./useArtist";
export * from "./useArtistSearch";
export * from "./useSong";
export * from "./useSongHistory";
export * from "./useSongSearch";
export * from "./useGenreSearch";
export * from "./useGenreRemoteSearch";
export * from "./useRemoteSearch";
export * from "./useSearchQueryState";
export * from "./useRegionGenreLexicon";
export * from "./useGenreTreeViewState";
export * from "./useVisibleGenres";
export * from "./useGenreSelection";
export * from "./lib/genre-selection";
export * from "./lib/classification";
export * from "./lib/reference-scope";

// Playback/track-list plumbing
export * from "./TrackListContext";
export * from "./TrackListSidebarVisibilityContext";
export { ArtistNames } from "./ArtistNames";
export type { RenderArtistLink } from "./ArtistNames";
export type { RenderSongLink } from "./song-link";
export type { RenderPlaceLink } from "./place-link";
// Models
export {
  default as TrackList,
  TrackListFromTrack,
  TrackListFromArtist,
} from "./models/TrackList";
export {
  default as TrackListOrigin,
  TrackListOriginFromTrack,
  TrackListOriginFromArtist,
  TrackListOriginFromGenreCatalogue,
  TrackListOriginFromGenreSelection,
} from "./models/TrackListOrigin";
export type { ArtistTrackListOriginInput, ArtistSongsOrdering } from "./models/TrackListOrigin";
export * from "./models/TrackListOriginType";

// Schemas / domain types
export * from "./schemas/uuid-resource";
export * from "./schemas/ids";
export * from "./schemas/genre-music";
export * from "./schemas/artist-minimum";
export * from "./schemas/commons-image";
export * from "./schemas/artist-detailed";
export * from "./schemas/album-minimum";
export * from "./schemas/reference";
export * from "./schemas/mb-artist";
export * from "./schemas/mb-recording";
export * from "./schemas/criteria/minimum";
export * from "./schemas/criteria/simple";
export * from "./schemas/criteria/detailed";
export * from "./schemas/criteria/overview";
export * from "./schemas/criteria/creation";
export * from "./schemas/criteria/update";
export * from "./schemas/criteria/lineage-rel/without-ascendant";
export * from "./schemas/criteria/lineage-rel/without-descendant";
export * from "./schemas/song/detailed";
export * from "./schemas/track/base";
export * from "./schemas/track/minimum";

// API domain contracts
export { genreEndpoints, genreQueryKeys, genreSearchQueryKeys } from "./api/genres";
export { artistEndpoints, artistQueryKeys } from "./api/artists";
export { libraryEndpoints, libraryQueryKeys, genreSelectionTrackQueryKey } from "./api/library";

// Misc lib helpers
export * from "./lib/rating";
export * from "./lib/formatting";
export * from "./lib/mainstream-pop-root";
export * from "./lib/search-text";
export * from "./lib/reparent-candidates";
export * from "./lib/genre-songs-cache";

export * from "./schemas/reference-genre";
export * from "./lib/genre-music-selection";
