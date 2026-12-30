import { z } from "zod";
import {
  zV1CurationGenresCreateResponse,
  zV1GenresListResponse,
  zV1GenresOverviewRetrieveResponse,
} from "@behindthemusictree/grow-api";
import { ReferenceGenreDetailedSchema, type ReferenceGenreDetailed } from "./schemas/reference-genre";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { libraryQueryKeys } from "./api/library";
import { useCallback, useState } from "react";

import { useFetchWrapper } from "../transport/useFetchWrapper";
import { parseWithLog } from "../transport/lib/parse-with-log";
import { PaginatedResponseSchema } from "../transport/lib/paginated-response";
import { useQueryWithParse } from "../transport/lib/use-query-with-parse";
import { useValidatedMutation } from "../transport/lib/use-validated-mutation";
import { assertReferenceScope, type GenreScope } from "./lib/reference-scope";
import { fieldErrorMessages } from "../transport/lib/field-errors";
import { BadRequestError, InvalidInputError } from "../transport/app-errors/app-error";
import { INLINE_ERROR_META } from "../transport/lib/inline-error-meta";
import { readRetry, toResourceResult, type ResourceResult } from "../transport/lib/resource-result";
import { CriteriaDetailedSchema, CriteriaDetailed } from "./schemas/criteria/detailed";
import { CriteriaOverviewSchema, CriteriaOverview } from "./schemas/criteria/overview";
import { CriteriaMinimumSchema } from "./schemas/criteria/minimum";
import { CriteriaSimpleSchema } from "./schemas/criteria/simple";
import { CriteriaCreationSchema } from "./schemas/criteria/creation";
import { CriteriaUpdateSchema } from "./schemas/criteria/update";
import { GenreUuidSchema, toGenreUuid, type GenreUuid } from "./schemas/ids";
import { genreEndpoints, genreQueryKeys } from "./api/genres";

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
    queryFn: () => fetch(genreEndpoints.reference.list(), true, {}, { page, pageSize }),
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
      const response = await fetch(genreEndpoints.reference.detail(id), true);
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
  const { data, error, isPending, refetch } = useQueryWithParse({
    queryKey: [...genreQueryKeys.reference.detail(genreUuid), getBackendBaseUrl(), "ancestorEdgesV1"],
    queryFn: () => fetch(genreEndpoints.reference.detail(genreUuid), true),
    schema,
    context: "useFetchGenreDetail",
    enabled: validUuid !== null,
    retry: readRetry,
    meta: INLINE_ERROR_META,
  });

  const result = toResourceResult({ id, isValidId: validUuid !== null, data, error, isPending, refetch });
  return result.status === "success" ? { status: "success", genre: result.data } : result;
}

/** The genre carrying a Wikidata item id: `undefined` while loading or disabled, `null` when the API has none. */
export function useGenreByWikidataId(qid: string | null, scope: GenreScope, getBackendBaseUrl: () => string) {
  assertReferenceScope(scope);
  const { fetch } = useFetchWrapper(getBackendBaseUrl);
  const { data, ...rest } = useQueryWithParse({
    queryKey: genreQueryKeys.reference.byWikidataId(qid ?? ""),
    queryFn: () => fetch(genreEndpoints.reference.list(), true, {}, { wikidataId: qid ?? "", pageSize: 1 }),
    schema: zV1GenresListResponse,
    context: "useGenreByWikidataId",
    enabled: qid !== null,
    meta: INLINE_ERROR_META,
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
        parseWithLog(schema, await fetch(genreEndpoints.reference.overview(id), true), "useFetchGenreOverview"),
      staleTime: GENRE_OVERVIEW_STALE_TIME_MS,
      retry: readRetry,
      // The cover is decorative: a failed overview keeps the default cover, with no inline error and no toast.
      meta: INLINE_ERROR_META,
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

const latestTreeRefresh = new WeakMap<QueryClient, Promise<unknown>>();

/** A newer refresh cancels the older one's refetch, whose promise then resolves early: wait for the newest. */
async function waitForNewestTreeRefresh(queryClient: QueryClient) {
  let awaited: Promise<unknown> | undefined;
  while (awaited !== latestTreeRefresh.get(queryClient)) {
    awaited = latestTreeRefresh.get(queryClient);
    await awaited;
  }
}

function useRefreshGenreTree() {
  const queryClient = useQueryClient();

  // Returned so the mutation stays pending until the tree has refetched.
  return ({ changedUuid, deletedUuid }: { changedUuid?: GenreUuid; deletedUuid?: GenreUuid } = {}) => {
    const queryKeys = genreQueryKeys.reference;
    if (deletedUuid) {
      // Evicted rather than invalidated: refetching a deleted genre 404s and would hold the delete pending.
      queryClient.removeQueries({ queryKey: queryKeys.detail(deletedUuid) });
      queryClient.removeQueries({ queryKey: queryKeys.overview(deletedUuid) });
    }
    // Reference selection reads nest under `queryKeys.all`.
    latestTreeRefresh.set(queryClient, Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.all }),
      ...(changedUuid ? [queryClient.invalidateQueries({ queryKey: queryKeys.detail(changedUuid) })] : []),
      queryClient.invalidateQueries({ queryKey: libraryQueryKeys.reference.songs.all }),
    ]));
    return waitForNewestTreeRefresh(queryClient);
  };
}

