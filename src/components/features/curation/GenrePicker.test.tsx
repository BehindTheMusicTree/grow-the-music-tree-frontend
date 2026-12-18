import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import GenrePicker from "./GenrePicker";

const searchMock = vi.fn();

vi.mock("@lib/site-urls", () => ({ getGrowBackendBaseUrl: () => "/api" }));
vi.mock("@behindthemusictree/grow-core/transport", () => ({
  useFetchWrapper: () => ({ fetch: vi.fn() }),
  useQueryWithParse: () => ({ data: undefined, isFetching: false }),
}));
vi.mock("@behindthemusictree/grow-core/genre-tree", () => ({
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

const renderPicker = (props: { warnUmbrellas?: boolean; onChange?: (...args: unknown[]) => void } = {}) => {
  render(<GenrePicker label="Main parent" value="" defaultText="" onChange={props.onChange ?? vi.fn()} warnUmbrellas={props.warnUmbrellas} />);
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

  it("keeps umbrellas in the list, tagged, when warnUmbrellas is set", () => {
    searchMock.mockReturnValue({
      results: [genre(1), genre(2, { isUmbrella: true })],
      isError: false,
      settled: true,
      pending: false,
    });
    renderPicker({ warnUmbrellas: true });

    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(2);
    expect(options[1]).toHaveTextContent("parapluie");
    expect(options[0]).not.toHaveTextContent("parapluie");
  });

  it("shows the umbrella warning once an umbrella is picked, and passes the pick on", () => {
    const onChange = vi.fn();
    searchMock.mockReturnValue({
      results: [genre(1), genre(2, { isUmbrella: true })],
      isError: false,
      settled: true,
      pending: false,
    });
    renderPicker({ warnUmbrellas: true, onChange });

    expect(screen.queryByText(/Genre parapluie/)).toBeNull();
    fireEvent.mouseDown(screen.getByRole("option", { name: /Genre 2/ }));

    expect(onChange).toHaveBeenCalledWith("Q2", "Genre 2", genre(2).uuid);
    expect(screen.getByText(/Genre parapluie/)).toHaveTextContent("Genre parapluie");
  });

  it("drops the umbrella warning when a leaf is picked instead", () => {
    searchMock.mockReturnValue({
      results: [genre(1), genre(2, { isUmbrella: true })],
      isError: false,
      settled: true,
      pending: false,
    });
    renderPicker({ warnUmbrellas: true });

    fireEvent.mouseDown(screen.getByRole("option", { name: /Genre 2/ }));
    expect(screen.getByText(/Genre parapluie/)).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "Main parent" }), { target: { value: "genre" } });
    fireEvent.mouseDown(screen.getByRole("option", { name: /Genre 1/ }));

    expect(screen.queryByText(/Genre parapluie/)).toBeNull();
  });

  it("does not tag or warn about umbrellas without warnUmbrellas", () => {
    searchMock.mockReturnValue({
      results: [genre(2, { isUmbrella: true })],
      isError: false,
      settled: true,
      pending: false,
    });
    renderPicker();

    expect(screen.getByRole("option")).not.toHaveTextContent("parapluie");
    fireEvent.mouseDown(screen.getByRole("option"));
    expect(screen.queryByText(/Genre parapluie/)).toBeNull();
  });
});
