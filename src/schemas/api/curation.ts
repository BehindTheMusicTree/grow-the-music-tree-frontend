import {
  knownOrFallback,
  zGenreEdgeActionEnum,
  zGrowResponseCurationEdgesPage,
  zGrowResponseCurationEntriesPage,
  zGrowResponseCurationEntry,
  zGrowResponseCurationHistoryPage,
  zGrowResponseCurationRule,
  zGrowResponseCurationRules,
  zGrowResponseCurationStatus,
  zRelationEnum,
  zV1CurationListsListResponse,
  zV1CurationReviewListResponse,
  zV1CurationSourceDifferencesRetrieveQuery,
  zV1CurationSourceDifferencesRetrieveResponse,
  zV1GenresUpdateResponse,
  zV1CurationGenreAliasTargetsRetrieveResponse,
} from "@behindthemusictree/grow-api";
import { z } from "zod";

// Mirrors grow-core's GenreUuidSchema: its genre-tree entry is client-only, and this module is also used server-side.
const GenreUuidSchema = z.string().uuid().brand<"GenreUuid">();

export const ITEM_ID_PATTERN = /^(Q\d+|LOCAL:[a-z0-9-]+)$/;
const TRADITION_ID_PATTERN = /^Q\d+$/;
const ENTITY_ID_PATTERN = /^([a-z]{4}[0-9]{4}|Q\d+(@-?[1-9]\d*)?)$/;
const QID_PATTERN = /^Q[1-9]\d*$/;
const INT_PATTERN = /^-?\d+$/;

const PATTERN_KINDS = {
  item_id: { pattern: ITEM_ID_PATTERN, message: "Must be a Wikidata QID (Q123) or a LOCAL:<slug> id" },
  tradition_id: { pattern: TRADITION_ID_PATTERN, message: "Must be a Wikidata QID (Q123)" },
  qid: { pattern: QID_PATTERN, message: "Must be a Wikidata QID (Q123)" },
  entity_id: {
    pattern: ENTITY_ID_PATTERN,
    message: "Must be a Glottocode (abcd1234), a Wikidata QID (Q123) or a period id (Q123@1918)",
  },
  int: { pattern: INT_PATTERN, message: "Must be a whole number" },
} as const;

export const CurationListsSchema = zV1CurationListsListResponse;

export type CurationList = z.infer<typeof CurationListsSchema>[number];
export type CurationColumnSpec = CurationList["columnSpecs"][number];

/** `row` keeps the list's own columns: `toCurationRow` reads it against the list. */
export const CurationEntrySchema = zGrowResponseCurationEntry;

export type CurationEntry = z.infer<typeof CurationEntrySchema>;

// Not grow-core's PaginatedResponseSchema: grow-core's barrels create React contexts at import,
// which breaks the server components that fetch this.
export const CurationEntriesPageSchema = zGrowResponseCurationEntriesPage;

export type CurationEntriesPage = z.infer<typeof CurationEntriesPageSchema>;

export const EDGE_RELATIONS = {
  classification: "Classification",
  derivation: "Derivation",
  influence: "Influence",
} as const satisfies Record<z.infer<typeof zRelationEnum>, string>;

export type EdgeRelation = keyof typeof EDGE_RELATIONS;

export const EDGE_ACTIONS = {
  assert: "Assert",
  prohibit: "Prohibit",
} as const satisfies Record<z.infer<typeof zGenreEdgeActionEnum>, string>;

export type EdgeAction = keyof typeof EDGE_ACTIONS;

/** What `target_item_id` is to `item_id`, which is always the child side of the edge. */
export const EDGE_TARGET_TITLES: Record<EdgeRelation, string> = {
  classification: "Parent",
  derivation: "Derived from",
  influence: "Influenced by",
};

export const isEdgeRelation = (value: string | null | undefined): value is EdgeRelation =>
  knownOrFallback(value ?? "", zRelationEnum.options, null) !== null;

export const isEdgeAction = (value: string | null | undefined): value is EdgeAction =>
  knownOrFallback(value ?? "", zGenreEdgeActionEnum.options, null) !== null;

