import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import CurationEdgeEditor from "./CurationEdgeEditor";

const fetchMock = vi.fn();
const refreshMock = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: refreshMock }) }));
vi.mock("@lib/site-urls", () => ({ getGrowBackendBaseUrl: () => "/api/grow-proxy" }));
vi.mock("@behindthemusictree/grow-core/transport", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@behindthemusictree/grow-core/transport")>()),
  useFetchWrapper: () => ({ fetch: fetchMock }),
}));
vi.mock("@components/features/curation/GenrePicker", async () => {
  const { Input } = await import("@behindthemusictree/ui");
  return {
    default: ({ label, value, onChange }: { label: string; value: string; onChange: (id: string) => void }) => (
      <Input aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} />
    ),
  };
});

const edge = {
  uuid: "22222222-2222-4222-8222-222222222222",
  row: {
    decision_id: "33333333-3333-4333-8333-333333333333",
    item_id: "Q2",
    relation: "derivation",
    target_item_id: "Q1",
    action: "assert",
    reason: "Because",
  },
  createdOn: "2026-10-01T00:00:00Z",
  updatedOn: null,
};

const renderEditor = (props: { edge?: typeof edge; itemId?: string } = {}) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CurationEdgeEditor {...props} labels={{}} onClose={vi.fn()} />
    </QueryClientProvider>,
  );

const save = () => fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

const sent = () => {
  const [url, , , options] = fetchMock.mock.calls[0] as [string, boolean, boolean, { method: string; body: string }];
  return { url, method: options.method, body: JSON.parse(options.body) as unknown };
};

describe("CurationEdgeEditor", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(edge);
  });
  afterEach(cleanup);

  it("posts a new edge with exactly the serializer's fields", async () => {
    renderEditor({ itemId: "Q2" });
    fireEvent.change(screen.getByRole("textbox", { name: "Parent" }), { target: { value: "Q1" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Action" }), { target: { value: "prohibit" } });
    save();

    await waitFor(() => expect(refreshMock).toHaveBeenCalled());
    expect(sent()).toStrictEqual({
      url: "curation/edges/",
      method: "POST",
      body: { item_id: "Q2", relation: "classification", target_item_id: "Q1", action: "prohibit", reason: "" },
    });
  });

  it("patches an edge without its genre", async () => {
    renderEditor({ edge });
    save();

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(sent()).toStrictEqual({
      url: `curation/edges/${edge.uuid}/`,
      method: "PATCH",
      body: { relation: "derivation", target_item_id: "Q1", action: "assert", reason: "Because" },
    });
  });

  it("names the target field after the relation", () => {
    renderEditor();
    fireEvent.change(screen.getByRole("combobox", { name: "Relation" }), { target: { value: "influence" } });

    expect(screen.getByRole("textbox", { name: "Influencé par" })).toBeInTheDocument();
  });

  it("shows a missing target under its field's title without calling the server", async () => {
    renderEditor({ itemId: "Q2" });
    save();

    expect(await screen.findByRole("alert")).toHaveTextContent("Parent : Choisir un genre");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows a server error on targetItemId under the target field's title", async () => {
    fetchMock.mockRejectedValue(
      Object.assign(new Error("Bad Request"), {
        json: { details: { fieldErrors: { targetItemId: [{ message: "Unknown genre" }] } } },
      }),
    );
    renderEditor({ edge });
    save();

    expect(await screen.findByRole("alert")).toHaveTextContent("Dérivé de : Unknown genre");
  });
});
