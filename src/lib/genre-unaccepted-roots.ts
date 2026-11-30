// Server-only use of the grow-api schemas: importing one into a client module ships all of them.
import { zV1GenresUnacceptedRootsListResponse } from "@behindthemusictree/grow-api";
import { getGrowApiUpstreamBaseUrl } from "@lib/grow-api-upstream-url";
import type { UnacceptedRoot } from "@schemas/api/genre-unaccepted-roots";

export async function fetchUnacceptedRoots(): Promise<UnacceptedRoot[]> {
  const response = await fetch(`${getGrowApiUpstreamBaseUrl().replace(/\/+$/, "")}/genres/unaccepted-roots/`, {
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Failed to list unaccepted roots: ${response.status}`);
  const roots = zV1GenresUnacceptedRootsListResponse.parse(await response.json());
  return roots.map(({ uuid, name, wikidataId }) => ({ uuid, name, wikidataId: wikidataId ?? null }));
}
