import { z } from "zod";

export const GenreUuidSchema = z.string().uuid().brand<"GenreUuid">();

export const ArtistUuidSchema = z.string().uuid().brand<"ArtistUuid">();
export const SongUuidSchema = z.string().uuid().brand<"SongUuid">();

export type GenreUuid = z.infer<typeof GenreUuidSchema>;
export type ArtistUuid = z.infer<typeof ArtistUuidSchema>;
export type SongUuid = z.infer<typeof SongUuidSchema>;

function toId<S extends z.ZodType<string>>(schema: S) {
  return (value: string | null): z.infer<S> | null => {
    const parsed = schema.safeParse(value);
    return parsed.success ? parsed.data : null;
  };
}

/** The id as a `GenreUuid`, or null when it is absent or malformed (e.g. a raw URL value). */
export const toGenreUuid = toId(GenreUuidSchema);

/** The id as an `ArtistUuid`, or null when it is absent or malformed (e.g. a raw URL value). */
export const toArtistUuid = toId(ArtistUuidSchema);

/** The id as a `SongUuid`, or null when it is absent or malformed (e.g. a raw URL value). */
export const toSongUuid = toId(SongUuidSchema);
