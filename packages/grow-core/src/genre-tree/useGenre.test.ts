import { describe, it, expect, beforeEach, vi } from "vitest";
import { renderHook } from "@testing-library/react";

const {
  fetchMock,
  useSessionMock,
  useQueryWithParseMock,
  useValidatedMutationMock,
  invalidateAllGenrePlaylistQueriesMock,
  invalidateQueriesMock,
  removeQueriesMock,
  parseWithLogMock,
  useQueryMock,
  prefetchQueryMock,
} = vi.hoisted(() => ({
  fetchMock: vi.fn(),
  useSessionMock: vi.fn(),
  useQueryWithParseMock: vi.fn(),
  useValidatedMutationMock: vi.fn(),
  invalidateAllGenrePlaylistQueriesMock: vi.fn(),
  invalidateQueriesMock: vi.fn(),
  removeQueriesMock: vi.fn(),
  parseWithLogMock: vi.fn(),
  useQueryMock: vi.fn(),
  prefetchQueryMock: vi.fn(),
}));

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    useQuery: (options: unknown) => useQueryMock(options),
    useQueryClient: () => ({
      invalidateQueries: invalidateQueriesMock,
      removeQueries: removeQueriesMock,
      prefetchQuery: prefetchQueryMock,
    }),
  };
});

vi.mock("../transport/useFetchWrapper", () => ({
  useFetchWrapper: () => ({ fetch: fetchMock }),
}));

vi.mock("../auth/SessionContext", () => ({
  useSession: () => useSessionMock(),
}));

vi.mock("./useGenrePlaylist", () => ({
  useInvalidateAllGenrePlaylistQueries: () => invalidateAllGenrePlaylistQueriesMock,
}));

vi.mock("../transport/lib/use-query-with-parse", () => ({
  useQueryWithParse: (options: unknown) => useQueryWithParseMock(options),
}));

vi.mock("../transport/lib/use-validated-mutation", () => ({
  useValidatedMutation: (options: unknown) => useValidatedMutationMock(options),
}));

vi.mock("../transport/lib/parse-with-log", () => ({
  parseWithLog: (...args: unknown[]) => parseWithLogMock(...args),
}));

import {
  useListGenres,
  useFetchGenre,
  useFetchGenreDetail,
  useGenreByWikidataId,
  useFetchGenreOverview,
  usePrefetchGenreOverview,
  useCreateGenre,
  useUpdateGenre,
  useDeleteGenre,
} from "./useGenre";
import { genreUpdateMutationKey } from "./api/genres";
import { makeGenrePlaylistUuid, makeGenreUuid } from "./testing";
import { BackendError } from "../transport/app-errors/app-error";
import { ErrorCode } from "../transport/app-errors/app-error-codes";

const getBackendBaseUrl = () => "https://backend.example.com";

async function expectPendingUntilRefetched(settle: () => Promise<unknown>) {
  let finishRefetch!: () => void;
  invalidateQueriesMock.mockReturnValueOnce(new Promise<void>((resolve) => (finishRefetch = resolve)));
  let resolved = false;
  const settled = settle().then(() => (resolved = true));
  await Promise.resolve();

  expect(resolved).toBe(false);
  finishRefetch();
  await settled;
  expect(resolved).toBe(true);
}

