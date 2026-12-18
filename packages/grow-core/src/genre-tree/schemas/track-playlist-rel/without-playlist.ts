import { z } from "zod";

import { PaginatedResponseSchema } from "../../../transport/lib/paginated-response";

export const makeTrackPlaylistRelSchema = <T extends z.ZodTypeAny>(trackSchema: T) =>
  z.object({
    track: trackSchema,
    // null for playlists without a play order (genre playlists are ordered by track id).
    position: z.number().int().min(1).nullable(),
  });

export type TrackPlaylistRel<T extends z.ZodTypeAny> = z.infer<ReturnType<typeof makeTrackPlaylistRelSchema<T>>>;

export const makeTrackPlaylistRelPageSchema = <T extends z.ZodTypeAny>(trackSchema: T) =>
  PaginatedResponseSchema(makeTrackPlaylistRelSchema(trackSchema));
