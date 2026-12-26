import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { Input } from "@behindthemusictree/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createAppErrorFromErrorCode, ErrorCode } from "@behindthemusictree/grow-core/transport";
import type { CurationList } from "@schemas/api/curation";
import CurationEntryEditor from "./CurationEntryEditor";

const fetchMock = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@lib/site-urls", () => ({ getGrowBackendBaseUrl: () => "/api/grow-proxy" }));
vi.mock("@behindthemusictree/grow-core/transport", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@behindthemusictree/grow-core/transport")>()),
  useFetchWrapper: () => ({ fetch: fetchMock }),
}));

vi.mock("@components/features/curation/GenrePicker", () => ({
  default: ({ label, value, onChange }: { label: string; value: string; onChange: (id: string) => void }) => (
    <Input aria-label={`${label} (genre picker)`} value={value} onChange={(event) => onChange(event.target.value)} />
  ),
}));
vi.mock("@components/features/curation/EntityPicker", () => ({
  default: ({ label, value, onChange }: { label: string; value: string; onChange: (id: string) => void }) => (
    <Input aria-label={`${label} (entity picker)`} value={value} onChange={(event) => onChange(event.target.value)} />
  ),
}));

const originsList = {
  name: "genre_origins",
  keyColumns: ["item_id", "place_id"],
  columns: ["item_id", "place_id", "reason"],
  columnSpecs: [
    { name: "item_id", kind: "item_id", optional: false },
    { name: "place_id", kind: "entity_id", optional: false },
    { name: "reason", kind: "text", optional: false },
  ],
  description: "Origins.",
  count: 1,
} as CurationList;

const originRow = { item_id: "Q1", place_id: "Q90", reason: "Born there" };

const list = {
  name: "genre_precedence",
  keyColumns: ["item_id"],
  columns: ["item_id"],
  columnSpecs: [{ name: "item_id", kind: "text", optional: false }],
  description: "Precedence.",
  count: 1,
} as CurationList;

const entry = {
  uuid: "11111111-1111-4111-8111-111111111111",
  row: { item_id: "Q1" },
  createdOn: "2026-10-01T00:00:00Z",
  updatedOn: null,
} as never;

const refusal = "Q1 is in excluded_items but genre_precedence still names it (rule Q1); remove one of the two";

describe("CurationEntryEditor", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockRejectedValue(
      createAppErrorFromErrorCode(ErrorCode.BACKEND_INVALID_INPUT, {
        details: { fieldErrors: { row: [{ message: refusal }] } },
      }),
    );
  });
  afterEach(cleanup);

  it.each([
    ["creating", undefined, "POST"],
    ["editing", entry, "PATCH"],
  ])("shows the API's refusal when %s a rule", async (_name, edited, method) => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CurationEntryEditor list={list} entry={edited} initialRow={{ item_id: "Q1" }} labels={{}} onClose={vi.fn()} />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(refusal);
    expect(fetchMock.mock.calls[0]?.[2]).toMatchObject({ method });
  });

  it.each([
    ["adds", undefined, "POST", "curation/genre_origins/entries/"],
    ["edits", { ...(entry as object), row: originRow } as never, "PATCH", `curation/genre_origins/entries/11111111-1111-4111-8111-111111111111/`],
  ])("%s a genre origin with the genre and place pickers", async (_name, edited, method, path) => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CurationEntryEditor list={originsList} entry={edited} labels={{}} onClose={vi.fn()} />
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Genre (genre picker)" }), { target: { value: "Q2" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Lieu (entity picker)" }), { target: { value: "Q84" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Raison" }), { target: { value: "Moved" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [calledPath, , init] = fetchMock.mock.calls[0]!;
    expect(calledPath).toBe(path);
    expect(init.method).toBe(method);
    expect(JSON.parse(init.body)).toEqual({ row: { item_id: "Q2", place_id: "Q84", reason: "Moved" } });
  });
});