/** Declares a genre in the curation; it only enters the tree at the next graph import, so nothing is refreshed. */
export function useCreateGenre(scope: GenreScope, getBackendBaseUrl: () => string) {
  assertReferenceScope(scope);
  const { fetch } = useFetchWrapper(getBackendBaseUrl);

  return useValidatedMutation({
    inputSchema: CriteriaCreationSchema,
    outputSchema: zV1CurationGenresCreateResponse,
    mutationFn: (data) =>
      fetch(genreEndpoints.declare(), true, {
        method: "POST",
        body: JSON.stringify(data),
      }),
    meta: { blocking: false },
  });
}

/** Cancels a declared genre that the graph has not imported yet. */
export function useCancelGenreCreation(scope: GenreScope, getBackendBaseUrl: () => string) {
  assertReferenceScope(scope);
  const { fetch } = useFetchWrapper(getBackendBaseUrl);

  return useValidatedMutation({
    inputSchema: z.object({ itemId: z.string().min(1) }),
    outputSchema: z.null(),
    mutationFn: ({ itemId }) => fetch(genreEndpoints.cancelDeclaration(itemId), true, { method: "DELETE" }),
    meta: { blocking: false, ...INLINE_ERROR_META },
  });
}

/**
 * `isPending` covers the PUT only, so a popup can close right after it. `updatingUuids` keeps each
 * genre from its PUT until the refetch that follows, for a control that reports the change until the tree shows it.
 */
export function useUpdateGenre(scope: GenreScope, getBackendBaseUrl: () => string) {
  assertReferenceScope(scope);
  const refreshGenreTree = useRefreshGenreTree();
  const { fetch } = useFetchWrapper(getBackendBaseUrl);
  // One entry per update in flight, so overlapping updates of a genre each hold it.
  const [updatingUuids, setUpdatingUuids] = useState<readonly GenreUuid[]>([]);
  const settle = (uuid: GenreUuid) => setUpdatingUuids((uuids) => {
    const index = uuids.indexOf(uuid);
    return uuids.filter((_, i) => i !== index);
  });
  // Unlike `formErrors`, names the genre, so the message is not shown on the one selected next.
  const [rejectedUpdate, setRejectedUpdate] = useState<{ uuid: GenreUuid; message: string } | null>(null);

  const { mutate, mutateAsync, isPending, formErrors } = useValidatedMutation({
    inputSchema: z.object({
      uuid: GenreUuidSchema,
      data: CriteriaUpdateSchema,
    }),
    outputSchema: CriteriaDetailedSchema,
    mutationFn: async ({ uuid, data }) => {
      const response = await fetch(genreEndpoints.reference.update(uuid), true, {
        method: "PUT",
        body: JSON.stringify(data),
      });
      return response;
    },
    onMutate: ({ uuid }) => {
      setUpdatingUuids((uuids) => [...uuids, uuid]);
      setRejectedUpdate((rejected) => (rejected?.uuid === uuid ? null : rejected));
    },
    onError: (error, { uuid }) => {
      settle(uuid);
      // 400s are left out of the global toast; other errors already reach it or the banner.
      if (error instanceof InvalidInputError || error instanceof BadRequestError) {
        setRejectedUpdate({ uuid, message: fieldErrorMessages(error).join(" ") || error.message });
      }
    },
    onSuccess: (_, { uuid }) => {
      void refreshGenreTree({ changedUuid: uuid }).finally(() => settle(uuid));
    },
  });

  const renameGenre = (uuid: GenreUuid, name: string) => {
    mutate({ uuid, data: { name } });
  };

  const updateGenreParent = async (uuid: GenreUuid, parentUuid: GenreUuid | null) => {
    await mutateAsync({ uuid, data: { parent: parentUuid } });
  };

  return { mutate, renameGenre, updateGenreParent, isPending, updatingUuids, rejectedUpdate, formErrors };
}

export function useDeleteGenre(scope: GenreScope, getBackendBaseUrl: () => string) {
  assertReferenceScope(scope);
  const refreshGenreTree = useRefreshGenreTree();
  const { fetch } = useFetchWrapper(getBackendBaseUrl);

  return useValidatedMutation({
    inputSchema: z.object({ uuid: GenreUuidSchema }),
    outputSchema: z.null(),
    mutationFn: async ({ uuid }) => {
      // Global error handling makes the wrapper return null too, indistinguishable from a 204.
      return fetch(genreEndpoints.reference.delete(uuid), true, { method: "DELETE" }, undefined, false);
    },
    onSuccess: (_, { uuid }) => refreshGenreTree({ deletedUuid: uuid }),
  });
}
