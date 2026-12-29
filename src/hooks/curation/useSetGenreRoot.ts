"use client";

import { useCurationMutation } from "@hooks/curation/useCurationMutation";
import { SetGenreRootInputSchema, SetGenreRootOutputSchema } from "@schemas/api/curation";

export function useSetGenreRoot() {
  return useCurationMutation({
    inputSchema: SetGenreRootInputSchema,
    outputSchema: SetGenreRootOutputSchema,
    request: (fetch, { uuid }) =>
      fetch(`genres/${uuid}/`, true, { method: "PUT", body: JSON.stringify({ parent: null }) }),
    message: ({ name }) => `${name} will be a root after the next graph import`,
    pendingLabel: ({ name }) => `Saving ${name} as a root…`,
  });
}
