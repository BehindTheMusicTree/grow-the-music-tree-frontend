import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";

const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }));

vi.mock("../transport/useFetchWrapper", () => ({ useFetchWrapper: () => ({ fetch: fetchMock }) }));

import { InvalidInputError } from "../transport/app-errors/app-error";
import { ErrorCode } from "../transport/app-errors/app-error-codes";
import { genreQueryKeys } from "./api/genres";
import { makeGenreUuid } from "./testing";
import { useDeleteGenre, useUpdateGenre } from "./useGenre";

const getBackendBaseUrl = () => "https://backend.example.com";

it("keeps an update pending when another hook's refresh cancels its refetch, until the tree has reloaded", async () => {
  const queryClient = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  const treeReads: ((value: string) => void)[] = [];
  const g1 = makeGenreUuid("g1");
  const updatedGenre = {
    uuid: g1, name: "Rock", summary: null, classificationParents: [], ascendants: [], classificationRoot: { uuid: g1, name: "Rock" }, children: [],
    essentialSongs: [], tracksCount: 0, updatedOn: null,
  };
  fetchMock.mockImplementation((_url: string, _a: boolean, { method }: RequestInit) =>
    Promise.resolve(method === "DELETE" ? null : updatedGenre));

  const { result } = renderHook(() => ({
    tree: useQuery({
      queryKey: [...genreQueryKeys.reference.all, "tree"],
      queryFn: () => new Promise<string>((resolve) => treeReads.push(resolve)),
    }),
    update: useUpdateGenre("reference", getBackendBaseUrl),
    remove: useDeleteGenre("reference", getBackendBaseUrl),
  }), { wrapper });
  await act(async () => treeReads[0]("old"));
  await waitFor(() => expect(result.current.tree.data).toBe("old"));

  act(() => result.current.update.mutate({ uuid: g1, data: { side: "pop" } }));
  await waitFor(() => expect(treeReads).toHaveLength(2));
  act(() => result.current.remove.mutate({ uuid: makeGenreUuid("g2") }));
  await waitFor(() => expect(treeReads).toHaveLength(3));

  await act(async () => treeReads[1]("superseded"));
  expect(result.current.update.updatingUuids).toEqual([g1]);

  await act(async () => treeReads[2]("new"));
  await waitFor(() => expect(result.current.update.updatingUuids).toEqual([]));
  expect(result.current.tree.data).toBe("new");
});

it("reports the rejected update with its genre and clears it on retry", async () => {
  const queryClient = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  const g1 = makeGenreUuid("g1");
  const message = 'side="pop" is only valid on a direct child of a root criteria';
  fetchMock.mockReset();
  fetchMock.mockRejectedValueOnce(new InvalidInputError(ErrorCode.BACKEND_INVALID_INPUT, { details: { fieldErrors: { side: [{ message }] } } }));
  fetchMock.mockImplementation(() => new Promise(() => {}));
  const { result } = renderHook(() => useUpdateGenre("reference", getBackendBaseUrl), { wrapper });

  act(() => result.current.mutate({ uuid: g1, data: { side: "pop" } }));
  await waitFor(() => expect(result.current.rejectedUpdate).toEqual({ uuid: g1, message }));
  expect(result.current.updatingUuids).toEqual([]);

  act(() => result.current.mutate({ uuid: g1, data: { side: "pop" } }));
  await waitFor(() => expect(result.current.rejectedUpdate).toBeNull());
});
