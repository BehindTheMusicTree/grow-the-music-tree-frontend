import { zV1GenresHistoryListResponse } from "@behindthemusictree/grow-api";
import type { z } from "zod";

export const GenreHistorySchema = zV1GenresHistoryListResponse.superRefine((entries, ctx) => {
  entries.forEach((entry, index) => {
    if (!/\S/.test(entry.action)) {
      ctx.addIssue({ code: "custom", path: [index, "action"], message: "Blank history action" });
    }
  });
});

export type GenreHistoryEntry = z.output<typeof GenreHistorySchema>[number];