/** An edge's `row` is snake_case on the wire; its relation and action stay open to later values. */
export const CurationEdgeRowSchema = z.object({
  decision_id: z.string().nullable().optional(),
  item_id: z.string(),
  relation: z.string(),
  target_item_id: z.string(),
  action: z.string(),
  reason: z.string(),
});

export const CurationEdgeSchema = zGrowResponseCurationRule.extend({ row: CurationEdgeRowSchema });

export type CurationEdge = z.infer<typeof CurationEdgeSchema>;

export const CurationEdgesPageSchema = zGrowResponseCurationEdgesPage.extend({
  results: z.array(CurationEdgeSchema),
});

export type CurationEdgesPage = z.infer<typeof CurationEdgesPageSchema>;

export const CurationRulesSchema = zGrowResponseCurationRules.extend({ edges: z.array(CurationEdgeSchema) });

export type CurationRules = z.infer<typeof CurationRulesSchema>;

export const CurationHistoryPageSchema = zGrowResponseCurationHistoryPage;

export type CurationHistoryPage = z.infer<typeof CurationHistoryPageSchema>;
export type CurationHistoryItem = CurationHistoryPage["results"][number];

export const SourceDifferencesPageSchema = zV1CurationSourceDifferencesRetrieveResponse;

export type SourceDifferencesPage = z.infer<typeof SourceDifferencesPageSchema>;
export type SourceDifference = SourceDifferencesPage["results"][number];
export type SourceDifferenceField = NonNullable<z.infer<typeof zV1CurationSourceDifferencesRetrieveQuery>["field"]>;
export type SourceDifferenceFilter = { field?: SourceDifferenceField; source?: string };

export const SOURCE_DIFFERENCE_FIELDS: Record<SourceDifferenceField, string> = {
  label: "Label",
  kind: "Kind",
  start_year: "Start year",
  end_year: "End year",
  parents: "Parents",
  periods: "Periods",
  existence: "Existence",
  id: "Identifier",
};

export const isSourceDifferenceField = (value: string): value is SourceDifferenceField =>
  Object.hasOwn(SOURCE_DIFFERENCE_FIELDS, value);

/** The `source_differences` contract's source pattern and length. */
export const SOURCE_NAME_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;

/** A history snapshot's row; `list_name` sits next to the columns. */
export const CurationSnapshotSchema = z.record(z.string(), z.union([z.string(), z.boolean(), z.null()]));

export const CurationStatusSchema = zGrowResponseCurationStatus;

export type CurationStatus = z.infer<typeof CurationStatusSchema>;

export const CURATION_ORDERINGS = ["key", "-updated_on"] as const;
export type CurationOrdering = (typeof CURATION_ORDERINGS)[number];

export type CurationRow = Record<string, string>;

const SUPPORTED_KINDS = ["item_id", "tradition_id", "qid", "entity_id", "int", "bool", "text"] as const;
type SupportedKind = (typeof SUPPORTED_KINDS)[number];

/** Null on a kind this build cannot validate. */
const supportedKind = (kind: string): SupportedKind | null => knownOrFallback(kind, SUPPORTED_KINDS, null);

function buildColumnSchema(kind: SupportedKind, optional: boolean, isKey: boolean, choices?: string[]) {
  if (kind === "bool") return z.enum(["true", ""]);
  const value = z.string().trim();
  const filled = optional ? value : value.min(1, "Required");
  if (choices) {
    return filled.refine((entry) => entry === "" || choices.includes(entry), `Must be one of: ${choices.join(", ")}`);
  }
  const keyed = isKey ? filled.regex(/^[^\t]*$/, "Must not contain a tab") : filled;
  if (kind === "text") return keyed;
  const { pattern, message } = PATTERN_KINDS[kind];
  return optional
    ? keyed.refine((entry) => entry === "" || pattern.test(entry), message)
    : keyed.regex(pattern, message);
}

