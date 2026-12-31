"use client";

import { useMemo } from "react";
import { AppError, ErrorCode, INLINE_ERROR_META, useFetchWrapper, useQueryWithParse } from "@behindthemusictree/grow-core/transport";
import { defaultYear, projectRegionMap } from "@behindthemusictree/region-map/projection";
import { getGrowBackendBaseUrl } from "@lib/site-urls";
import { RegionMapIndexSchema } from "@schemas/api/region-map";

/** The region map index, or null while grow-api has no snapshot yet (404). */
export function useRegionMapIndex(enabled = true) {
  const { fetch } = useFetchWrapper(getGrowBackendBaseUrl);
  return useQueryWithParse({
    queryKey: ["regionMap", "index"],
    queryFn: async () => {
      try {
        return await fetch("regions/map/", true, {}, undefined, false);
      } catch (error) {
        if (error instanceof AppError && error.code === ErrorCode.BACKEND_NOT_FOUND) return null;
        throw error;
      }
    },
    schema: RegionMapIndexSchema.nullable(),
    meta: INLINE_ERROR_META,
    context: "useRegionMapIndex",
    enabled,
  });
}

/** The region map as it stands in `year`, the default year without one; `data` is null while there is no snapshot. */
export function useRegionMapProjection(enabled = true, year?: number) {
  const { data: snapshot, isPending, isError, refetch } = useRegionMapIndex(enabled);
  const data = useMemo(
    () => snapshot && projectRegionMap(snapshot, year ?? defaultYear(snapshot, new Date())),
    [snapshot, year],
  );
  return { data, isPending, isError, refetch };
}
