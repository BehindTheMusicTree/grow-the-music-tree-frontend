import { z } from "zod";
import {
  zV1GenresListResponse,
  zV1GenresOverviewRetrieveResponse,
} from "@behindthemusictree/grow-api";
import { ReferenceGenreDetailedSchema, type ReferenceGenreDetailed } from "./schemas/reference-genre";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import { useFetchWrapper } from "../transport/useFetchWrapper";
import { useInvalidateAllGenrePlaylistQueries } from "./useGenrePlaylist";
import { parseWithLog } from "../transport/lib/parse-with-log";
import { PaginatedResponseSchema } from "../transport/lib/paginated-response";
import { useQueryWithParse } from "../transport/lib/use-query-with-parse";
import { useValidatedMutation } from "../transport/lib/use-validated-mutation";
import { Scope } from "../transport/lib/scope";
import { assertReferenceScope, type GenreScope } from "./lib/reference-scope";
import { resourceRetry, toResourceResult, type ResourceResult } from "../transport/lib/resource-result";
import { CriteriaDetailedSchema, CriteriaDetailed } from "./schemas/criteria/detailed";
import { CriteriaOverviewSchema, CriteriaOverview } from "./schemas/criteria/overview";
import { CriteriaMinimumSchema } from "./schemas/criteria/minimum";
import { CriteriaSimpleSchema } from "./schemas/criteria/simple";
import { CriteriaCreationSchema } from "./schemas/criteria/creation";
import { CriteriaUpdateSchema } from "./schemas/criteria/update";
import { GenreUuidSchema, toGenreUuid, type GenreUuid } from "./schemas/ids";
import { genreEndpoints, genreQueryKeys, genreUpdateMutationKey } from "./api/genres";

export function useListGenres(
  page = 1,
  pageSize: number | string = 50,
  scope: GenreScope,
  getBackendBaseUrl: () => string,
) {
  assertReferenceScope(scope);
  const { fetch } = useFetchWrapper(getBackendBaseUrl);

  return useQueryWithParse({
    queryKey: genreQueryKeys.reference.list(page),
    queryFn: () => fetch(genreEndpoints.reference.list(), true, false, {}, { page, pageSize }),
    schema: zV1GenresListResponse,
    context: "useListGenres",
    enabled: true,
  });
}

export function useFetchGenre(scope: GenreScope, getBackendBaseUrl: () => string) {
  assertReferenceScope(scope);
  const { fetch } = useFetchWrapper(getBackendBaseUrl);

  return useCallback(
    async (id: GenreUuid): Promise<GenreDetail> => {
      const response = await fetch(genreEndpoints.reference.detail(id), true, false);
      return parseWithLog(ReferenceGenreDetailedSchema, response, "useFetchGenre");
    },
    [fetch],
  );
}

/** The reference genre detail, as the API serves it. */
export type GenreDetail = ReferenceGenreDetailed;

export type UseGenreResult<D extends GenreDetail = GenreDetail> =
  | Exclude<ResourceResult<D>, { status: "success" }>
  | { status: "success"; genre: D };

/** `id` may be a raw URL value: a malformed uuid is not found without a request. */
export function useFetchGenreDetail<D extends GenreDetail = GenreDetail>(
  id: string | null,
  scope: GenreScope,
  getBackendBaseUrl: () => string,
  // The default only applies when D is left at its GenreDetail default.
  schema: z.ZodType<D, unknown> = ReferenceGenreDetailedSchema as unknown as z.ZodType<D, unknown>,
): UseGenreResult<D> {
  assertReferenceScope(scope);
  const { fetch } = useFetchWrapper(getBackendBaseUrl);

  const validUuid = toGenreUuid(id);
  // Disabled queries never run queryFn, so the empty placeholder is only a stable cache key.
  const genreUuid = validUuid ?? ("" as GenreUuid);
  const { data, error, isPending } = useQueryWithParse({
    queryKey: [...genreQueryKeys.reference.detail(genreUuid), getBackendBaseUrl(), "ancestorEdgesV1"],
    queryFn: () => fetch(genreEndpoints.reference.detail(genreUuid), true, false),
    schema,
    context: "useFetchGenreDetail",
    enabled: validUuid !== null,
    retry: resourceRetry,
  });

  const result = toResourceResult({ id, isValidId: validUuid !== null, data, error, isPending });
  return result.status === "success" ? { status: "success", genre: result.data } : result;
}

/** The genre carrying a Wikidata item id: `undefined` while loading or disabled, `null` when the API has none. */
export function useGenreByWikidataId(qid: string | null, scope: GenreScope, getBackendBaseUrl: () => string) {
  assertReferenceScope(scope);
  const { fetch } = useFetchWrapper(getBackendBaseUrl);
  const { data, ...rest } = useQueryWithParse({
    queryKey: genreQueryKeys.reference.byWikidataId(qid ?? ""),
    queryFn: () => fetch(genreEndpoints.reference.list(), true, false, {}, { wikidataId: qid ?? "", pageSize: 1 }),
    schema: zV1GenresListResponse,
    context: "useGenreByWikidataId",
    enabled: qid !== null,
  });
  return { ...rest, data: data === undefined ? undefined : (data.results[0] ?? null) };
}

/** The reference genre overview, as the API serves it. */
export type GenreOverview = CriteriaOverview | z.output<typeof zV1GenresOverviewRetrieveResponse>;

const GENRE_OVERVIEW_STALE_TIME_MS = 60_000;

