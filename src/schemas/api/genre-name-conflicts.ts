import type { zV1GenresNameConflictsListResponse } from "@behindthemusictree/grow-api";
import type { z } from "zod";

export type GenreNameConflictGroup = z.output<typeof zV1GenresNameConflictsListResponse>[number];
export type ConflictingGenre = GenreNameConflictGroup["genres"][number];
