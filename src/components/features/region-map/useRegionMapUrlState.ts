import { useCallback } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { updateUrlQuery, type UrlQueryMethod } from "@lib/urlQuery";
import { ABOUT_PARAM, ARTIST_PARAM, GENRE_PARAM, REGION_PARAM, SONG_PARAM, readQueryParam } from "@lib/entityParams";

export const AT_PARAM = "at";
/** The drill path of the former level-based map, read only to frame old shared links. */
export const LEGACY_PATH_PARAM = "path";
export { GENRE_PARAM, REGION_PARAM };

export type Camera = { lng: number; lat: number; zoom: number };

export type RegionMapUrlState = {
  about: boolean;
  at: Camera | null;
  region: string | null;
  genre: string | null;
  artist: string | null;
  song: string | null;
  legacyPath: string[];
};
// About is opened by its link, which keeps the rest of the query; the map can only close it.
export type RegionMapUrlUpdate = Partial<Omit<RegionMapUrlState, "legacyPath" | "about">> & { legacyPath?: null; about?: false };

const MAX_CAMERA_ZOOM = 24;

/** `lng,lat,zoom`, or null when any part is missing or out of range. */
export function parseCamera(raw: string | null): Camera | null {
  if (!raw) return null;
  const parts = raw.split(",");
  if (parts.length !== 3 || parts.some((part) => part.trim() === "")) return null;
  const [lng, lat, zoom] = parts.map(Number);
  if (![lng, lat, zoom].every(Number.isFinite)) return null;
  if (Math.abs(lng) > 180 || Math.abs(lat) > 90 || zoom < 0 || zoom > MAX_CAMERA_ZOOM) return null;
  return { lng, lat, zoom };
}

// Four decimals locate a point to about 10 m; two keep the zoom well under a visible step.
const round = (value: number, decimals: number) => Number(value.toFixed(decimals));

export function serializeCamera({ lng, lat, zoom }: Camera): string {
  return `${round(lng, 4)},${round(lat, 4)},${round(zoom, 2)}`;
}

/** Camera, selected region and panel entity (genre, artist or song) of the map, kept in the query string so they can be shared. */
export function useRegionMapUrlState() {
  const searchParams = useSearchParams();
  const pathname = usePathname();

  const rawPath = searchParams.get(LEGACY_PATH_PARAM);
  const state: RegionMapUrlState = {
    about: searchParams.has(ABOUT_PARAM),
    at: parseCamera(searchParams.get(AT_PARAM)),
    region: readQueryParam(searchParams, REGION_PARAM),
    genre: readQueryParam(searchParams, GENRE_PARAM),
    artist: readQueryParam(searchParams, ARTIST_PARAM),
    song: readQueryParam(searchParams, SONG_PARAM),
    legacyPath: rawPath ? rawPath.split("/").filter(Boolean) : [],
  };

  const update = useCallback((changes: RegionMapUrlUpdate, method: UrlQueryMethod = "push") => {
    updateUrlQuery((params) => {
      const set = (key: string, value: string | null) => (value ? params.set(key, value) : params.delete(key));
      if (changes.at !== undefined) set(AT_PARAM, changes.at && serializeCamera(changes.at));
      if (changes.region !== undefined) set(REGION_PARAM, changes.region);
      if (changes.genre !== undefined) set(GENRE_PARAM, changes.genre);
      if (changes.artist !== undefined) set(ARTIST_PARAM, changes.artist);
      if (changes.song !== undefined) set(SONG_PARAM, changes.song);
      if (changes.about === false) params.delete(ABOUT_PARAM);
      // A chosen entity replaces About, as it replaces the other panels; the About panel is not an entity.
      if (changes.region || changes.genre || changes.artist || changes.song) params.delete(ABOUT_PARAM);
      // Same exclusivity as the tree: the panel shows one entity, so choosing one drops the others it outranks.
      if (changes.region) {
        params.delete(ARTIST_PARAM);
        params.delete(SONG_PARAM);
      }
      if (changes.genre) params.delete(SONG_PARAM);
      if (changes.artist) {
        params.delete(GENRE_PARAM);
        params.delete(SONG_PARAM);
      }
      if (changes.song) {
        params.delete(GENRE_PARAM);
        params.delete(ARTIST_PARAM);
      }
      if (changes.legacyPath === null) params.delete(LEGACY_PATH_PARAM);
    }, method, pathname);
  }, [pathname]);

  return { state, update };
}