function useGenreOverviewQueryOptions<O extends GenreOverview>(
  scope: GenreScope,
  getBackendBaseUrl: () => string,
  schema: z.ZodType<O, unknown>,
) {
  assertReferenceScope(scope);
  const { fetch } = useFetchWrapper(getBackendBaseUrl);

  return useCallback(
    (id: GenreUuid) => ({
      queryKey: genreQueryKeys.reference.overview(id),
      queryFn: async () =>
        parseWithLog(schema, await fetch(genreEndpoints.reference.overview(id), true, false), "useFetchGenreOverview"),
      staleTime: GENRE_OVERVIEW_STALE_TIME_MS,
      retry: resourceRetry,
    }),
    [fetch, schema],
  );
}

export function useFetchGenreOverview<O extends GenreOverview = GenreOverview>(
  id: GenreUuid | null,
  scope: GenreScope,
  getBackendBaseUrl: () => string,
  // The default only applies when O is left at its GenreOverview default.
  schema: z.ZodType<O, unknown> = zV1GenresOverviewRetrieveResponse as unknown as z.ZodType<O, unknown>,
) {
  const queryOptions = useGenreOverviewQueryOptions(scope, getBackendBaseUrl, schema);
  // Disabled queries never run queryFn, so the empty placeholder is only a stable cache key.
  return useQuery({ ...queryOptions(id ?? ("" as GenreUuid)), enabled: id !== null });
}

export function usePrefetchGenreOverview<O extends GenreOverview = GenreOverview>(
  scope: GenreScope,
  getBackendBaseUrl: () => string,
  schema: z.ZodType<O, unknown> = zV1GenresOverviewRetrieveResponse as unknown as z.ZodType<O, unknown>,
) {
  const queryClient = useQueryClient();
  const queryOptions = useGenreOverviewQueryOptions(scope, getBackendBaseUrl, schema);
  return useCallback((id: GenreUuid) => queryClient.prefetchQuery(queryOptions(id)), [queryClient, queryOptions]);
}

function useRefreshGenreTree(scope: Scope) {
  const queryClient = useQueryClient();
  const invalidateAllGenrePlaylistQueries = useInvalidateAllGenrePlaylistQueries();

  // Returned so the mutation stays pending until the tree has refetched.
  return ({ changedUuid, deletedUuid }: { changedUuid?: GenreUuid; deletedUuid?: GenreUuid } = {}) => {
    const queryKeys = scope === "reference" ? genreQueryKeys.reference : genreQueryKeys.me;
    if (deletedUuid) {
      // Evicted rather than invalidated: refetching a deleted genre 404s and would hold the delete pending.
      queryClient.removeQueries({ queryKey: queryKeys.detail(deletedUuid) });
      queryClient.removeQueries({ queryKey: queryKeys.overview(deletedUuid) });
    }
    // Reference selection reads nest under `queryKeys.all`; the personal scope has none to refresh.
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.all }),
      ...(changedUuid ? [queryClient.invalidateQueries({ queryKey: queryKeys.detail(changedUuid) })] : []),
      invalidateAllGenrePlaylistQueries(),
    ]);
  };
}

export function useCreateGenre(scope: Scope, getBackendBaseUrl: () => string) {
  const refreshGenreTree = useRefreshGenreTree(scope);
  const { fetch } = useFetchWrapper(getBackendBaseUrl);

  return useValidatedMutation({
    inputSchema: CriteriaCreationSchema,
    outputSchema: CriteriaDetailedSchema,
    mutationFn: async (data) => {
      const endpoint = scope === "reference" ? genreEndpoints.reference.create() : genreEndpoints.me.create();
      const response = await fetch(endpoint, true, scope === "me", {
        method: "POST",
        body: JSON.stringify(data),
      });
      return response;
    },
    onSuccess: () => refreshGenreTree(),
  });
}

export function useUpdateGenre(scope: Scope, getBackendBaseUrl: () => string) {
  const refreshGenreTree = useRefreshGenreTree(scope);
  const { fetch } = useFetchWrapper(getBackendBaseUrl);

  const { mutate, mutateAsync, isPending, formErrors } = useValidatedMutation({
    inputSchema: z.object({
      uuid: GenreUuidSchema,
      data: CriteriaUpdateSchema,
    }),
    outputSchema: CriteriaDetailedSchema,
    mutationFn: async ({ uuid, data }) => {
      const endpoint = scope === "reference" ? genreEndpoints.reference.update(uuid) : genreEndpoints.me.update(uuid);
      const response = await fetch(endpoint, true, scope === "me", {
        method: "PUT",
        body: JSON.stringify(data),
      });
      return response;
    },
    mutationKey: genreUpdateMutationKey,
    onSuccess: (_, { uuid }) => {
      void refreshGenreTree({ changedUuid: uuid });
    },
  });

  const renameGenre = (uuid: GenreUuid, name: string) => {
    mutate({ uuid, data: { name } });
  };

  const updateGenreParent = async (uuid: GenreUuid, parentUuid: GenreUuid | null) => {
    await mutateAsync({ uuid, data: { parent: parentUuid } });
  };

  return { mutate, renameGenre, updateGenreParent, isPending, formErrors };
}

export function useDeleteGenre(scope: Scope, getBackendBaseUrl: () => string) {
  const refreshGenreTree = useRefreshGenreTree(scope);
  const { fetch } = useFetchWrapper(getBackendBaseUrl);

  return useValidatedMutation({
    inputSchema: z.object({ uuid: GenreUuidSchema }),
    outputSchema: z.null(),
    mutationFn: async ({ uuid }) => {
      const endpoint = scope === "reference" ? genreEndpoints.reference.delete(uuid) : genreEndpoints.me.delete(uuid);
      // Global error handling makes the wrapper return null too, indistinguishable from a 204.
      return fetch(endpoint, true, scope === "me", { method: "DELETE" }, undefined, false, true);
    },
    onSuccess: (_, { uuid }) => refreshGenreTree({ deletedUuid: uuid }),
  });
}
