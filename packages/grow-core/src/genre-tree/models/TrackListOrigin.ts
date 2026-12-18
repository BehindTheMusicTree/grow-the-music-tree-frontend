/**
 * Track-list origins: a single track, a genre selection (genre UUID or `genreless`, optionally
 * scoped to an artist), a genre catalogue, a genre playlist, and an artist's playable songs
 * (paged through `playNewTrackListFromArtist`).
 */
import type { GenreMusicSelection } from "../lib/genre-music-selection";
import type { GenreSelection, GenreSelectionMode, GenreSelectionOrdering } from "../lib/genre-selection";
import { TrackBase } from "../schemas/track/base";
import { CriteriaPlaylistMinimum } from "../schemas/criteria-playlist/minimum";
import type { GenreUuid } from "../schemas/ids";
import { Scope } from "../../transport/lib/scope";
import type { GenreScope } from "../lib/reference-scope";
import { TrackListOriginType } from "./TrackListOriginType";

export default class TrackListOrigin {
  constructor(
    public type: TrackListOriginType,
    public label: string,
    public uuid: string,
    public scope: Scope,
  ) {}
}

export class TrackListOriginFromTrack<T extends TrackBase = TrackBase> extends TrackListOrigin {
  constructor(public track: T, scope: Scope) {
    super(
      TrackListOriginType.TRACK,
      `${track.title} by ${track.artists ? track.artists.map((artist) => artist.name).join(", ") : ""}`,
      track.uuid,
      scope,
    );
  }
}

export class TrackListOriginFromCriteriaPlaylist extends TrackListOrigin {
  /** `from`: the track the list starts at (server-side `?from=`), kept so later pages use it too. */
  constructor(
    public criteriaPlaylist: CriteriaPlaylistMinimum,
    scope: Scope,
    public from?: string,
    public selection?: GenreMusicSelection,
    public artistUuid?: string,
  ) {
    super(TrackListOriginType.GENRE_PLAYLIST, criteriaPlaylist.name, criteriaPlaylist.uuid, scope);
  }
}

export type ArtistSongsOrdering = "title" | "-title" | "albumYear" | "-albumYear";

export type ArtistTrackListOriginInput = { uuid: string; name: string };

export class TrackListOriginFromArtist extends TrackListOrigin {
  /** `ordering`/`from`: kept so later pages use the same order and start track. */
  constructor(
    public artist: ArtistTrackListOriginInput,
    scope: Scope,
    public ordering: ArtistSongsOrdering,
    public from?: string,
    /** Narrows the artist's songs to this genre's subtree. */
    public genreUuid?: GenreUuid,
    public selection?: GenreMusicSelection,
  ) {
    super(TrackListOriginType.ARTIST, artist.name, artist.uuid, scope);
  }
}

/** A genre's songs as a selection (genre UUID or `genreless`, coverage, subgenres); the cursor pages it. */
export class TrackListOriginFromGenreSelection extends TrackListOrigin {
  declare public scope: GenreScope;
  constructor(
    public selection: GenreSelection,
    scope: GenreScope,
    public mode: GenreSelectionMode,
    label: string,
    public ordering?: GenreSelectionOrdering,
    /** Start track (`from`), kept so the first page stays the one the user asked for. */
    public from?: string,
  ) {
    super(TrackListOriginType.GENRE_SELECTION, label, selection.genre, scope);
  }
}

export class TrackListOriginFromGenreCatalogue extends TrackListOrigin {
  declare public scope: GenreScope;
  constructor(
    public genre: { uuid: GenreUuid; name: string },
    scope: GenreScope,
    public from?: string,
    public selection?: GenreMusicSelection,
  ) {
    super(TrackListOriginType.GENRE_CATALOGUE, genre.name, genre.uuid, scope);
  }
  readonly ordering = "title";
  get genreUuid() { return this.genre.uuid; }
}
