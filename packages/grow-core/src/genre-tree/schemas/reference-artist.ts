import { z } from "zod";
import { zV1ArtistsRetrieveResponse } from "@behindthemusictree/grow-api";
import { ArtistDetailedSchema } from "./artist-detailed";

/** Re-parses a generated response into the UI shape: the generated contract leaves `image`, `origin` and link urls loose, and shared consumers expect branded ids. */
function intoUiShape<Out extends z.ZodType>(target: Out) {
  return (value: unknown, ctx: z.RefinementCtx): z.output<Out> => {
    const parsed = target.safeParse(value);
    if (parsed.success) return parsed.data;
    for (const issue of parsed.error.issues) ctx.addIssue({ code: "custom", path: issue.path, message: issue.message });
    return z.NEVER;
  };
}

export const ReferenceArtistSchema = zV1ArtistsRetrieveResponse.transform(intoUiShape(ArtistDetailedSchema));
