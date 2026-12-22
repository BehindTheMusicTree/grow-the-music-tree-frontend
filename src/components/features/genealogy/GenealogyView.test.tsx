import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import fixture from "@schemas/api/genealogy.fixture.json";
import { GenealogySchema } from "@schemas/api/genealogy";
import GenealogyView from "./GenealogyView";

const mocks = vi.hoisted(() => ({
  genealogy: { data: undefined as unknown, isPending: true, isError: false } as {
    data: unknown;
    isPending: boolean;
    isError: boolean;
    refetch?: () => void;
  },
  chartLoading: false,
  query: "",
  lookup: { data: undefined as unknown, isPending: false, isError: false, refetch: () => {} },
}));

vi.mock("@hooks/useGenealogy", () => ({ useGenealogy: () => mocks.genealogy }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/genealogy",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(mocks.query),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@behindthemusictree/grow-core/genre-tree", () => ({
  useGenreByWikidataId: () => mocks.lookup,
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
  mocks.query = "";
  mocks.lookup = { data: undefined, isPending: false, isError: false, refetch: () => {} };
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

  it("retries the genealogy load from the inline error", () => {
    const refetch = vi.fn();
    mocks.genealogy = { data: undefined, isPending: false, isError: true, refetch };
    render(<GenealogyView />);

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("offers a Retry on the lookup toast that repeats a failed tradition lookup", () => {
    const refetch = vi.fn();
    const data = GenealogySchema.parse(fixture);
    mocks.genealogy = { data, isPending: false, isError: false };
    mocks.query = `tradition=${data.traditions[0].wikidataId}`;
    mocks.lookup = { data: undefined, isPending: false, isError: true, refetch };
    render(<GenealogyView />);

    fireEvent.click(screen.getByRole("button", { name: "Open in genre tree" }));

    expect(toast.error).toHaveBeenCalledWith(
      "Could not look up this tradition",
      expect.objectContaining({ action: expect.objectContaining({ label: "Retry" }) }),
    );
    const options = vi.mocked(toast.error).mock.lastCall?.[1] as unknown as { action: { onClick: () => void } };
    options.action.onClick();
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});
