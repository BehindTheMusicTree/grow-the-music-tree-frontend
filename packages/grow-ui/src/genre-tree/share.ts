import type { GenreScope } from "@behindthemusictree/grow-core/genre-tree";
import type { GenreUuid } from "@behindthemusictree/grow-core/genre-tree";

/** Identifies the detail-panel entity whose current host route should be shared. */
export type GenreTreeShareTarget =
  | {
      kind: "genre";
      /** Genre entity identity, independent of its playlist or renderer. */
      genreUuid: GenreUuid;
      name: string;
      scope: GenreScope;
      /** Preserve an active artist filter when sharing one of its genre details. */
      artistUuid: string | null;
    }
  | {
      kind: "artist";
      uuid: string;
      name: string;
      scope: GenreScope;
    }
  | {
      kind: "song";
      uuid: string;
      /** The song title. */
      name: string;
      scope: GenreScope;
    };

/** Host applications own routing and return an absolute or relative URL for this target. */
export type GetGenreTreeShareUrl = (target: GenreTreeShareTarget) => string | null | undefined;
