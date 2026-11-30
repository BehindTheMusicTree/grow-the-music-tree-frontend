import type { V1GenresUnacceptedRootsListResponse } from "@behindthemusictree/grow-api";

type UnacceptedRootRow = V1GenresUnacceptedRootsListResponse[number];

export type UnacceptedRoot = Pick<UnacceptedRootRow, "uuid" | "name"> & { wikidataId: string | null };
