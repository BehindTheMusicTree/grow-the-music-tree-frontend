"use client";

import { AppError, ErrorCode, INLINE_ERROR_META, useFetchWrapper, useQueryWithParse } from "@behindthemusictree/grow-core/transport";
import { getGrowBackendBaseUrl } from "@lib/site-urls";
import { GenealogySchema } from "@schemas/api/genealogy";

/** The genealogy snapshot, or null while grow-api has none yet (404). */
export function useGenealogy() {
  const { fetch } = useFetchWrapper(getGrowBackendBaseUrl);
  return useQueryWithParse({
    queryKey: ["genealogy"],
    queryFn: async () => {
      try {
        return await fetch("genealogy/", true, false, {}, undefined, false);
      } catch (error) {
        if (error instanceof AppError && error.code === ErrorCode.BACKEND_NOT_FOUND) return null;
        throw error;
      }
    },
    schema: GenealogySchema.nullable(),
    meta: INLINE_ERROR_META,
    context: "useGenealogy",
  });
}
