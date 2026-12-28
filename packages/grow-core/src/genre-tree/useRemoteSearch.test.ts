import { it, expect, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { z } from "zod";

const { useQueryWithParseMock } = vi.hoisted(() => ({ useQueryWithParseMock: vi.fn() }));

vi.mock("../transport/useFetchWrapper", () => ({
  useFetchWrapper: () => ({ fetch: vi.fn() }),
}));

vi.mock("../transport/lib/use-query-with-parse", () => ({
  useQueryWithParse: (options: unknown) => useQueryWithParseMock(options),
}));

import { useRemoteSearch } from "./useRemoteSearch";

it("runs the query through the supplied fetch instead of the plain one", async () => {
  useQueryWithParseMock.mockReturnValue({ data: undefined, isFetching: false, isError: false });
  const customFetch = vi.fn().mockResolvedValue(["x"]);
  renderHook(() =>
    useRemoteSearch(() => "https://backend.example.com", {
      queryKey: (q) => ["search", q],
      endpoint: "search/",
      params: (q) => ({ q }),
      schema: z.array(z.string()),
      context: "test",
      text: "taylor",
      fetch: customFetch,
    }),
  );
  const signal = new AbortController().signal;
  await useQueryWithParseMock.mock.calls.at(-1)?.[0].queryFn({ signal });

  expect(customFetch).toHaveBeenCalledWith("search/", true, { signal }, { q: "" });
});