describe("useGenre", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useSessionMock.mockReturnValue({ session: { accessToken: "token" }, sessionRestored: true });
    useQueryWithParseMock.mockReturnValue({ data: undefined, error: null, isPending: true });
    useValidatedMutationMock.mockReturnValue({ mutate: vi.fn(), formErrors: [] });
  });

  describe("useListGenres", () => {
    it("refuses the me scope before any request", () => {
      useSessionMock.mockReturnValue({ session: { accessToken: "token" }, sessionRestored: true });
      expect(() => renderHook(() => useListGenres(1, 50, "me" as never, getBackendBaseUrl))).toThrow(/reference scope/);
      expect(useQueryWithParseMock).not.toHaveBeenCalled();
    });

    it("queries the reference endpoint and is always enabled for the reference scope", () => {
      renderHook(() => useListGenres(2, 50, "reference", getBackendBaseUrl));
      const { queryKey, enabled, queryFn } = useQueryWithParseMock.mock.calls[0][0];

      expect(queryKey).toEqual(["referenceGenres", "list", 2]);
      expect(enabled).toBe(true);

      queryFn();
      expect(fetchMock).toHaveBeenCalledWith("genres/", true, false, {}, { page: 2, pageSize: 50 });
    });


  });

  describe("useFetchGenre", () => {
    it("fetches the reference detail endpoint and validates the response", async () => {
      fetchMock.mockResolvedValue({ uuid: "g1" });
      parseWithLogMock.mockReturnValue({ uuid: "g1" });
      const { result } = renderHook(() => useFetchGenre("reference", getBackendBaseUrl));

      const genre = await result.current(makeGenreUuid("g1"));

      expect(fetchMock).toHaveBeenCalledWith(`genres/${makeGenreUuid("g1")}/`, true, false);
      expect(parseWithLogMock).toHaveBeenCalledWith(expect.anything(), { uuid: "g1" }, "useFetchGenre");
      expect(genre).toEqual({ uuid: "g1" });
    });

  });

  describe("useFetchGenreDetail", () => {
    it("queries the reference detail without reusing entries cached before ancestor edges", () => {
      renderHook(() => useFetchGenreDetail(makeGenreUuid("g1"), "reference", getBackendBaseUrl));
      const { queryKey, enabled, queryFn } = useQueryWithParseMock.mock.calls[0][0];

      expect(queryKey).toEqual(["referenceGenres", "detail", makeGenreUuid("g1"), "https://backend.example.com", "ancestorEdgesV1"]);
      expect(enabled).toBe(true);

      queryFn();
      expect(fetchMock).toHaveBeenCalledWith(`genres/${makeGenreUuid("g1")}/`, true, false);
    });


    it("is idle and disabled when there is no selected id", () => {
      const { result } = renderHook(() => useFetchGenreDetail(null, "reference", getBackendBaseUrl));

      expect(useQueryWithParseMock.mock.calls[0][0].enabled).toBe(false);
      expect(result.current).toEqual({ status: "idle" });
    });

    it("is not found without a request when the uuid is malformed", () => {
      const { result } = renderHook(() => useFetchGenreDetail("not-a-uuid", "reference", getBackendBaseUrl));

      expect(useQueryWithParseMock.mock.calls[0][0].enabled).toBe(false);
      expect(result.current).toEqual({ status: "not-found" });
    });

    it("reports loading, then success with the genre", () => {
      const genre = { uuid: makeGenreUuid("g1") };
      const { result, rerender } = renderHook(() => useFetchGenreDetail(makeGenreUuid("g1"), "reference", getBackendBaseUrl));
      expect(result.current).toEqual({ status: "loading" });

      useQueryWithParseMock.mockReturnValue({ data: genre, error: null, isPending: false });
      rerender();
      expect(result.current).toEqual({ status: "success", genre });
    });

    it("maps a 404 to not found and never retries it", () => {
      const notFound = new BackendError(ErrorCode.BACKEND_NOT_FOUND);
      useQueryWithParseMock.mockReturnValue({ data: undefined, error: notFound, isPending: false });
      const { result } = renderHook(() => useFetchGenreDetail(makeGenreUuid("g1"), "reference", getBackendBaseUrl));

      expect(result.current).toEqual({ status: "not-found" });
      expect(useQueryWithParseMock.mock.calls[0][0].retry(0, notFound)).toBe(false);
    });

    it("reports other failures as errors, retried up to three times", () => {
      const failure = new Error("boom");
      useQueryWithParseMock.mockReturnValue({ data: undefined, error: failure, isPending: false });
      const { result } = renderHook(() => useFetchGenreDetail(makeGenreUuid("g1"), "reference", getBackendBaseUrl));
      const { retry } = useQueryWithParseMock.mock.calls[0][0];

      expect(result.current).toEqual({ status: "error" });
      expect(retry(2, failure)).toBe(true);
      expect(retry(3, failure)).toBe(false);
    });
  });

  describe("useGenreByWikidataId", () => {
    it("looks the genre up by Wikidata id on the reference list endpoint", () => {
      useQueryWithParseMock.mockReturnValue({ data: undefined });
      renderHook(() => useGenreByWikidataId("Q672134", "reference", getBackendBaseUrl));
      const { queryKey, enabled, queryFn } = useQueryWithParseMock.mock.calls[0][0];

      expect(queryKey).toEqual(["referenceGenres", "byWikidataId", "Q672134"]);
      expect(enabled).toBe(true);

      queryFn();
      expect(fetchMock).toHaveBeenCalledWith("genres/", true, false, {}, { wikidataId: "Q672134", pageSize: 1 });
    });

    it("returns the first result, null when there is none, undefined while loading", () => {
      const lookup = () => renderHook(() => useGenreByWikidataId("Q1", "reference", getBackendBaseUrl)).result.current;

      useQueryWithParseMock.mockReturnValueOnce({ data: { results: [{ uuid: "g1", name: "Music of France" }] } });
      expect(lookup().data).toEqual({ uuid: "g1", name: "Music of France" });

      useQueryWithParseMock.mockReturnValueOnce({ data: { results: [] } });
      expect(lookup().data).toBeNull();

      useQueryWithParseMock.mockReturnValueOnce({ data: undefined });
      expect(lookup().data).toBeUndefined();
    });

    it("is disabled without an id", () => {
      useQueryWithParseMock.mockReturnValue({ data: undefined });
      renderHook(() => useGenreByWikidataId(null, "reference", getBackendBaseUrl));

      expect(useQueryWithParseMock.mock.calls[0][0].enabled).toBe(false);
    });
  });

  describe("useFetchGenreOverview", () => {
    it("queries the reference overview endpoint with a stale time and validates the response", async () => {
      fetchMock.mockResolvedValue({ uuid: "g1" });
      renderHook(() => useFetchGenreOverview(makeGenreUuid("g1"), "reference", getBackendBaseUrl));
      const { queryKey, enabled, staleTime, queryFn } = useQueryMock.mock.calls[0][0];

      expect(queryKey).toEqual(["referenceGenres", "overview", makeGenreUuid("g1")]);
      expect(enabled).toBe(true);
      expect(staleTime).toBeGreaterThan(0);

      await queryFn();
      expect(fetchMock).toHaveBeenCalledWith(`genres/${makeGenreUuid("g1")}/overview/`, true, false);
      expect(parseWithLogMock).toHaveBeenCalledWith(expect.anything(), { uuid: "g1" }, "useFetchGenreOverview");
    });


    it("disables the query when there is no id", () => {
      renderHook(() => useFetchGenreOverview(null, "reference", getBackendBaseUrl));

      expect(useQueryMock.mock.calls[0][0].enabled).toBe(false);
    });
  });

  describe("usePrefetchGenreOverview", () => {
    it("prefetches with the same key and stale time as useFetchGenreOverview", () => {
      renderHook(() => useFetchGenreOverview(makeGenreUuid("g1"), "reference", getBackendBaseUrl));
      const { result } = renderHook(() => usePrefetchGenreOverview("reference", getBackendBaseUrl));

      result.current(makeGenreUuid("g1"));

      const fetched = useQueryMock.mock.calls[0][0];
      expect(prefetchQueryMock).toHaveBeenCalledWith(
        expect.objectContaining({ queryKey: fetched.queryKey, staleTime: fetched.staleTime }),
      );
    });
  });

  describe("useCreateGenre", () => {
    it("posts new genre data to the me create endpoint", async () => {
      fetchMock.mockResolvedValue({ uuid: "g1" });
      renderHook(() => useCreateGenre("me", getBackendBaseUrl));
      const { mutationFn } = useValidatedMutationMock.mock.calls[0][0];

      const result = await mutationFn({ name: "Jazz" });

      expect(fetchMock).toHaveBeenCalledWith("me/genres/", true, true, {
        method: "POST",
        body: JSON.stringify({ name: "Jazz" }),
      });
      expect(result).toEqual({ uuid: "g1" });
    });

    it("posts new genre data to the reference create endpoint", async () => {
      fetchMock.mockResolvedValue({ uuid: "g1" });
      renderHook(() => useCreateGenre("reference", getBackendBaseUrl));
      const { mutationFn } = useValidatedMutationMock.mock.calls[0][0];

      await mutationFn({ name: "Jazz" });

      expect(fetchMock).toHaveBeenCalledWith("genres/", true, false, {
        method: "POST",
        body: JSON.stringify({ name: "Jazz" }),
      });
    });

    it("validates reference writes with the local schemas (name required)", () => {
      renderHook(() => useCreateGenre("reference", getBackendBaseUrl));
      const { inputSchema, outputSchema } = useValidatedMutationMock.mock.calls[0][0];

      const result = inputSchema.safeParse({ name: "" });
      expect(result.success).toBe(false);
      expect(JSON.stringify(result.error.issues)).toContain("Name is required");
      expect(outputSchema).toBeDefined();
    });

    it("onSuccess invalidates the reference genre query and genre playlist queries", () => {
      renderHook(() => useCreateGenre("reference", getBackendBaseUrl));
      const { onSuccess } = useValidatedMutationMock.mock.calls[0][0];

      onSuccess();

      expect(invalidateQueriesMock).toHaveBeenCalledWith({ queryKey: ["referenceGenres"] });
      expect(invalidateAllGenrePlaylistQueriesMock).toHaveBeenCalled();
    });

    it("onSuccess invalidates the me genre query and genre playlist queries", () => {
      renderHook(() => useCreateGenre("me", getBackendBaseUrl));
      const { onSuccess } = useValidatedMutationMock.mock.calls[0][0];

      onSuccess();

      expect(invalidateQueriesMock).toHaveBeenCalledWith({ queryKey: ["genres"] });
      expect(invalidateAllGenrePlaylistQueriesMock).toHaveBeenCalled();
    });
    it("onSuccess resolves only once every invalidation has resolved", async () => {
      renderHook(() => useCreateGenre("me", getBackendBaseUrl));
      const { onSuccess } = useValidatedMutationMock.mock.calls[0][0];

      await expectPendingUntilRefetched(() => onSuccess());
    });
  });

  describe("useUpdateGenre", () => {
    it("mutationFn PUTs to the scoped update endpoint", async () => {
      fetchMock.mockResolvedValue({ uuid: "g1", name: "Rock" });
      renderHook(() => useUpdateGenre("me", getBackendBaseUrl));
      const { mutationFn } = useValidatedMutationMock.mock.calls[0][0];

      const result = await mutationFn({ uuid: makeGenreUuid("g1"), data: { name: "Rock" } });

      expect(fetchMock).toHaveBeenCalledWith(`me/genres/${makeGenreUuid("g1")}/`, true, true, {
        method: "PUT",
        body: JSON.stringify({ name: "Rock" }),
      });
      expect(result).toEqual({ uuid: "g1", name: "Rock" });
    });

    it("mutationFn PUTs to the reference update endpoint", async () => {
      fetchMock.mockResolvedValue({ uuid: "g1", name: "Rock" });
      renderHook(() => useUpdateGenre("reference", getBackendBaseUrl));
      const { mutationFn } = useValidatedMutationMock.mock.calls[0][0];

      await mutationFn({ uuid: makeGenreUuid("g1"), data: { name: "Rock" } });

      expect(fetchMock).toHaveBeenCalledWith(`genres/${makeGenreUuid("g1")}/`, true, false, {
        method: "PUT",
        body: JSON.stringify({ name: "Rock" }),
      });
    });

    it("onSuccess invalidates the me list and detail query keys plus genre playlist queries", () => {
      renderHook(() => useUpdateGenre("me", getBackendBaseUrl));
      const { onSuccess } = useValidatedMutationMock.mock.calls[0][0];

      onSuccess(undefined, { uuid: makeGenreUuid("g1"), data: {} });

      expect(invalidateQueriesMock).toHaveBeenCalledWith({ queryKey: ["genres"] });
      expect(invalidateQueriesMock).toHaveBeenCalledWith({ queryKey: ["genres", "detail", makeGenreUuid("g1")] });
      expect(invalidateAllGenrePlaylistQueriesMock).toHaveBeenCalled();
    });

    it("onSuccess invalidates the reference list and detail query keys plus genre playlist queries", () => {
      renderHook(() => useUpdateGenre("reference", getBackendBaseUrl));
      const { onSuccess } = useValidatedMutationMock.mock.calls[0][0];

      onSuccess(undefined, { uuid: makeGenreUuid("g1"), data: {} });

      expect(invalidateQueriesMock).toHaveBeenCalledWith({ queryKey: ["referenceGenres"] });
      expect(invalidateQueriesMock).toHaveBeenCalledWith({ queryKey: ["referenceGenres", "detail", makeGenreUuid("g1")] });
      expect(invalidateAllGenrePlaylistQueriesMock).toHaveBeenCalled();
    });

    it("renameGenre calls mutate with a name-only patch", () => {
      const mutate = vi.fn();
      useValidatedMutationMock.mockReturnValue({ mutate, formErrors: [] });
      const { result } = renderHook(() => useUpdateGenre("me", getBackendBaseUrl));

      result.current.renameGenre(makeGenreUuid("g1"), "New Name");

      expect(mutate).toHaveBeenCalledWith({ uuid: makeGenreUuid("g1"), data: { name: "New Name" } });
    });

    it("updateGenreParent resolves only once the parent patch mutation settles", async () => {
      let settle!: () => void;
      const mutateAsync = vi.fn(() => new Promise<void>((resolve) => (settle = resolve)));
      useValidatedMutationMock.mockReturnValue({ mutate: vi.fn(), mutateAsync, formErrors: [] });
      const { result } = renderHook(() => useUpdateGenre("me", getBackendBaseUrl));

      let resolved = false;
      const pending = result.current.updateGenreParent(makeGenreUuid("g1"), makeGenreUuid("parent-1")).then(() => (resolved = true));
      await Promise.resolve();

      expect(mutateAsync).toHaveBeenCalledWith({ uuid: makeGenreUuid("g1"), data: { parent: makeGenreUuid("parent-1") } });
      expect(resolved).toBe(false);
      settle();
      await pending;
      expect(resolved).toBe(true);
    });

    it("rejects genre-playlist UUIDs at compile time", () => {
      useValidatedMutationMock.mockReturnValue({ mutate: vi.fn(), mutateAsync: vi.fn(), formErrors: [] });
      const { result } = renderHook(() => useUpdateGenre("me", getBackendBaseUrl));
      const genrePlaylistUuid = makeGenrePlaylistUuid("gp1");

      // @ts-expect-error a genre-playlist UUID is not a genre UUID
      result.current.mutate({ uuid: genrePlaylistUuid, data: { name: "Rock" } });
      // @ts-expect-error a genre-playlist UUID is not a genre UUID
      result.current.updateGenreParent(makeGenreUuid("g1"), genrePlaylistUuid);
      // @ts-expect-error a genre-playlist UUID is not a genre UUID
      result.current.renameGenre(genrePlaylistUuid, "Rock");
    });

    it("onSuccess starts the refetch without waiting for it, so the caller can close right after the PUT", () => {
      renderHook(() => useUpdateGenre("me", getBackendBaseUrl));
      const { onSuccess } = useValidatedMutationMock.mock.calls[0][0];
      invalidateQueriesMock.mockReturnValueOnce(new Promise<void>(() => {}));

      expect(onSuccess(undefined, { uuid: makeGenreUuid("g1"), data: {} })).toBeUndefined();
      expect(invalidateQueriesMock).toHaveBeenCalled();
    });

    it("tags the mutation so the tree can show it as busy", () => {
      renderHook(() => useUpdateGenre("me", getBackendBaseUrl));

      expect(useValidatedMutationMock.mock.calls[0][0].mutationKey).toBe(genreUpdateMutationKey);
    });

    it("exposes the mutation's isPending", () => {
      useValidatedMutationMock.mockReturnValue({ mutate: vi.fn(), isPending: true, formErrors: [] });
      const { result } = renderHook(() => useUpdateGenre("me", getBackendBaseUrl));

      expect(result.current.isPending).toBe(true);
    });
  });

  describe("useDeleteGenre", () => {
    it("accepts the null body the fetch wrapper returns on 204", async () => {
      fetchMock.mockResolvedValue(null);
      renderHook(() => useDeleteGenre("reference", getBackendBaseUrl));
      const { mutationFn, outputSchema } = useValidatedMutationMock.mock.calls[0][0];

      expect(outputSchema.safeParse(await mutationFn({ uuid: makeGenreUuid("g1") })).success).toBe(true);
    });

    it("mutationFn DELETEs the scoped endpoint", async () => {
      fetchMock.mockResolvedValue(null);
      renderHook(() => useDeleteGenre("reference", getBackendBaseUrl));
      const { mutationFn } = useValidatedMutationMock.mock.calls[0][0];

      await mutationFn({ uuid: makeGenreUuid("g1") });

      expect(fetchMock).toHaveBeenCalledWith(`genres/${makeGenreUuid("g1")}/`, true, false, { method: "DELETE" }, undefined, false, true);
    });

    it("mutationFn DELETEs the me endpoint", async () => {
      fetchMock.mockResolvedValue(null);
      renderHook(() => useDeleteGenre("me", getBackendBaseUrl));
      const { mutationFn } = useValidatedMutationMock.mock.calls[0][0];

      await mutationFn({ uuid: makeGenreUuid("g1") });

      expect(fetchMock).toHaveBeenCalledWith(`me/genres/${makeGenreUuid("g1")}/`, true, true, { method: "DELETE" }, undefined, false, true);
    });

    it("onSuccess evicts the deleted reference genre before invalidating the list and genre playlist queries", () => {
      renderHook(() => useDeleteGenre("reference", getBackendBaseUrl));
      const { onSuccess } = useValidatedMutationMock.mock.calls[0][0];

      onSuccess(undefined, { uuid: makeGenreUuid("g1") });

      expect(removeQueriesMock).toHaveBeenCalledWith({ queryKey: ["referenceGenres", "detail", makeGenreUuid("g1")] });
      expect(removeQueriesMock).toHaveBeenCalledWith({ queryKey: ["referenceGenres", "overview", makeGenreUuid("g1")] });
      expect(invalidateQueriesMock.mock.calls).toEqual([[{ queryKey: ["referenceGenres"] }]]);
      expect(removeQueriesMock.mock.invocationCallOrder.at(-1)).toBeLessThan(
        invalidateQueriesMock.mock.invocationCallOrder[0],
      );
      expect(invalidateAllGenrePlaylistQueriesMock).toHaveBeenCalled();
    });

    it("onSuccess evicts the deleted me genre before invalidating the list and genre playlist queries", () => {
      renderHook(() => useDeleteGenre("me", getBackendBaseUrl));
      const { onSuccess } = useValidatedMutationMock.mock.calls[0][0];

      onSuccess(undefined, { uuid: makeGenreUuid("g1") });

      expect(removeQueriesMock).toHaveBeenCalledWith({ queryKey: ["genres", "detail", makeGenreUuid("g1")] });
      expect(removeQueriesMock).toHaveBeenCalledWith({ queryKey: ["genres", "overview", makeGenreUuid("g1")] });
      expect(invalidateQueriesMock.mock.calls).toEqual([[{ queryKey: ["genres"] }]]);
      expect(removeQueriesMock.mock.invocationCallOrder.at(-1)).toBeLessThan(
        invalidateQueriesMock.mock.invocationCallOrder[0],
      );
      expect(invalidateAllGenrePlaylistQueriesMock).toHaveBeenCalled();
    });

    it("onSuccess resolves only once every invalidation has resolved", async () => {
      renderHook(() => useDeleteGenre("me", getBackendBaseUrl));
      const { onSuccess } = useValidatedMutationMock.mock.calls[0][0];

      await expectPendingUntilRefetched(() => onSuccess(undefined, { uuid: makeGenreUuid("g1") }));
    });
  });
});
