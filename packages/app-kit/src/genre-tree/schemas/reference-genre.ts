import { z } from "zod";
import { zV1GenresRetrieveResponse, zV1GenrePlaylistsTreeListResponse } from "@behindthemusictree/grow-api";
import { CriteriaPlaylistSimpleSchema } from "./criteria-playlist/simple";

interface GenreCountsShape {
  genreOnlyTracksCount: number;
  genreAndSubgenresTracksCount: Record<string, number>;
}

/** The count invariants the generated schemas cannot express: inclusive counts include the genre itself and the global/regional selections. */
function checkGenreCounts(counts: GenreCountsShape, path: (string | number)[], ctx: z.RefinementCtx) {
  const inclusive = counts.genreAndSubgenresTracksCount;
  const issue = (message: string) => ctx.addIssue({ code: "custom", path: [...path, "genreAndSubgenresTracksCount"], message });
  if (!Object.values(inclusive).every((count) => count >= counts.genreOnlyTracksCount)) {
    issue("Every inclusive count must include the genre itself");
  }
  if ("global" in inclusive && !(inclusive.all >= inclusive.global && inclusive.all >= (inclusive.regional ?? 0))) {
    issue("The combined count must include both scoped selections");
  }
}

interface AncestryShape {
  uuid: string;
  ascendants: readonly { ascendant: { uuid: string } }[];
  ancestorEdges: readonly { parentUuid: string; childUuid: string }[];
}

/**
 * The ancestry graph renderer throws on these inconsistencies while rendering, so they are rejected here and the
 * panel shows its error state instead. Only the genre itself may have no child edge.
 */
function checkAncestry(genre: AncestryShape, ctx: z.RefinementCtx) {
  const issue = (message: string) => ctx.addIssue({ code: "custom", path: ["ancestorEdges"], message });
  const ids = [genre.uuid, ...genre.ascendants.map(({ ascendant }) => ascendant.uuid)];
  const known = new Set(ids);
  if (known.size !== ids.length) return issue("Ancestry nodes must be unique and must not repeat the genre");
  const parentsOf = new Map(ids.map((id) => [id, new Set<string>()]));
  const childrenOf = new Map(ids.map((id) => [id, new Set<string>()]));
  for (const { parentUuid, childUuid } of genre.ancestorEdges) {
    if (!known.has(parentUuid) || !known.has(childUuid)) return issue("Ancestry edges must connect the genre and its ascendants");
    parentsOf.get(childUuid)?.add(parentUuid);
    childrenOf.get(parentUuid)?.add(childUuid);
  }
  const pending = new Map(ids.map((id) => [id, childrenOf.get(id)?.size ?? 0]));
  if (ids.some((id) => id !== genre.uuid && pending.get(id) === 0)) return issue("Every ascendant must lead to the genre");
  // Peel nodes whose children are all placed, starting from the genre: a cycle leaves some nodes unplaced.
  const ready = ids.filter((id) => pending.get(id) === 0);
  for (let index = 0; index < ready.length; index += 1) {
    for (const parent of parentsOf.get(ready[index]) ?? []) {
      const left = (pending.get(parent) ?? 0) - 1;
      pending.set(parent, left);
      if (left === 0) ready.push(parent);
    }
  }
  if (ready.length !== ids.length) return issue("Ancestry edges must not form a cycle");
}

export const ReferenceGenreDetailedSchema = zV1GenresRetrieveResponse.superRefine((genre, ctx) => {
  checkGenreCounts(genre.catalogue, ["catalogue"], ctx);
  if (genre.criteriaPlaylist) checkGenreCounts(genre.criteriaPlaylist, ["criteriaPlaylist"], ctx);
  checkAncestry(genre, ctx);
});

const ReferenceGenrePlaylistRowSchema = zV1GenrePlaylistsTreeListResponse.element;

export const ReferenceGenrePlaylistSchema = z.array(ReferenceGenrePlaylistRowSchema).superRefine((playlists, ctx) => {
  playlists.forEach((playlist, index) => {
    checkGenreCounts(playlist, [index], ctx);
    checkGenreCounts(playlist.catalogue, [index, "catalogue"], ctx);
  });
  // The tree feeds branded-id consumers shared with the me scope: re-parse into their shape once the generated contract holds.
}).transform((playlists, ctx) => {
  const branded = z.array(CriteriaPlaylistSimpleSchema).safeParse(playlists);
  if (branded.success) return branded.data;
  for (const issue of branded.error.issues) ctx.addIssue({ code: "custom", path: issue.path, message: issue.message });
  return z.NEVER;
});

export type ReferenceGenreDetailed = z.output<typeof ReferenceGenreDetailedSchema>;
export type ReferenceGenrePlaylist = z.output<typeof ReferenceGenrePlaylistSchema>[number];
