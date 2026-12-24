"use client";

import { hashKey, useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { toast } from "sonner";
import type { z } from "zod";
import {
  INLINE_ERROR_META,
  fieldErrorMessages,
  useFetchWrapper,
  useValidatedMutation,
} from "@behindthemusictree/grow-core/transport";
import { getGrowBackendBaseUrl } from "@lib/site-urls";

type Fetch = ReturnType<typeof useFetchWrapper>["fetch"];

const CURATION_QUERY_ROOTS = new Set(["referenceSongs", "referenceGenres", "toRefineSongs"]);
const isCurationQuery = (key: QueryKey) => typeof key[0] === "string" && CURATION_QUERY_ROOTS.has(key[0]);

interface CurationMutationConfig<I, O> {
  inputSchema: z.ZodType<I, unknown>;
  outputSchema: z.ZodType<O, unknown>;
  request: (fetch: Fetch, input: I) => Promise<unknown>;
  optimistic?: (queryClient: QueryClient, input: I) => QueryKey[];
  undo?: (input: I, output: O) => I | null;
  undoAction?: (output: O) => (() => void) | undefined;
  message: (input: I, output: O) => string;
  /** Shown as a warning toast instead of a success; the change still stands and keeps its undo. */
  warning?: (output: O) => boolean;
  pendingLabel: (input: I) => string;
  /** Tree-restructuring writes keep the blocking overlay; others show pending on their own control. */
  blocking?: boolean;
}

export function useCurationMutation<I, O>(config: CurationMutationConfig<I, O>) {
  const { fetch } = useFetchWrapper(getGrowBackendBaseUrl);
  const queryClient = useQueryClient();

  const mutation = useValidatedMutation({
    inputSchema: config.inputSchema,
    outputSchema: config.outputSchema,
    mutationFn: (input: I) => config.request(fetch, input),
    meta: {
      blocking: config.blocking,
      ...INLINE_ERROR_META,
      pendingLabel: (input: unknown) => config.pendingLabel(input as I),
    },
    onMutate: async (input: I) => {
      await queryClient.cancelQueries({ predicate: (query) => isCurationQuery(query.queryKey) });
      const snapshot = queryClient.getQueriesData({ predicate: (query) => isCurationQuery(query.queryKey) });
      const touched = new Set((config.optimistic?.(queryClient, input) ?? []).map((key) => hashKey(key)));
      return { snapshot: snapshot.filter(([key]) => touched.has(hashKey(key))) };
    },
    onError: (error: Error, _input: I, context?: { snapshot: [QueryKey, unknown][] }) => {
      context?.snapshot.forEach(([key, data]) => queryClient.setQueryData<unknown>(key, data));
      toast.error(fieldErrorMessages(error).join(" ") || error.message);
    },
    onSuccess: (output: O, input: I) => {
      const inverse = config.undo?.(input, output) ?? null;
      const onUndo = config.undoAction?.(output) ?? (inverse ? () => mutation.mutate(inverse) : undefined);
      const options = { action: onUndo ? { label: "Undo", onClick: onUndo } : undefined };
      if (config.warning?.(output)) toast.warning(config.message(input, output), options);
      else toast.success(config.message(input, output), options);
    },
    onSettled: () => queryClient.invalidateQueries({ predicate: (query) => isCurationQuery(query.queryKey) }),
  });
  return mutation;
}
