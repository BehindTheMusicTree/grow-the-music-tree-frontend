import { useCallback, useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

import { updateUrlQuery } from "@lib/urlQuery";
import {
  ABOUT_PARAM,
  ARTIST_PARAM,
  GENRE_PARAM,
  SONG_PARAM,
  VIEW_PARAM,
  ZOOM_PARAM,
  readQueryParam,
} from "@lib/entityParams";
import type { FocusChangeReason, GenreTreeViewport } from "@behindthemusictree/grow-ui/genre-tree";

export const SIZE_PARAM = "size";
/** Wikidata identifier of the World root, collapsible to its maximum radius without its descendants. */
export const WORLD_ROOT_WIKIDATA_ID = "Q205049";

export { ABOUT_PARAM, ARTIST_PARAM, GENRE_PARAM, SONG_PARAM, VIEW_PARAM, ZOOM_PARAM };

export type SizeMetric = "songs" | "views";

export function parseViewport(raw: string | null): GenreTreeViewport | undefined {
  if (!raw) return undefined;
  const parts = raw.split(",");
  if (parts.length !== 3) return undefined;
  const [x, y, zoom] = parts.map(Number);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(zoom) || zoom <= 0) return undefined;
  return { x, y, zoom };
}

export function formatViewport({ x, y, zoom }: GenreTreeViewport): string {
  return `${x.toFixed(1)},${y.toFixed(1)},${zoom.toFixed(2)}`;
}

export function useGenreTreeUrlState() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const genre = readQueryParam(searchParams, GENRE_PARAM);
  const zoom = searchParams.get(ZOOM_PARAM);
  const view = searchParams.get(VIEW_PARAM);
  const artist = readQueryParam(searchParams, ARTIST_PARAM);
  const song = readQueryParam(searchParams, SONG_PARAM);
  const sizeMetric: SizeMetric = searchParams.get(SIZE_PARAM) === "views" ? "views" : "songs";
  // Mount-only seed: the library ignores later changes, and later URL writes must not feed back.
  const [defaultViewport] = useState(() => parseViewport(view));
  const currentView = parseViewport(view) === undefined ? null : view;
  const setSelectedGenreUuid = useCallback(
    (id: string | null, method: "push" | "replace" = "push") =>
      updateUrlQuery((params) => {
        if (id) {
          params.set(GENRE_PARAM, id);
          params.delete(ABOUT_PARAM);
          params.delete(SONG_PARAM);
        } else params.delete(GENRE_PARAM);
      }, method, pathname),
    [pathname],
  );

  const setArtistUuid = useCallback(
    (uuid: string | null, method: "push" | "replace" = "push") =>
      updateUrlQuery((params) => {
        if (uuid) {
          params.set(ARTIST_PARAM, uuid);
          params.delete(GENRE_PARAM);
          params.delete(ABOUT_PARAM);
          params.delete(SONG_PARAM);
        } else params.delete(ARTIST_PARAM);
      }, method, pathname),
    [pathname],
  );

  const setSongUuid = useCallback(
    (uuid: string | null, method: "push" | "replace" = "push") =>
      updateUrlQuery((params) => {
        if (uuid) {
          params.set(SONG_PARAM, uuid);
          params.delete(GENRE_PARAM);
          params.delete(ARTIST_PARAM);
          params.delete(ABOUT_PARAM);
        } else params.delete(SONG_PARAM);
      }, method, pathname),
    [pathname],
  );

  const setSizeMetric = useCallback(
    (metric: SizeMetric) =>
      updateUrlQuery((params) => {
        if (metric === "views") params.set(SIZE_PARAM, metric);
        else params.delete(SIZE_PARAM);
      }, "replace", pathname),
    [pathname],
  );

  const setFocus = useCallback(
    (uuid: string | null, reason: FocusChangeReason) =>
      updateUrlQuery(
        (params) => {
          if (uuid) params.set(ZOOM_PARAM, uuid);
          else params.delete(ZOOM_PARAM);
          params.delete(VIEW_PARAM);
        },
        // A rejected zoom must not stay in history, or browser back would land on it again.
        reason === "rejected" ? "replace" : "push",
        pathname,
      ),
    [pathname],
  );

  const onViewportChange = useCallback((viewport: GenreTreeViewport) => {
    const formatted = formatViewport(viewport);
    updateUrlQuery((params) => params.set(VIEW_PARAM, formatted), "replace", pathname);
  }, [pathname]);

  const onWorldSubtreeToggle = useCallback(
    (expanded: boolean, affected: { selection: boolean; focus: boolean }) =>
      updateUrlQuery(
        (params) => {
          // The tree refits silently after a toggle without calling onViewportChange, so a kept view would be stale.
          params.delete(VIEW_PARAM);
          if (expanded) return;
          if (affected.selection) params.delete(GENRE_PARAM);
          if (affected.focus) params.delete(ZOOM_PARAM);
        },
        "replace",
        pathname,
      ),
    [pathname],
  );

  useEffect(() => {
    if (view === null || parseViewport(view) !== undefined) return;
    updateUrlQuery((params) => params.delete(VIEW_PARAM), "replace", pathname);
  }, [view, pathname]);

  return {
    selectedGenreUuid: genre,
    setSelectedGenreUuid,
    artistUuid: artist,
    setArtistUuid,
    songUuid: song,
    setSongUuid,
    sizeMetric,
    setSizeMetric,
    focusGenreUuid: zoom,
    setFocus,
    defaultViewport,
    currentView,
    onViewportChange,
    onWorldSubtreeToggle,
  };
}
