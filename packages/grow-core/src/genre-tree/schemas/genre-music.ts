import { z } from "zod";

const CountSchema = z.number().int().nonnegative();

export const SubgenreCountsSchema = z.union([
  z.object({ global: CountSchema, regional: CountSchema, all: CountSchema }).strict(),
  z.object({ all: CountSchema }).strict(),
]).refine(
  (counts) => !("global" in counts) || (counts.all >= counts.global && counts.all >= counts.regional),
  "The combined count must include both scoped selections",
);

export const GenreCountsSchema = z.object({
  genreOnlyTracksCount: CountSchema,
  genreAndSubgenresTracksCount: SubgenreCountsSchema,
});

const includesDirectSongs = (counts: z.infer<typeof GenreCountsSchema>) =>
  Object.values(counts.genreAndSubgenresTracksCount).every((count) => count >= counts.genreOnlyTracksCount);

export const GenreCatalogueCountsSchema = GenreCountsSchema
  .refine(includesDirectSongs, "Every inclusive count must include the genre itself")
  .brand<"GenreCatalogueCounts">();

export const GenreCoverageSchema = z.enum(["genreOnly", "genreAndSubgenres"]);
export const SubgenreScopeSchema = z.enum(["global", "regional", "all"]);

export type GenreCatalogueCounts = z.infer<typeof GenreCatalogueCountsSchema>;
export type GenreCoverage = z.infer<typeof GenreCoverageSchema>;
export type SubgenreScope = z.infer<typeof SubgenreScopeSchema>;
