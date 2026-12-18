import type { z } from "zod";
import type {
  zRegionMapGenresResponse,
  zV1ArtistsSearchListResponse,
  zV1GenresSearchListResponse,
  zV1LibrarySongsHistoryListResponse,
  zV1LibrarySongsSearchListResponse,
} from "@behindthemusictree/grow-api";

export type GenreSearchResult = z.output<typeof zV1GenresSearchListResponse>[number];
export type ArtistSearchResult = z.output<typeof zV1ArtistsSearchListResponse>[number];
export type SongSearchResult = z.output<typeof zV1LibrarySongsSearchListResponse>[number];
export type RegionGenreLexiconEntry = z.output<typeof zRegionMapGenresResponse>[number];
export type SongHistoryEntry = z.output<typeof zV1LibrarySongsHistoryListResponse>[number];

export type GenreSearchTreeName = "global" | "regional";

export type SongSearchGenreFilter = "any" | "with" | "without";

export interface SongSearchParams {
  q: string;
  limit?: number;
  genre?: SongSearchGenreFilter;
  playable?: boolean;
}

export interface GenreSearchParams {
  q: string;
  limit?: number;
  treeName?: GenreSearchTreeName;
}

/** A song is playable when it has a video with no unplayable reason. */
export function isSongSearchResultPlayable(result: SongSearchResult): boolean {
  return result.youtubeVideo !== null && result.youtubeVideo.unplayableReason === null;
}
