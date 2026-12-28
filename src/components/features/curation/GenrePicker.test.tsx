import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import GenrePicker from "./GenrePicker";

const searchMock = vi.fn();
type Query = { queryKey: string[]; enabled: boolean; queryFn: () => unknown };
const queryMock = vi.fn<(query: Query) => { data?: unknown; isFetching: boolean; isError?: boolean }>();
const fetchMock = vi.fn();

vi.mock("@lib/site-urls", () => ({ getGrowBackendBaseUrl: () => "/api" }));
vi.mock("@behindthemusictree/grow-core/transport", () => ({
  useFetchWrapper: () => ({ fetch: fetchMock }),
  useQueryWithParse: (query: Query) => queryMock(query),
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
    fetchMock.mockReset();
    queryMock.mockReset();
    queryMock.mockReturnValue({ data: undefined, isFetching: false });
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
    expect(options[1]).toHaveTextContent("umbrella");
    expect(options[0]).not.toHaveTextContent("umbrella");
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

    expect(screen.queryByText(/Umbrella genre/)).toBeNull();
    fireEvent.mouseDown(screen.getByRole("option", { name: /Genre 2/ }));

    expect(onChange).toHaveBeenCalledWith("Q2", "Genre 2", genre(2).uuid);
    expect(screen.getByText(/Umbrella genre/)).toHaveTextContent("Umbrella genre");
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
    expect(screen.getByText(/Umbrella genre/)).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "Main parent" }), { target: { value: "genre" } });
    fireEvent.mouseDown(screen.getByRole("option", { name: /Genre 1/ }));

    expect(screen.queryByText(/Umbrella genre/)).toBeNull();
  });

  it("does not tag or warn about umbrellas without warnUmbrellas", () => {
    searchMock.mockReturnValue({
      results: [genre(2, { isUmbrella: true })],
      isError: false,
      settled: true,
      pending: false,
    });
    renderPicker();

    expect(screen.getByRole("option")).not.toHaveTextContent("umbrella");
    fireEvent.mouseDown(screen.getByRole("option"));
    expect(screen.queryByText(/Umbrella genre/)).toBeNull();
  });
});

describe("GenrePicker over alias targets", () => {
  const targets = [
    { id: "Q1", label: "swing", tree: "global" },
    { id: "LOCAL:swing", label: "swing", tree: "local" },
  ];
  const onChange = vi.fn();
  const targetQueries = () =>
    queryMock.mock.calls.map(([query]) => query).filter((query) => query.queryKey[0] === "curationAliasTargetPicker");

  const type = (text: string) => {
    render(<GenrePicker label="Target" value="" defaultText="" onChange={onChange} source="aliasTargets" />);
    fireEvent.change(screen.getByRole("combobox", { name: "Target" }), { target: { value: text } });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    searchMock.mockReturnValue({ results: [], isError: false, settled: true, pending: false });
    queryMock.mockImplementation(({ queryKey, enabled }) => ({
      data: enabled && queryKey[0] === "curationAliasTargetPicker" ? { results: targets } : undefined,
      isFetching: false,
    }));
  });
  afterEach(cleanup);

  it("searches the alias targets and tells homonyms apart by id and tree", async () => {
    type("swing");

    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(2));
    expect(screen.getByRole("option", { name: /Q1 · global/ })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /LOCAL:swing · local/ })).toBeInTheDocument();
    targetQueries().at(-1)!.queryFn();
    expect(fetchMock).toHaveBeenCalledWith("curation/genre-alias-targets/", true, {}, { q: "swing" });
    expect(lastSearch().text).toBe("");
  });

  it("drops the previous targets as soon as the text changes", async () => {
    type("swing");
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(2));

    fireEvent.change(screen.getByRole("combobox", { name: "Target" }), { target: { value: "bebop" } });

    expect(screen.queryAllByRole("option")).toHaveLength(0);
    expect(screen.getByText(/searching…/)).toBeInTheDocument();
  });

  it("looks a typed id up and picks nothing until a result is chosen", async () => {
    type("Q1");

    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(2));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.mouseDown(screen.getByRole("option", { name: /Q1 · global/ }));
    expect(onChange).toHaveBeenCalledWith("Q1", "swing", undefined);
  });

  it("drops the current target once its text is edited", () => {
    render(<GenrePicker label="Target" value="Q1" defaultText="swing" onChange={onChange} source="aliasTargets" />);
    fireEvent.change(screen.getByRole("combobox", { name: "Target" }), { target: { value: "Q5" } });

    expect(onChange).toHaveBeenCalledWith("", "");
  });

  it("says the search failed", () => {
    queryMock.mockReturnValue({ data: undefined, isFetching: false, isError: true });
    type("swing");

    expect(screen.getByRole("alert")).toHaveTextContent(/^Search failed\.$/);
  });
});
