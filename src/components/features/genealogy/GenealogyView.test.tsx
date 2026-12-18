import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import fixture from "@schemas/api/genealogy.fixture.json";
import { GenealogySchema } from "@schemas/api/genealogy";
import GenealogyView from "./GenealogyView";

const mocks = vi.hoisted(() => ({
  genealogy: { data: undefined as unknown, isPending: true, isError: false },
  chartLoading: false,
}));

vi.mock("@hooks/useGenealogy", () => ({ useGenealogy: () => mocks.genealogy }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/genealogy",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@behindthemusictree/grow-core/genre-tree", () => ({
  useGenreByWikidataId: () => ({ data: undefined, isPending: false, isError: false }),
}));
vi.mock("next/dynamic", () => ({
  default: (_load: unknown, options?: { loading?: () => unknown }) =>
    function Chart() {
      if (mocks.chartLoading) return options?.loading?.() ?? null;
      return <p>Genealogy chart</p>;
    },
}));

const data = GenealogySchema.parse(fixture);

afterEach(() => {
  cleanup();
  mocks.genealogy = { data: undefined, isPending: true, isError: false };
  mocks.chartLoading = false;
});

describe("GenealogyView", () => {
  it("shows one named busy region while the snapshot loads, then the chart", () => {
    const { rerender } = render(<GenealogyView />);
    expect(screen.getByRole("region", { name: "Loading genealogy" })).toHaveAttribute("aria-busy", "true");

    mocks.genealogy = { data, isPending: false, isError: false };
    rerender(<GenealogyView />);
    expect(screen.queryByRole("region", { name: "Loading genealogy" })).toBeNull();
    expect(screen.getByText("Genealogy chart")).toBeInTheDocument();
  });

  it("keeps the same busy region while the chart module loads", () => {
    mocks.genealogy = { data, isPending: false, isError: false };
    mocks.chartLoading = true;
    const { rerender } = render(<GenealogyView />);
    expect(screen.getByRole("region", { name: "Loading genealogy" })).toHaveAttribute("aria-busy", "true");

    mocks.chartLoading = false;
    rerender(<GenealogyView />);
    expect(screen.queryByRole("region", { name: "Loading genealogy" })).toBeNull();
    expect(screen.getByText("Genealogy chart")).toBeInTheDocument();
  });

  it("does not show the busy region once the snapshot fails", () => {
    mocks.genealogy = { data: undefined, isPending: false, isError: true };
    render(<GenealogyView />);
    expect(screen.queryByRole("region", { name: "Loading genealogy" })).toBeNull();
    expect(screen.getByText("Could not load the genealogy.")).toBeInTheDocument();
  });
});
