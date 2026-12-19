"use client";

import { genreQueryKeys, type CriteriaOverview } from "@behindthemusictree/grow-core/genre-tree";
import { useCurationMutation } from "@hooks/curation/useCurationMutation";
import { UpdateGenreOutputSchema, UpdateGenreSummaryInputSchema } from "@schemas/api/curation";

export function useUpdateGenreSummary() {
  return useCurationMutation({
    inputSchema: UpdateGenreSummaryInputSchema,
    outputSchema: UpdateGenreOutputSchema,
    request: (fetch, { uuid, summary }) =>
      fetch(`genres/${uuid}/`, true, false, { method: "PUT", body: JSON.stringify({ summary }) }),
    optimistic: (queryClient, { uuid, summary }) => {
      const key = genreQueryKeys.reference.overview(uuid);
      queryClient.setQueryData(key, (data: CriteriaOverview | undefined) => (data ? { ...data, summary } : data));
      return [key];
    },
    undo: ({ uuid, summary, previous }) => ({ uuid, summary: previous, previous: summary }),
    message: () => "Summary saved",
    pendingLabel: () => "Saving summary…",
    blocking: false,
  });
}
