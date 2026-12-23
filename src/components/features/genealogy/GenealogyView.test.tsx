import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import fixture from "@schemas/api/genealogy.fixture.json";
import { GenealogySchema } from "@schemas/api/genealogy";
import { AccountHost } from "@components/features/menu/AccountHost";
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
  requestedQid: null as string | null,
  push: vi.fn(),
  chartProps: null as { focus: { id: string; seq: number } | null } | null,
}));

vi.mock("@hooks/useGenealogy", () => ({ useGenealogy: () => mocks.genealogy }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/genealogy",
  useRouter: () => ({ replace: vi.fn(), push: mocks.push }),
  useSearchParams: () => new URLSearchParams(mocks.query),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@components/features/menu/UserMenu", () => ({ UserMenu: () => <button type="button">Account</button> }));
vi.mock("@behindthemusictree/grow-core/genre-tree", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@behindthemusictree/grow-core/genre-tree")>()),
  useGenreByWikidataId: (qid: string | null) => {
    mocks.requestedQid = qid;
    return qid === null ? { data: undefined, isPending: false, isError: false, refetch: () => {} } : mocks.lookup;
  },
}));
vi.mock("next/dynamic", () => ({
  default: (_load: unknown, options?: { loading?: () => unknown }) =>
    function Chart(props: NonNullable<typeof mocks.chartProps>) {
      mocks.chartProps = props;
      if (mocks.chartLoading) return options?.loading?.() ?? null;
      return <p>Genealogy chart</p>;
    },
}));

const data = GenealogySchema.parse(fixture);

const pickTradition = (name: string) => {
  const input = screen.getByRole("combobox", { name: "Search the genealogy" });
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: name } });
  fireEvent.mouseDown(screen.getByRole("option", { name: new RegExp(name) }));
};

afterEach(() => {
  cleanup();
  mocks.push.mockClear();
  mocks.genealogy = { data: undefined, isPending: true, isError: false };
  mocks.chartLoading = false;
  mocks.query = "";
  mocks.lookup = { data: undefined, isPending: false, isError: false, refetch: () => {} };
});

describe("GenealogyView", () => {
  it("shows one named busy region while the snapshot loads, then the chart", () => {
    const { rerender } = render(<GenealogyView />, { wrapper: AccountHost });
    expect(screen.getByRole("region", { name: "Loading genealogy" })).toHaveAttribute("aria-busy", "true");

    mocks.genealogy = { data, isPending: false, isError: false };
    rerender(<GenealogyView />);
    expect(screen.queryByRole("region", { name: "Loading genealogy" })).toBeNull();
    expect(screen.getByText("Genealogy chart")).toBeInTheDocument();
  });

  it("keeps the same busy region while the chart module loads", () => {
    mocks.genealogy = { data, isPending: false, isError: false };
    mocks.chartLoading = true;
    const { rerender } = render(<GenealogyView />, { wrapper: AccountHost });
    expect(screen.getByRole("region", { name: "Loading genealogy" })).toHaveAttribute("aria-busy", "true");

    mocks.chartLoading = false;
    rerender(<GenealogyView />);
    expect(screen.queryByRole("region", { name: "Loading genealogy" })).toBeNull();
    expect(screen.getByText("Genealogy chart")).toBeInTheDocument();
  });

  it("does not show the busy region once the snapshot fails", () => {
    mocks.genealogy = { data: undefined, isPending: false, isError: true };
    render(<GenealogyView />, { wrapper: AccountHost });
    expect(screen.queryByRole("region", { name: "Loading genealogy" })).toBeNull();
    expect(screen.getByText("Could not load the genealogy.")).toBeInTheDocument();
  });

  it("retries the genealogy load from the inline error", () => {
    const refetch = vi.fn();
    mocks.genealogy = { data: undefined, isPending: false, isError: true, refetch };
    render(<GenealogyView />, { wrapper: AccountHost });

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("disarms a failed lookup and offers a Retry on the toast that re-arms the same tradition", () => {
    const data = GenealogySchema.parse(fixture);
    const tradition = data.traditions[0].wikidataId;
    mocks.genealogy = { data, isPending: false, isError: false };
    mocks.query = `tradition=${tradition}`;
    mocks.lookup = { data: undefined, isPending: false, isError: true, refetch: () => {} };
    render(<GenealogyView />, { wrapper: AccountHost });

    fireEvent.click(screen.getByRole("button", { name: "Open in genre tree" }));

    expect(mocks.requestedQid).toBeNull();
    expect(toast.error).toHaveBeenCalledWith(
      "Could not look up this tradition",
      expect.objectContaining({ action: expect.objectContaining({ label: "Retry" }) }),
    );
    const options = vi.mocked(toast.error).mock.lastCall?.[1] as unknown as { action: { onClick: () => void } };
    mocks.lookup = { data: undefined, isPending: true, isError: false, refetch: () => {} };
    act(() => options.action.onClick());
    expect(mocks.requestedQid).toBe(tradition);
  });

  it("keeps a Retry armed while its lookup is still fetching", () => {
    const data = GenealogySchema.parse(fixture);
    const tradition = data.traditions[0].wikidataId;
    mocks.genealogy = { data, isPending: false, isError: false };
    mocks.query = `tradition=${tradition}`;
    mocks.lookup = { data: undefined, isPending: false, isError: true, isFetching: true, refetch: () => {} } as typeof mocks.lookup;
    vi.mocked(toast.error).mockClear();
    render(<GenealogyView />, { wrapper: AccountHost });

    fireEvent.click(screen.getByRole("button", { name: "Open in genre tree" }));

    expect(mocks.requestedQid).toBe(tradition);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("opens a searched tradition", () => {
    mocks.genealogy = { data, isPending: false, isError: false };
    render(<GenealogyView />, { wrapper: AccountHost });

    pickTradition("sikuris");

    expect(mocks.push).toHaveBeenCalledWith("/genealogy?tradition=Q100307135", { scroll: false });
  });

  it("adds no history entry when the open tradition is picked again", () => {
    mocks.genealogy = { data, isPending: false, isError: false };
    mocks.query = "tradition=Q100307135";
    render(<GenealogyView />, { wrapper: AccountHost });

    pickTradition("sikuris");

    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("drops a pick the chart has not applied once the selection leaves it, Back included", () => {
    mocks.genealogy = { data, isPending: false, isError: false };
    const { rerender } = render(<GenealogyView />, { wrapper: AccountHost });

    pickTradition("sikuris de italaque");
    const first = mocks.chartProps!.focus!;
    expect(first.id).toBe("Q100307135");

    mocks.query = "tradition=Q100307135";
    rerender(<GenealogyView />);
    expect(mocks.chartProps!.focus).toEqual(first);

    mocks.query = "";
    rerender(<GenealogyView />);
    expect(mocks.chartProps!.focus).toBeNull();

    pickTradition("sikuris de italaque");
    expect(mocks.chartProps!.focus!.seq).toBeGreaterThan(first.seq);
  });
});