/** Only for a list that `isEditableCurationList` accepts. */
export function buildCurationRowSchema(list: CurationList): z.ZodType<CurationRow> {
  return z.object(
    Object.fromEntries(
      list.columnSpecs.map(({ name, kind, optional, choices }) => {
        const known = supportedKind(kind);
        if (!known) throw new Error(`Unsupported column kind in ${list.name}: ${kind}`);
        return [name, buildColumnSchema(known, optional, list.keyColumns.includes(name), choices)];
      }),
    ),
  ) as z.ZodType<CurationRow>;
}

export function isEditableCurationList(list: CurationList): boolean {
  return list.columnSpecs.every((spec) => supportedKind(spec.kind) !== null);
}

/** The column kind of `column` in `list`, text when unknown. */
export function curationColumnKind(list: CurationList, column: string): SupportedKind {
  return supportedKind(list.columnSpecs.find((spec) => spec.name === column)?.kind ?? "text") ?? "text";
}

const CurationValueSchema = z.union([z.string(), z.boolean(), z.null()]).optional();

/** The row as form values, null when a value cannot be edited without losing it. */
export function toCurationRow(list: CurationList, row: Record<string, unknown>): CurationRow | null {
  const values: [string, string][] = [];
  for (const column of list.columns) {
    const parsed = CurationValueSchema.safeParse(row[column]);
    if (!parsed.success) return null;
    const value = parsed.data;
    values.push([column, typeof value === "boolean" ? (value ? "true" : "") : (value ?? "")]);
  }
  return Object.fromEntries(values);
}

/** A cell's text, for a value of any shape. */
export function curationValueText(value: unknown): string {
  if (value === undefined || value === null) return "";
  return typeof value === "string" ? value : JSON.stringify(value);
}

export const GenreAliasTargetsSchema = zV1CurationGenreAliasTargetsRetrieveResponse;

export const CurationItemSearchSchema = z.object({
  results: z.array(z.object({ id: z.string(), label: z.string() })),
});

const EvidenceItemsSchema = z.array(z.object({ id: z.string(), label: z.string().nullable() }));
const optionalString = z.string().optional().catch(undefined);

/** The API leaves evidence free-form: a field of another shape is dropped without hiding the others. */
export const CurationReviewEvidenceSchema = z.object({
  label: optionalString,
  name: optionalString,
  modified: optionalString,
  instanceOf: EvidenceItemsSchema.optional().catch(undefined),
  subclassOf: EvidenceItemsSchema.optional().catch(undefined),
  hasIndigenousTo: z.boolean().optional().catch(undefined),
  conflictList: optionalString,
  detail: optionalString,
  members: z.array(z.string()).optional().catch(undefined),
  entryUuid: z.uuid().optional().catch(undefined),
  exposure: z
    .object({ recording: z.int(), releaseGroup: z.int(), artist: z.int(), any: z.int() })
    .optional()
    .catch(undefined),
});

export type CurationReviewEvidence = z.infer<typeof CurationReviewEvidenceSchema>;

export const CurationReviewItemsSchema = zV1CurationReviewListResponse;

export type CurationReviewItem = z.infer<typeof CurationReviewItemsSchema>[number];

const UuidOutputSchema = z.object({ uuid: z.string() });

export const AssignSongGenreInputSchema = z.object({
  songs: z.array(z.string()).min(1),
  genre: z.string().nullable(),
});
export type AssignSongGenreInput = z.infer<typeof AssignSongGenreInputSchema>;

const PreviousSongGenreSchema = z.object({ uuid: z.string(), genre: z.string().nullable() });
export const UndoSongGenreInputSchema = z.object({ undoToken: z.uuid() });

const AssignSongGenreWarningSchema = z.string().nullish();

export const AssignSongGenreOutputSchema = z.union([
  UndoSongGenreInputSchema.extend({
    previous: z.array(PreviousSongGenreSchema),
    warning: AssignSongGenreWarningSchema,
  }),
  z.object({
    undoToken: z.never().optional(),
    previous: z.array(PreviousSongGenreSchema.extend({ undoable: z.boolean() })),
    warning: AssignSongGenreWarningSchema,
  }),
]);
export type AssignSongGenreOutput = z.infer<typeof AssignSongGenreOutputSchema>;

