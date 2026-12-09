// Server-only use of the grow-api schemas: importing one into a client module ships all of them.
import { zV1GenresNameConflictsListResponse } from "@behindthemusictree/grow-api";
import { getGrowApiUpstreamBaseUrl } from "@lib/grow-api-upstream-url";
import type { GenreNameConflictGroup } from "@schemas/api/genre-name-conflicts";

export async function fetchGenreNameConflictGroups(): Promise<GenreNameConflictGroup[]> {
  const response = await fetch(`${getGrowApiUpstreamBaseUrl().replace(/\/+$/, "")}/genres/name-conflicts/`, {
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Failed to list genre name conflicts: ${response.status}`);
  return zV1GenresNameConflictsListResponse.parse(await response.json());
}
