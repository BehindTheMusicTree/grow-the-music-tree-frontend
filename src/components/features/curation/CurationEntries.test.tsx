import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, within, act } from "@testing-library/react";
import { ClientError, ErrorCode } from "@behindthemusictree/grow-core/transport";
import { curationColumnTitle } from "@lib/curationColumns";
import CurationEntries from "./CurationEntries";

const replaceMock = vi.fn();
const pushMock = vi.fn();
const refreshMock = vi.fn();
const mutateMock = vi.fn();
const cancelMock = vi.fn();
const cancelErrorMock = vi.fn((): Error | null => null);
const formErrorsMock = vi.fn((): { field: string; message: string }[] => []);
const searchResultsMock = vi.fn(() => ({ results: [] as { id: string; label: string }[] }));
let searchParams = new URLSearchParams();

vi.mock("@behindthemusictree/grow-core/genre-tree", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@behindthemusictree/grow-core/genre-tree")>()),
  useRemoteSearch: () => ({ results: [], isError: false, settled: true, pending: false }),
  useCancelGenreCreation: () => ({ mutate: cancelMock, error: cancelErrorMock(), isPending: false }),
}));
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useInfiniteQuery: () => ({ data: undefined, isFetching: false, hasNextPage: false }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock, push: pushMock, refresh: refreshMock }),
  usePathname: () => "/admin/curation/global_parent_additions",
  useSearchParams: () => searchParams,
}));
vi.mock("@lib/site-urls", () => ({ getGrowBackendBaseUrl: () => "/api/grow-proxy" }));
vi.mock("@behindthemusictree/grow-core/transport", async (importOriginal) => ({
  ClientError: (await importOriginal<typeof import("@behindthemusictree/grow-core/transport")>()).ClientError,
  ErrorCode: (await importOriginal<typeof import("@behindthemusictree/grow-core/transport")>()).ErrorCode,
  useFetchWrapper: () => ({ fetch: vi.fn() }),
  useValidatedMutation: () => ({ mutate: mutateMock, formErrors: formErrorsMock(), isPending: false }),
  useQueryWithParse: ({ enabled }: { enabled: boolean }) => ({
    data: enabled ? searchResultsMock() : undefined,
    isFetching: false,
  }),
}));

const list = {
  name: "global_parent_additions",
  keyColumns: ["item_id"],
  columns: ["item_id", "reason", "parent_item_id", "exclude_other_parents"],
  columnSpecs: [
    { name: "item_id", kind: "item_id" as const, optional: false },
    { name: "reason", kind: "text" as const, optional: false },
    { name: "parent_item_id", kind: "item_id" as const, optional: false },
    { name: "exclude_other_parents", kind: "bool" as const, optional: false },
  ],
  description: "Forced main parent.",
  count: 1,
};
const entry = {
  uuid: "11111111-1111-4111-8111-111111111111",
  row: { item_id: "Q1", reason: "Because", parent_item_id: "Q2", exclude_other_parents: true },
  createdOn: "2026-10-01T00:00:00Z",
  updatedOn: null,
};
const entries = {
  overallTotal: 1,
  page: 1,
  pageSize: 50,
  totalPages: 1,
  next: null,
  previous: null,
  results: [entry],
  labels: { Q1: "Palaeo", Q2: "Rock" },
};

const renderEntries = (props: Partial<{ q: string; showQid: boolean; appliedExportOn: string | null }> = {}) =>
  render(
    <CurationEntries
      list={list}
      entries={entries}
      q=""
      ordering="key"
      showQid={false}
      appliedExportOn={null}
      {...props}
    />,
  );

