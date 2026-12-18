import { z } from "zod";
import { GenreCountsSchema, GenreCatalogueCountsSchema } from "../genre-music";

import { GenrePlaylistUuidSchema } from "../ids";
import { CriteriaMinimumSchema } from "../criteria/minimum";
import { CriteriaPlaylistMinimumSchema } from "./minimum";

// Metadata only — tracks are paged separately via `genrePlaylistEndpoints.*.tracks(uuid)`.
export const CriteriaPlaylistDetailedSchema = z.object({
  uuid: GenrePlaylistUuidSchema,
  name: z.string(),
  tracksCount: z.number(),
  genreOnlyTracksCount: GenreCountsSchema.shape.genreOnlyTracksCount.optional(),
  genreAndSubgenresTracksCount: GenreCountsSchema.shape.genreAndSubgenresTracksCount.optional(),
  catalogue: GenreCatalogueCountsSchema.optional(),
  // Summed YouTube views of the same songs as `tracksCount`. Optional: some APIs have no view counts.
  viewsCount: z.number().optional(),
  durationInSec: z.number().min(0).nullable().optional(),
  durationStrInHourMinSec: z.string().nullable().optional(),
  // Nullable: the "Genreless" root playlist has no criteria attached and is never updated.
  criteria: CriteriaMinimumSchema.nullable(),
  parent: CriteriaPlaylistMinimumSchema.nullable(),
  root: CriteriaPlaylistMinimumSchema,
  createdOn: z.string(),
  updatedOn: z.string().nullable(),
});

export type CriteriaPlaylistDetailed = z.infer<typeof CriteriaPlaylistDetailedSchema>;
