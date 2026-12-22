"use client";

import { AppError, ErrorCode, INLINE_ERROR_META, useFetchWrapper, useQueryWithParse } from "@behindthemusictree/grow-core/transport";
import { getGrowBackendBaseUrl } from "@lib/site-urls";
import { RegionMapIndexSchema } from "@schemas/api/region-map";

/** The region map index, or null while grow-api has no snapshot yet (404). */
export function useRegionMapIndex(enabled = true) {
  const { fetch } = useFetchWrapper(getGrowBackendBaseUrl);
  return useQueryWithParse({
    queryKey: ["regionMap", "index"],
    queryFn: async () => {
      try {
        return await fetch("regions/map/", true, false, {}, undefined, false);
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