describe("CurationEntries", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    searchParams = new URLSearchParams();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
    formErrorsMock.mockReturnValue([]);
    searchResultsMock.mockReturnValue({ results: [] });
  });

  it.each([
    [null, false],
    ["2026-09-30T00:00:00Z", true],
    ["2026-10-01T00:00:00Z", false],
  ])("flags entries edited since the last applied run (applied %s)", (appliedExportOn, pending) => {
    renderEntries({ appliedExportOn });
    const row = within(screen.getByRole("table"));
    expect(row.queryByText("En attente") !== null).toBe(pending);
  });

  it("shows genre names with French headers, and QIDs only once toggled on", () => {
    renderEntries();
    const table = within(screen.getByRole("table"));
    expect(table.getByRole("columnheader", { name: "Genre" })).toBeInTheDocument();
    expect(table.getByRole("columnheader", { name: "Parent" })).toBeInTheDocument();
    expect(table.queryByRole("columnheader", { name: "Nom du genre" })).not.toBeInTheDocument();
    expect(table.getByText("Rock")).toBeInTheDocument();
    expect(table.queryByText("Q2")).not.toBeInTheDocument();
    cleanup();

    renderEntries({ showQid: true });
    expect(within(screen.getByRole("table")).getByText("Q2")).toBeInTheDocument();
  });

  it("toggles the QID display through the URL", () => {
    searchParams = new URLSearchParams("page=2");
    renderEntries();
    fireEvent.click(screen.getByRole("checkbox", { name: "Afficher les QID" }));
    expect(replaceMock).toHaveBeenCalledWith("/admin/curation/global_parent_additions?page=2&qid=1");
  });

  it("searches once typing settles, back on page 1", () => {
    searchParams = new URLSearchParams("page=3&qid=1");
    renderEntries();
    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher" }), { target: { value: " rock " } });
    expect(replaceMock).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(300));
    expect(replaceMock).toHaveBeenCalledWith("/admin/curation/global_parent_additions?qid=1&q=rock");
  });

  it("deletes an entry after confirmation", () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderEntries();
    fireEvent.click(within(screen.getByRole("table")).getByRole("button", { name: "Supprimer Palaeo" }));
    expect(window.confirm).toHaveBeenCalledWith("Supprimer Palaeo ?");
    expect(mutateMock).toHaveBeenCalledWith(null);
  });

  it("links an entry to its history", () => {
    renderEntries();
    expect(within(screen.getByRole("table")).getByRole("link", { name: "Historique de Palaeo" })).toHaveAttribute(
      "href",
      "/admin/curation/history?list=global_parent_additions&entry=11111111-1111-4111-8111-111111111111",
    );
  });

  it("picks an item by name, filling its QID only", () => {
    searchResultsMock.mockReturnValue({
      results: [
        { id: "Q8341", label: "Jazz" },
        { id: "LOCAL:jazz-fusion", label: "Jazz fusion" },
      ],
    });
    renderEntries();
    fireEvent.click(screen.getByRole("button", { name: "Ajouter" }));
    const dialog = within(screen.getByRole("dialog"));

    fireEvent.change(dialog.getByRole("combobox", { name: "Genre" }), { target: { value: "jaz" } });
    act(() => vi.advanceTimersByTime(250));
    expect(dialog.getAllByRole("option")).toHaveLength(2);
    fireEvent.mouseDown(dialog.getByRole("option", { name: /Q8341/ }));
    expect(dialog.getByText("QID : Q8341")).toBeInTheDocument();

    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer" }));
    expect(mutateMock).toHaveBeenCalledWith({
      row: expect.objectContaining({ item_id: "Q8341" }),
    });
    expect(mutateMock.mock.calls[0][0].row).not.toHaveProperty("item_label");
  });

  it("takes a QID typed as is and opens existing entries on their names", () => {
    renderEntries();
    fireEvent.click(within(screen.getByRole("table")).getByRole("button", { name: "Modifier Palaeo" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("combobox", { name: "Parent" })).toHaveValue("Rock");

    fireEvent.change(dialog.getByRole("combobox", { name: "Parent" }), { target: { value: "Q11399" } });
    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer" }));
    expect(mutateMock).toHaveBeenCalledWith({
      row: expect.objectContaining({ item_id: "Q1", parent_item_id: "Q11399", exclude_other_parents: "true" }),
    });
  });

  it("shows save errors under their column title", () => {
    formErrorsMock.mockReturnValue([{ field: "row.parent_item_id", message: "Invalid item id" }]);
    renderEntries();
    fireEvent.click(screen.getByRole("button", { name: "Ajouter" }));
    expect(within(screen.getByRole("dialog")).getByRole("alert")).toHaveTextContent("Parent : Invalid item id");
  });
});

