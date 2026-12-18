"use client";

import { keepPreviousData } from "@tanstack/react-query";

import { useFetchWrapper } from "../transport/useFetchWrapper";
import { useQueryWithParse } from "../transport/lib/use-query-with-parse";
import { resourceRetry } from "../transport/lib/resource-result";
import { ReferenceArtistGenreCountsSchema } from "./schemas/reference-artist";
import { toArtistUuid } from "./schemas/ids";
import { artistEndpoints, artistQueryKeys } from "./api/artists";

/** The artist's footprint on the global tree (sparse: non-zero genre playlists only). Idle while `artistUuid` is null or malformed, with no request. */
export function useArtistGenreCounts(artistUuid: string | null, getBackendBaseUrl: () => string) {
  const { fetch } = useFetchWrapper(getBackendBaseUrl);
  const id = toArtistUuid(artistUuid);
  return useQueryWithParse({
    queryKey: [...artistQueryKeys.genreCounts(getBackendBaseUrl(), id), "genreMusicV1"],
    queryFn: () => fetch(artistEndpoints.genreCounts(id as string), true, false),
    schema: ReferenceArtistGenreCountsSchema,
    enabled: id !== null,
    placeholderData: keepPreviousData,
    retry: resourceRetry,
    context: "useArtistGenreCounts",
  });
}