const VideoSchema = z.object({
  youtubeVideoId: z.string().max(32).nullable(),
  youtubeUnplayableReason: z.string().nullable(),
});
export type SongVideo = z.infer<typeof VideoSchema>;

export const UpdateSongVideoInputSchema = z.object({
  uuid: z.string(),
  video: VideoSchema,
  previous: VideoSchema,
});
export type UpdateSongVideoInput = z.infer<typeof UpdateSongVideoInputSchema>;

export const SongVideoDetailSchema = z.object({
  uuid: z.string(),
  youtubeVideoId: z.string().nullable().optional(),
  youtubeUnplayableReason: z.string().nullable().optional(),
});

export const GenreTreeRowsSchema = z.array(
  z.object({
    criteria: z
      .object({
        uuid: GenreUuidSchema,
        secondaryParents: z.array(z.object({ uuid: GenreUuidSchema, name: z.string() })),
      })
      .nullable(),
  }),
);

// Mirrors grow-api's EXCLUDED_GENRE_LISTS keys.
export const EXCLUDE_CATEGORIES = {
  theme: "Theme",
  technique: "Technique",
  out_of_scope: "Out of scope",
  duplicate: "Duplicate",
} as const;
export type ExcludeCategory = keyof typeof EXCLUDE_CATEGORIES;
export const ExcludeGenreInputSchema = z.object({
  uuid: z.string(),
  category: z.enum(["theme", "technique", "out_of_scope", "duplicate"]),
});
export type ExcludeGenreInput = z.infer<typeof ExcludeGenreInputSchema>;
export const ExcludeGenreOutputSchema = UuidOutputSchema;

export const UpdateGenreSummaryInputSchema = z.object({
  uuid: GenreUuidSchema,
  summary: z.string().nullable(),
  previous: z.string().nullable(),
});
export type UpdateGenreSummaryInput = z.infer<typeof UpdateGenreSummaryInputSchema>;
const ParentSchema = z.object({ uuid: GenreUuidSchema, name: z.string() });
export const UpdateGenreParentInputSchema = z.object({
  uuid: GenreUuidSchema,
  parent: ParentSchema,
  previous: ParentSchema.nullable(),
});
export type UpdateGenreParentInput = z.infer<typeof UpdateGenreParentInputSchema>;
// The PUT answers a full genre; only `uuid` is kept, which also drops its int64 fields parsed as bigint.
export const UpdateGenreOutputSchema = zV1GenresUpdateResponse
  .omit({ criteriaPlaylist: true })
  .transform(({ uuid }) => ({ uuid }));

export const SetGenreRootInputSchema = z.object({ uuid: GenreUuidSchema, name: z.string() });
export type SetGenreRootInput = z.infer<typeof SetGenreRootInputSchema>;
export const SetGenreRootOutputSchema = UpdateGenreOutputSchema;

const EssentialSongSchema = z.object({
  uuid: z.string(),
  title: z.string(),
  artists: z.array(z.object({ uuid: z.string(), name: z.string() })).nullish(),
});
export type EssentialSong = z.infer<typeof EssentialSongSchema>;
export const UpdateEssentialSongsInputSchema = z.object({
  uuid: GenreUuidSchema,
  tracks: z.array(EssentialSongSchema),
  previous: z.array(EssentialSongSchema),
});
export type UpdateEssentialSongsInput = z.infer<typeof UpdateEssentialSongsInputSchema>;

export const LinkCandidateSchema = z.object({
  uuid: z.string(),
  title: z.string(),
  artists: z.array(z.object({ uuid: z.string(), name: z.string() })).nullish(),
  genre: z.object({ uuid: z.string(), name: z.string() }).nullish(),
});
export type LinkCandidate = z.infer<typeof LinkCandidateSchema>;
export const LinkSuggestionsSchema = z.array(LinkCandidateSchema);