const locationAliases = {
  name: "location_aliases",
  keyColumns: ["alias_qid"],
  columns: ["alias_qid", "canonical_qid", "reason"],
  columnSpecs: [
    { name: "alias_qid", kind: "qid" as const, optional: false },
    { name: "canonical_qid", kind: "qid" as const, optional: false },
    { name: "reason", kind: "text" as const, optional: false },
  ],
  description: "Location aliases.",
  count: 1,
};
const isoQids = {
  name: "iso_3166_qids",
  keyColumns: ["code"],
  columns: ["code", "decision", "wikidata_id", "reason"],
  columnSpecs: [
    { name: "code", kind: "text" as const, optional: false },
    { name: "decision", kind: "text" as const, optional: false },
    { name: "wikidata_id", kind: "qid" as const, optional: true },
    { name: "reason", kind: "text" as const, optional: false },
  ],
  description: "ISO 3166 QIDs.",
  count: 1,
};

describe.each([
  {
    list: locationAliases,
    row: { alias_qid: "Q18288155", canonical_qid: "Q15121", reason: "Same place" },
    editName: "Modifier Q18288155",
    field: "QID canonique",
    errorColumn: "canonical_qid",
    error: "Location alias targets must not themselves be aliases: Q15121",
  },
  {
    list: isoQids,
    row: { code: "FR", decision: "map", wikidata_id: "Q142", reason: "France" },
    editName: "Modifier FR",
    field: "QID Wikidata",
    errorColumn: "wikidata_id",
    error: "Required when decision is map",
  },
])("CurationEntries $list.name", ({ list: qidList, row, editName, field, errorColumn, error }) => {
  const renderList = () =>
    render(
      <CurationEntries
        list={qidList}
        entries={{ ...entries, results: [{ ...entry, row }], labels: {} }}
        q=""
        ordering="key"
        showQid={false}
        appliedExportOn={null}
      />,
    );

  afterEach(() => {
    cleanup();
    mutateMock.mockClear();
    formErrorsMock.mockReturnValue([]);
  });

  it("lists and edits entries", () => {
    renderList();
    const table = within(screen.getByRole("table"));
    Object.values(row).forEach((value) => expect(table.getByText(value)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Ajouter" })).toBeEnabled();

    fireEvent.click(table.getByRole("button", { name: editName }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.change(dialog.getByRole("textbox", { name: field }), { target: { value: "Q90" } });
    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer" }));
    expect(mutateMock).toHaveBeenCalledWith({ row: { ...row, [errorColumn]: "Q90" } });
  });

  it("creates an entry from the typed values", () => {
    renderList();
    fireEvent.click(screen.getByRole("button", { name: "Ajouter" }));
    const dialog = within(screen.getByRole("dialog"));
    Object.entries(row).forEach(([column, value]) =>
      fireEvent.change(dialog.getByRole("textbox", { name: curationColumnTitle(column) }), { target: { value } }),
    );
    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer" }));
    expect(mutateMock).toHaveBeenCalledWith({ row });
  });

  it("shows the API row error under its column title", () => {
    formErrorsMock.mockReturnValue([{ field: `row.${errorColumn}`, message: error }]);
    renderList();
    fireEvent.click(screen.getByRole("button", { name: "Ajouter" }));
    expect(within(screen.getByRole("dialog")).getByRole("alert")).toHaveTextContent(`${field} : ${error}`);
  });
});

describe("CurationEntries unmapped ISO 3166 entry", () => {
  afterEach(() => {
    cleanup();
    mutateMock.mockClear();
  });

  it("saves with an empty wikidata_id", () => {
    const row = { code: "XK", decision: "unmapped", wikidata_id: "", reason: "No item" };
    render(
      <CurationEntries
        list={isoQids}
        entries={{ ...entries, results: [{ ...entry, row }], labels: {} }}
        q=""
        ordering="key"
        showQid={false}
        appliedExportOn={null}
      />,
    );
    fireEvent.click(within(screen.getByRole("table")).getByRole("button", { name: "Modifier XK" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Enregistrer" }));
    expect(mutateMock).toHaveBeenCalledWith({ row });
  });
});

const genreAdditions = {
  name: "genre_additions",
  keyColumns: ["item_id"],
  columns: ["item_id", "is_overview", "label", "reason"],
  columnSpecs: [
    { name: "item_id", kind: "item_id" as const, optional: false },
    { name: "is_overview", kind: "bool" as const, optional: false },
    { name: "label", kind: "text" as const, optional: true },
    { name: "reason", kind: "text" as const, optional: false },
  ],
  description: "Added genres.",
  count: 1,
};

describe("CurationEntries pending genre creation", () => {
  afterEach(() => {
    cleanup();
    cancelMock.mockClear();
    cancelErrorMock.mockReset();
    cancelErrorMock.mockReturnValue(null);
    vi.restoreAllMocks();
  });

  const renderCreation = (itemId: string, isOverview = false, appliedExportOn: string | null = null) => {
    const row = { item_id: itemId, is_overview: isOverview, label: "Dub", reason: "Because" };
    render(
      <CurationEntries
        list={genreAdditions}
        entries={{ ...entries, results: [{ ...entry, row }], labels: {} }}
        q=""
        ordering="key"
        showQid={false}
        appliedExportOn={appliedExportOn}
      />,
    );
    return within(screen.getByRole("table"));
  };

  it("cancels the creation by item id instead of deleting the entry", () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const table = renderCreation("LOCAL:dub");
    expect(table.queryByRole("button", { name: "Supprimer LOCAL:dub" })).toBeNull();
    fireEvent.click(table.getByRole("button", { name: "Annuler la création de LOCAL:dub" }));
    expect(window.confirm).toHaveBeenCalledWith("Annuler la création de LOCAL:dub ?");
    expect(cancelMock).toHaveBeenCalledWith({ itemId: "LOCAL:dub" }, expect.anything());
  });

  it("refreshes the list whether the cancellation succeeds or fails", () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(renderCreation("LOCAL:dub").getByRole("button", { name: "Annuler la création de LOCAL:dub" }));
    const [, options] = cancelMock.mock.calls[0];
    options.onSettled();
    expect(refreshMock).toHaveBeenCalled();
  });

  it("does nothing when the confirmation is refused", () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    fireEvent.click(renderCreation("LOCAL:dub").getByRole("button", { name: "Annuler la création de LOCAL:dub" }));
    expect(cancelMock).not.toHaveBeenCalled();
  });

  it("shows the reason the API refused the cancellation", () => {
    cancelErrorMock.mockReturnValue(new ClientError(ErrorCode.CLIENT_CONFLICT, "Already imported."));
    expect(renderCreation("LOCAL:dub").getByRole("alert").textContent).toBe("Already imported.");
  });

  it.each([
    ["a Wikidata item", "Q1", false, null],
    ["a region node", "LOCAL:region-fr", false, null],
    ["a regional overview", "LOCAL:dub", true, null],
    ["a creation older than the last applied export", "LOCAL:dub", false, "2026-11-01T00:00:00Z"],
  ])("keeps the generic delete for %s", (_, itemId, isOverview, appliedExportOn) => {
    const table = renderCreation(itemId, isOverview, appliedExportOn);
    expect(table.getByRole("button", { name: `Supprimer ${itemId}` })).toBeTruthy();
    expect(table.queryByRole("button", { name: /Annuler la création/ })).toBeNull();
  });
});

describe("CurationEntries regional overview flag", () => {
  afterEach(() => {
    cleanup();
    mutateMock.mockClear();
  });

  const open = (isOverview: boolean, buttonName: string) => {
    const row = { item_id: "Q1", is_overview: isOverview, label: "", reason: "Because" };
    render(
      <CurationEntries
        list={genreAdditions}
        entries={{ ...entries, results: [{ ...entry, row }], labels: {} }}
        q=""
        ordering="key"
        showQid={false}
        appliedExportOn={null}
      />,
    );
    const scope = buttonName === "Ajouter" ? screen : within(screen.getByRole("table"));
    fireEvent.click(scope.getByRole("button", { name: buttonName }));
    return within(screen.getByRole("dialog"));
  };
  const name = curationColumnTitle("is_overview");

  it.each([
    ["when adding, even next to a stored overview", true, "Ajouter"],
    ["on an ordinary entry", false, "Modifier Q1"],
  ])("is not offered %s", (_, isOverview, buttonName) => {
    expect(open(isOverview, buttonName).queryByRole("checkbox", { name })).not.toBeInTheDocument();
  });

  it("stays checked, read-only and submitted on a stored overview", () => {
    const dialog = open(true, "Modifier Q1");
    expect(dialog.getByRole("checkbox", { name })).toBeChecked();
    expect(dialog.getByRole("checkbox", { name })).toBeDisabled();
    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer" }));
    expect(mutateMock).toHaveBeenCalledWith({
      row: { item_id: "Q1", is_overview: "true", label: "", reason: "Because" },
    });
  });
});

describe("CurationEntries column with choices", () => {
  const row = { code: "a", operation: "replace", reason: "Same genre" };
  const renderList = (optional = false) =>
    render(
      <CurationEntries
        list={{
          name: "genre_merges",
          keyColumns: ["code"],
          columns: ["code", "operation", "reason"],
          columnSpecs: [
            { name: "code", kind: "text", optional: false },
            { name: "operation", kind: "text", optional, choices: ["replace", "merge"] },
            { name: "reason", kind: "text", optional: false },
          ],
          description: "Genre merges.",
          count: 1,
        }}
        entries={{ ...entries, results: [{ ...entry, row }], labels: {} }}
        q=""
        ordering="key"
        showQid={false}
        appliedExportOn={null}
      />,
    );
  const openEditor = (button: string, container: Pick<typeof screen, "getByRole"> = screen) => {
    fireEvent.click(container.getByRole("button", { name: button }));
    const dialog = within(screen.getByRole("dialog"));
    return { dialog, select: dialog.getByRole("combobox", { name: "operation" }) };
  };

  afterEach(() => {
    cleanup();
    mutateMock.mockClear();
  });

  it("offers the choices without preselecting one", () => {
    renderList();
    const { dialog, select } = openEditor("Ajouter");

    expect(select).toHaveValue("");
    expect(
      within(select)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Choisir…", "replace", "merge"]);
    fireEvent.change(select, { target: { value: "merge" } });
    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer" }));
    expect(mutateMock).toHaveBeenCalledWith({ row: { code: "", operation: "merge", reason: "" } });
  });

  it("opens an existing entry on its value", () => {
    renderList();
    expect(openEditor("Modifier a", within(screen.getByRole("table"))).select).toHaveValue("replace");
  });

  it("lets an optional column be cleared", () => {
    renderList(true);
    const { dialog, select } = openEditor("Modifier a", within(screen.getByRole("table")));

    fireEvent.change(select, { target: { value: "" } });
    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer" }));
    expect(mutateMock).toHaveBeenCalledWith({ row: { ...row, operation: "" } });
  });
});

const genreAlias = {
  name: "genre_alias",
  keyColumns: ["musicbrainz_genre_name"],
  columns: ["musicbrainz_genre_name", "wikidata_genre_name", "target_item_id", "reason"],
  columnSpecs: [
    { name: "musicbrainz_genre_name", kind: "text" as const, optional: false },
    { name: "wikidata_genre_name", kind: "text" as const, optional: false },
    { name: "target_item_id", kind: "item_id" as const, optional: false },
    { name: "reason", kind: "text" as const, optional: false },
  ],
  description: "Genre aliases.",
  count: 0,
};

describe("CurationEntries genre alias", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    searchResultsMock.mockReturnValue({
      results: [{ id: "Q428656", label: "album-oriented rock", tree: "global" } as { id: string; label: string }],
    });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
    formErrorsMock.mockReturnValue([]);
    searchResultsMock.mockReturnValue({ results: [] });
  });

  const openNew = () => {
    render(
      <CurationEntries
        list={genreAlias}
        entries={{ ...entries, results: [], labels: {} }}
        q=""
        ordering="key"
        showQid={false}
        appliedExportOn={null}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Ajouter" }));
    return within(screen.getByRole("dialog"));
  };

  it("saves the picked target with its label, never typed", () => {
    const dialog = openNew();
    expect(dialog.queryByRole("textbox", { name: "Genre Wikidata" })).not.toBeInTheDocument();
    fireEvent.change(dialog.getByRole("textbox", { name: "Genre MusicBrainz" }), { target: { value: "aor" } });
    fireEvent.change(dialog.getByRole("textbox", { name: "Raison" }), { target: { value: "x" } });
    fireEvent.change(dialog.getByRole("combobox", { name: "Cible" }), { target: { value: "album" } });
    act(() => vi.advanceTimersByTime(250));
    fireEvent.mouseDown(dialog.getByRole("option", { name: /Q428656/ }));
    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer" }));

    expect(mutateMock).toHaveBeenCalledWith({
      row: {
        musicbrainz_genre_name: "aor",
        wikidata_genre_name: "album-oriented rock",
        target_item_id: "Q428656",
        reason: "x",
      },
    });
  });

  it("does not save the previous target once its text is edited", () => {
    const dialog = openNew();
    const target = dialog.getByRole("combobox", { name: "Cible" });
    fireEvent.change(target, { target: { value: "album" } });
    act(() => vi.advanceTimersByTime(250));
    fireEvent.mouseDown(dialog.getByRole("option", { name: /Q428656/ }));
    fireEvent.change(target, { target: { value: "Q5" } });
    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer" }));

    expect(mutateMock).toHaveBeenCalledWith({
      row: expect.objectContaining({ target_item_id: "", wikidata_genre_name: "" }),
    });
  });

  it("does not repeat the target's error for the hidden label", () => {
    formErrorsMock.mockReturnValue([
      { field: "row.wikidata_genre_name", message: "Required" },
      { field: "row.target_item_id", message: "Required" },
    ]);

    expect(openNew().getByRole("alert")).toHaveTextContent(/^Cible : Required$/);
  });
});

describe("CurationEntries entry to edit", () => {
  const renderEdited = (editedEntry: typeof entry | null, editedEntryMissing = false) =>
    render(
      <CurationEntries
        list={list}
        entries={{ ...entries, results: [] }}
        q=""
        ordering="key"
        showQid={false}
        appliedExportOn={null}
        editedEntry={editedEntry}
        editedEntryMissing={editedEntryMissing}
      />,
    );

  beforeEach(() => {
    searchParams = new URLSearchParams("edit=11111111-1111-4111-8111-111111111111&q=rock");
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    searchParams = new URLSearchParams();
  });

  it("opens the editor on load and drops the parameter once closed", () => {
    renderEdited(entry);
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("combobox", { name: "Parent" })).toHaveValue("Rock");

    fireEvent.click(dialog.getByRole("button", { name: "Annuler" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(replaceMock).toHaveBeenCalledWith("/admin/curation/global_parent_additions?q=rock");
  });

  it("opens an entry to edit that arrives after load", () => {
    const { rerender } = renderEdited(null);

    rerender(
      <CurationEntries
        list={list}
        entries={entries}
        q=""
        ordering="key"
        showQid={false}
        appliedExportOn={null}
        editedEntry={entry}
      />,
    );

    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("says the entry no longer exists", () => {
    renderEdited(null, true);

    expect(screen.getByRole("alert")).toHaveTextContent("Cette entrée n'existe plus.");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
