import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import graph from "@schemas/api/region-map.v2.fixture.json";
import { useRegionMapProjection } from "./useRegionMap";

const { fetch } = vi.hoisted(() => ({ fetch: vi.fn() }));

vi.mock("@behindthemusictree/grow-core/transport", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@behindthemusictree/grow-core/transport")>()),
  useFetchWrapper: () => ({ fetch }),
}));

describe("useRegionMapProjection", () => {
  it("moves across the years on one download of the map", async () => {
    fetch.mockResolvedValue(graph);
    const client = new QueryClient();
    const { result, rerender } = renderHook(({ year }) => useRegionMapProjection(true, year), {
      initialProps: { year: 1712 },
      wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    });
    await waitFor(() => expect(result.current.data).toBeTruthy());
    const childrenOf = (id: string) => result.current.data!.regions.get(id)!.childIds;

    expect(childrenOf("A")).toEqual(["C@1600"]);
    rerender({ year: 1713 });
    expect(childrenOf("A")).toEqual([]);
    expect(childrenOf("V")).toEqual(["C@1713"]);
    rerender({ year: 1712 });
    expect(childrenOf("A")).toEqual(["C@1600"]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe("regions/map/");
  });
});
