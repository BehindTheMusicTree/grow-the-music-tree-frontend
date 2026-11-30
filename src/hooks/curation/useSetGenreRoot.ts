"use client";

import { useCurationMutation } from "@hooks/curation/useCurationMutation";
import { SetGenreRootInputSchema, SetGenreRootOutputSchema } from "@schemas/api/curation";

export function useSetGenreRoot() {
  return useCurationMutation({
    inputSchema: SetGenreRootInputSchema,
    outputSchema: SetGenreRootOutputSchema,
    request: (fetch, { uuid }) =>
      fetch(`genres/${uuid}/`, true, false, { method: "PUT", body: JSON.stringify({ parent: null }) }),
    message: ({ name }) => `Made ${name} a root`,
    pendingLabel: ({ name }) => `Making ${name} a root…`,
  });
}
