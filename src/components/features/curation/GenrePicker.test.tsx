import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import GenrePicker from "./GenrePicker";

const searchMock = vi.fn();

vi.mock("@lib/site-urls", () => ({ getGrowBackendBaseUrl: () => "/api" }));
vi.mock("@behindthemusictree/app-kit/transport", () => ({
  useFetchWrapper: () => ({ fetch: vi.fn() }),
  useQueryWithParse: () => ({ data: undefined, isFetching: false }),
}));
vi.mock("@behindthemusictree/app-kit/genre-tree", () => ({
  genreEndpoints: { search: () => "genres/search/" },
  GenreSearchResultsSchema: {},
  useRemoteSearch: (...args: unknown[]) => searchMock(...args),
}));

const lastSearch = () =>
  searchMock.mock.lastCall![1] as { text: string; endpoint: string; params: (query: string) => unknown };

const genre = (n: number, extra: Record<string, unknown> = {}) => ({
  uuid: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  name: `Genre ${n}`,
  wikidataId: `Q${n}`,
  isUmbrella: false,
  ...extra,
});

const renderPicker = (props: { excludeUmbrellas?: boolean; onChange?: () => void } = {}) => {
  render(<GenrePicker label="Main parent" value="" defaultText="" onChange={props.onChange ?? vi.fn()} excludeUmbrellas={props.excludeUmbrellas} />);
  fireEvent.change(screen.getByRole("combobox", { name: "Main parent" }), { target: { value: "genre" } });
};

describe("GenrePicker", () => {
  beforeEach(() => {
    searchMock.mockReset();
    searchMock.mockReturnValue({ results: [], isError: false, settled: true, pending: false });
  });
  afterEach(cleanup);

  it("searches the global tree with the typed text once the list is open", async () => {
    renderPicker();
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Main parent" }), { key: "ArrowDown" });

    await waitFor(() => expect(lastSearch().text).toBe("genre"));
    expect(lastSearch().endpoint).toBe("genres/search/");
    expect(lastSearch().params("genre")).toEqual({ q: "genre", treeName: "global", limit: 25 });
  });

  it("does not search before the text is long enough", () => {
    render(<GenrePicker label="Main parent" value="" defaultText="" onChange={vi.fn()} />);

    expect(lastSearch().text).toBe("");
  });

  it("lists the hits, leaving out genres without a Wikidata id", () => {
    searchMock.mockReturnValue({
      results: [genre(1), genre(2, { wikidataId: null })],
      isError: false,
      settled: true,
      pending: false,
    });
    renderPicker();

    expect(screen.getAllByRole("option")).toHaveLength(1);
  });

  it("leaves out umbrellas when asked to", () => {
    searchMock.mockReturnValue({
      results: [genre(1), genre(2, { isUmbrella: true })],
      isError: false,
      settled: true,
      pending: false,
    });
    renderPicker({ excludeUmbrellas: true });

    expect(screen.getAllByRole("option")).toHaveLength(1);
  });
});
