import { z } from "zod";

export const IMPORT_KINDS = [
  "global_tree",
  "regional_tree",
  "songs",
  "artists",
  "unresolved_genre_tags",
  "genealogy",
  "region_map",
] as const;

/** The kind filter, closed: it is only what this build can ask for. */
export const ImportKindSchema = z.enum(IMPORT_KINDS);

export type ImportKind = z.infer<typeof ImportKindSchema>;

export const IMPORT_KIND_LABELS: Record<ImportKind, string> = {
  global_tree: "Global tree",
  regional_tree: "Regional tree",
  songs: "Songs",
  artists: "Artists",
  unresolved_genre_tags: "Unresolved genre tags",
  genealogy: "Genealogy",
  region_map: "Region map",
};

/** A newer API may report kinds this build does not know: they show raw. */
export const importKindLabel = (kind: string) => {
  const known = ImportKindSchema.safeParse(kind);
  return known.success ? IMPORT_KIND_LABELS[known.data] : kind;
};

export const ImportRunSchema = z.object({
  kind: z.string(),
  importedOn: z.string(),
  count: z.number(),
  skippedCount: z.number().nullable(),
});

export type ImportRun = z.infer<typeof ImportRunSchema>;

/** Keyed by camelCased kind; a kind never imported is null. */
export const LatestImportRunsSchema = z.object({
  globalTree: ImportRunSchema.nullable(),
  regionalTree: ImportRunSchema.nullable(),
  songs: ImportRunSchema.nullable(),
  artists: ImportRunSchema.nullable(),
  unresolvedGenreTags: ImportRunSchema.nullable(),
  genealogy: ImportRunSchema.nullable(),
  regionMap: ImportRunSchema.nullable(),
});

export type LatestImportRuns = z.infer<typeof LatestImportRunsSchema>;

// Not grow-core's PaginatedResponseSchema: grow-core's barrels create React contexts at import,
// which breaks the server components that fetch this.
export const ImportRunsPageSchema = z.object({
  overallTotal: z.number(),
  page: z.number(),
  totalPages: z.number(),
  results: z.array(ImportRunSchema),
});

export type ImportRunsPage = z.infer<typeof ImportRunsPageSchema>;
