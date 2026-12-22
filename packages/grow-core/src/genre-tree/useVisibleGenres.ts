"use client";

import { useMemo, useState } from "react";
import type { GrowResponseSelectionCount, GrowResponseSelectionTree, GrowResponseSelectionTreeEdge } from "@behindthemusictree/grow-api";
import { usePlaybackContext } from "../transport/PlaybackContext";
import { toArtistUuid } from "./schemas/ids";
import { useGenreSelectionTree, useGroupedGenreSelectionCounts, type GenreSelectionQueryOptions } from "./useGenreSelection";

export interface UseVisibleGenresOptions extends GenreSelectionQueryOptions {
  artistUuid?: string | null;
}

export function getArtistGenreFocus(counts: readonly GrowResponseSelectionCount[], edges: readonly GrowResponseSelectionTreeEdge[]): ReadonlySet<string> {
  const parentsByChild = new Map<string, string[]>();
  for (const { childId, parentId } of edges) {
    const parents = parentsByChild.get(childId);
    if (parents) parents.push(parentId);
    else parentsByChild.set(childId, [parentId]);
  }
  const pending = counts.flatMap(({ genreId, catalogueCount }) => genreId !== null && catalogueCount > 0 ? [genreId] : []);
  const focus = new Set<string>();
  while (pending.length) {
    const uuid = pending.pop()!;
    if (focus.has(uuid)) continue;
    focus.add(uuid);
    for (const parent of parentsByChild.get(uuid) ?? []) pending.push(parent);
  }
  return focus;
}

const emptyTree: Pick<GrowResponseSelectionTree, "nodes" | "edges"> = { nodes: [], edges: [] };

/**
 * `isLoading` stays true until the first counts arrive, since nodes are sized from them; later
 * refetches keep the tree shown. `isCountsPending` is set while the counts of the current selection load,
 * including after the artist filter is cleared, when nodes are sized from counts that are not loaded yet.
 * Counts that cannot load because the playback context failed surface as an error, not as a
 * permanent loading state. `refetch` options and its promise apply to the tree only.
 */
export function useVisibleGenres({ artistUuid = null, ...options }: UseVisibleGenresOptions) {
  const artist = toArtistUuid(artistUuid);
  const playback = usePlaybackContext();
  const tree = useGenreSelectionTree(options);
  const revision = tree.data?.revision ?? null;
  const { nodes, edges } = tree.data ?? emptyTree;
  const counts = useGroupedGenreSelectionCounts(options, artist, revision);
  const results = counts.data?.results;
  const countsByGenreId = useMemo(() => new Map(results?.map((row) => [row.genreId, row])), [results]);
  const focusUuids = useMemo(() => artist && results ? getArtistGenreFocus(results, edges) : undefined, [artist, results, edges]);

  // Set during render, so the tree stays shown once counts have loaded, even while a later refetch is pending.
  const [countsSeen, setCountsSeen] = useState(false);
  if (results !== undefined && !countsSeen) setCountsSeen(true);

  const countsBlocked = !playback.ready && Boolean(playback.error);
  const countsFailed = (counts.isError || countsBlocked) && !counts.data;
  // Counts wait for the tree revision, so without a tree they are neither pending nor failed.
  const isCountsPending = tree.data !== undefined && !counts.data && !countsFailed;
  return {
    nodes, edges, revision, countsByGenreId, focusUuids,
    isLoading: tree.isPending || (!countsSeen && isCountsPending),
    isCountsPending,
    // Without counts the tree is unfiltered (artist) or sized as zero (global), so failed counts surface as an error too.
    isError: (tree.isError && !tree.data) || countsFailed,
    isFetching: tree.isFetching || counts.isFetching,
    refetch: (...args: Parameters<typeof tree.refetch>) => {
      if (revision !== null && playback.ready) void counts.refetch();
      if (countsBlocked) void playback.refresh(true).catch(() => undefined);
      return tree.refetch(...args);
    },
  };
}
