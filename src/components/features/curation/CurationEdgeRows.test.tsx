import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import CurationEdgeRows from "./CurationEdgeRows";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@lib/site-urls", () => ({ getGrowBackendBaseUrl: () => "/api/grow-proxy" }));
vi.mock("@behindthemusictree/grow-core/transport", () => ({
  useFetchWrapper: () => ({ fetch: vi.fn() }),
  useValidatedMutation: () => ({ mutate: vi.fn(), formErrors: [], isPending: false }),
}));

const edge = (row: Partial<Record<"relation" | "action", string>> = {}) => ({
  uuid: "22222222-2222-4222-8222-222222222222",
  row: {
    decision_id: null,
    item_id: "Q2",
    relation: "derivation",
    target_item_id: "Q1",
    action: "assert",
    reason: "Because",
    ...row,
  },
  createdOn: "2026-10-01T00:00:00Z",
  updatedOn: null,
});

const onEdit = vi.fn();
const renderRows = (shown = edge()) =>
  render(
    <CurationEdgeRows
      edges={[shown]}
      labels={{ Q1: "Rock", Q2: "Palaeo" }}
      showQid={false}
      appliedExportOn={null}
      onEdit={onEdit}
    />,
  );

const table = () => within(screen.getByRole("table"));
const card = () => within(screen.getByRole("article"));

describe("CurationEdgeRows", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows the relation, both genres and the action, in the table and on mobile", () => {
    renderRows();

    for (const view of [table(), card()]) {
      expect(view.getByText("Dérivation")).toBeInTheDocument();
      expect(view.getByText("Palaeo")).toBeInTheDocument();
      expect(view.getByText("Rock")).toBeInTheDocument();
      expect(view.getByText("Affirmer")).toBeInTheDocument();
      expect(view.getByText("Because")).toBeInTheDocument();
    }
    expect(card().getByText("Dérivé de")).toBeInTheDocument();
    fireEvent.click(table().getByRole("button", { name: "Modifier Palaeo → Rock" }));
    expect(onEdit).toHaveBeenCalledWith(edge());
  });

  it("flags a prohibited edge", () => {
    renderRows(edge({ action: "prohibit" }));

    expect(table().getByText("Interdit")).toBeInTheDocument();
    expect(card().getByText("Interdit")).toBeInTheDocument();
  });

  it.each([{ relation: "later_relation" }, { action: "later_action" }])(
    "shows %o as is and disables editing only",
    (row) => {
      renderRows(edge(row));

      for (const view of [table(), card()]) {
        expect(view.getByText(Object.values(row)[0])).toBeInTheDocument();
        expect(view.getByRole("button", { name: "Modifier Palaeo → Rock" })).toBeDisabled();
        expect(view.getByRole("button", { name: "Supprimer Palaeo → Rock" })).toBeEnabled();
      }
    },
  );
});
