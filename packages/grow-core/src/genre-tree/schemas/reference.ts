import type { z } from "zod";
import { zRegionMapGenresResponse, zV1GenresSearchListResponse } from "@behindthemusictree/grow-api";
import type {
  zV1ArtistsSearchListResponse,
  zV1LibrarySongsHistoryListResponse,
  zV1LibrarySongsSearchListResponse,
} from "@behindthemusictree/grow-api";

export const GenreSearchResultsSchema = zV1GenresSearchListResponse;
export const RegionGenreLexiconSchema = zRegionMapGenresResponse;

export type GenreSearchResult = z.output<typeof GenreSearchResultsSchema>[number];
export type ArtistSearchResult = z.output<typeof zV1ArtistsSearchListResponse>[number];
export type SongSearchResult = z.output<typeof zV1LibrarySongsSearchListResponse>[number];
export type RegionGenreLexiconEntry = z.output<typeof RegionGenreLexiconSchema>[number];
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
