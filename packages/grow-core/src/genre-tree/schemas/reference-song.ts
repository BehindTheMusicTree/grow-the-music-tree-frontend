import { z } from "zod";
import { zV1LibrarySongsRetrieveResponse } from "@behindthemusictree/grow-api";
import { SongDetailedSchema } from "./song/detailed";

// Shared song consumers take the branded `me` shape: re-parse into it once the generated contract holds.
// The backend sends `album: null` for a song without album; the generated root requires an object.
export const ReferenceSongSchema = zV1LibrarySongsRetrieveResponse.omit({ playlists: true }).extend({
  album: zV1LibrarySongsRetrieveResponse.shape.album.nullable(),
}).transform((song, ctx) => {
  const branded = SongDetailedSchema.safeParse(song);
  if (branded.success) return branded.data;
  for (const issue of branded.error.issues) ctx.addIssue({ code: "custom", path: issue.path, message: issue.message });
  return z.NEVER;
});
