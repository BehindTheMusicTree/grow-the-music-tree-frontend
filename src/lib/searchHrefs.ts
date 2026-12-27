import { REGION_MAP_HREF } from "@lib/constants/routes";
import {
  ARTIST_PARAM,
  AT_PARAM,
  GENRE_PARAM,
  LAYOUT_PARAM,
  PATH_PARAM,
  SONG_PARAM,
  VIEW_PARAM,
  ZOOM_PARAM,
  readQueryParam,
} from "@lib/entityParams";
import { pathEndsAt } from "@lib/genrePaths";
import type { MapSnapshot, TreeFraming } from "@contexts/ViewStateProvider";

/** Both visualizations identify genre entities independently of their playlists. */
export const treeGenreHref = (genreUuid: string | null) =>
  genreUuid ? `/?genre=${encodeURIComponent(genreUuid)}` : null;

/** The map frames `?region=` by Wikidata id and keys `?genre=` by genre uuid. */
export const mapRegionHref = (regionId: string, genreUuid: string | null = null) => {
  const params = new URLSearchParams({ region: regionId });
  if (genreUuid) params.set("genre", genreUuid);
  return `${REGION_MAP_HREF}?${params.toString()}`;
};

const sameEntities = (snapshot: MapSnapshot, carried: URLSearchParams) =>
  snapshot.genre === carried.get(GENRE_PARAM) &&
  snapshot.artist === carried.get(ARTIST_PARAM) &&
  snapshot.song === carried.get(SONG_PARAM);

/**
 * Switching between the tree and the map keeps the open genre, artist and song; every other parameter belongs to one view.
 * The tree's camera and zoom come only from `framing` (the tree's remembered state), never from the map's query: the map
 * URL must not carry them, so going back to the tree restores them from that memory.
 */
export const viewSwitchHref = (
  target: "/" | typeof REGION_MAP_HREF,
  searchParams: URLSearchParams,
  remembered?: { tree?: TreeFraming; map?: MapSnapshot | null },
) => {
  const carried = new URLSearchParams();
  for (const key of [GENRE_PARAM, ARTIST_PARAM, SONG_PARAM]) {
    const value = readQueryParam(searchParams, key);
    if (value) carried.set(key, value);
  }
  const framing = target === "/" ? remembered?.tree : undefined;
  if (framing) {
    if (framing.zoom) carried.set(ZOOM_PARAM, framing.zoom);
    if (framing.view) carried.set(VIEW_PARAM, framing.view);
    if (framing.layout) carried.set(LAYOUT_PARAM, framing.layout);
    if (framing.path && pathEndsAt(framing.path, carried.get(GENRE_PARAM))) carried.set(PATH_PARAM, framing.path);
  }
  // The camera returns only to the selection it was settled with; any other selection gets the map's normal framing.
  const snapshot = target === REGION_MAP_HREF ? remembered?.map : undefined;
  if (snapshot && sameEntities(snapshot, carried)) carried.set(AT_PARAM, snapshot.at);
  const query = carried.toString();
  return query ? `${target}?${query}` : target;
};

/** An artist or song opened from the map keeps the camera and region, and replaces the other panel entities. */
export const mapEntityHref = (kind: "artist" | "song", uuid: string, searchParams: URLSearchParams) => {
  const params = new URLSearchParams(searchParams.toString());
  params.delete("genre");
  params.delete("artist");
  params.delete("song");
  params.set(kind, uuid);
  return `${REGION_MAP_HREF}?${params.toString()}`;
};
