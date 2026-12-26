import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import CurationHistory from "./CurationHistory";
import { curationListTitle } from "@lib/curationGroups";
import type { CurationHistoryItem } from "@schemas/api/curation";

const item = (overrides: Partial<CurationHistoryItem>): CurationHistoryItem => ({
  uuid: "00000000-0000-4000-8000-000000000001",
  action: "updated",
  actorPseudo: "alice",
  oldValue: null,
  newValue: null,
  createdOn: "2026-09-30T10:00:00Z",
  entry: "00000000-0000-4000-8000-000000000002",
  ...overrides,
});

const parentAdditions = {
  name: "genre_additions",
  keyColumns: ["item_id"],
  columns: ["item_id", "parent_id", "reason", "exclude_other_parents"],
  columnSpecs: [
    { name: "item_id", kind: "item_id" as const, optional: false },
    { name: "parent_id", kind: "item_id" as const, optional: false },
    { name: "reason", kind: "text" as const, optional: false },
    { name: "exclude_other_parents", kind: "bool" as const, optional: false },
  ],
  description: "",
  count: 0,
};
const labels = { Q1: "Rock", Q2: "Pop", Q3: "Jazz" };

const snapshot = (row: Record<string, string | boolean>) =>
  JSON.stringify({ list_name: "genre_additions", ...row });

describe("CurationHistory", () => {
  afterEach(cleanup);

  it("says when nothing was recorded", () => {
    render(<CurationHistory items={[]} lists={[parentAdditions]} labels={labels} />);
    expect(screen.getByText("No change recorded.")).toBeInTheDocument();
  });

  it("shows only the changed columns of an update, old then new", () => {
    render(
      <CurationHistory
        lists={[parentAdditions]}
        labels={labels}
        items={[
          item({
            oldValue: snapshot({ item_id: "Q1", parent_id: "Q2", reason: "x" }),
            newValue: snapshot({ item_id: "Q1", parent_id: "Q3", reason: "x" }),
          }),
        ]}
      />,
    );

    expect(screen.getByText("· Updated")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Added genres" })).toBeInTheDocument();
    expect(screen.getByRole("deletion")).toHaveTextContent("Pop");
    expect(screen.getByRole("insertion")).toHaveTextContent("Jazz");
    expect(screen.queryByText("Reason")).not.toBeInTheDocument();
  });

  it("credits the pipeline and shows a deleted row's old values", () => {
    render(
      <CurationHistory
        lists={[parentAdditions]}
        labels={labels}
        items={[
          item({
            action: "deleted",
            actorPseudo: null,
            oldValue: snapshot({ item_id: "Q1", exclude_other_parents: true }),
          }),
        ]}
      />,
    );

    const article = screen.getByRole("article");
    expect(within(article).getByText("· pipeline")).toBeInTheDocument();
    expect(within(article).getByText("· Deleted")).toBeInTheDocument();
    expect(within(article).getByRole("link", { name: /Rock/ })).toHaveAttribute("href", "/admin/curation/genre/Q1");
    expect(within(article).getByText("Yes")).toBeInTheDocument();
  });

  it("shows an edge snapshot under its relation, with genres as links and no decision id", () => {
    const edge = (target: string) =>
      JSON.stringify({
        decision_id: "33333333-3333-4333-8333-333333333333",
        item_id: "Q1",
        relation: "derivation",
        target_item_id: target,
        action: "assert",
        reason: "",
      });
    render(
      <CurationHistory
        lists={[parentAdditions]}
        labels={labels}
        items={[item({ oldValue: edge("Q2"), newValue: edge("Q3") })]}
      />,
    );

    expect(screen.getByRole("link", { name: "Derivation" })).toHaveAttribute(
      "href",
      "/admin/curation/edges?relation=derivation",
    );
    expect(screen.getByRole("deletion")).toHaveTextContent("Pop");
    expect(screen.getByRole("insertion")).toHaveTextContent("Jazz");
    expect(screen.queryByText("Decision")).not.toBeInTheDocument();
  });

  it("shows an unknown action and relation as is, without a link", () => {
    render(
      <CurationHistory
        lists={[parentAdditions]}
        labels={labels}
        items={[
          item({
            action: "later_action",
            newValue: JSON.stringify({ item_id: "Q1", relation: "later_relation", target_item_id: "Q2" }),
          }),
        ]}
      />,
    );

    expect(screen.getByText("· later_action")).toBeInTheDocument();
    expect(screen.getByText(/later_relation/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "later_relation" })).not.toBeInTheDocument();
  });

  it("keeps an edge snapshot recorded before edges were typed readable", () => {
    render(
      <CurationHistory
        lists={[parentAdditions]}
        labels={labels}
        items={[
          item({
            action: "deleted",
            oldValue: JSON.stringify({
              relation: "canonical_parent",
              item_id: "Q1",
              parent_item_id: "Q2",
              action: null,
              exclude_other_parents: true,
            }),
          }),
        ]}
      />,
    );

    expect(screen.getByRole("link", { name: /Pop/ })).toHaveAttribute("href", "/admin/curation/genre/Q2");
    expect(screen.getByText(/Canonical parent/)).toBeInTheDocument();
    expect(screen.getByText("Exclude other parents")).toBeInTheDocument();
    expect(screen.getByText("Yes")).toBeInTheDocument();
  });

  it("shows no choice for a flag an old secondary parent never had", () => {
    render(
      <CurationHistory
        lists={[parentAdditions]}
        labels={labels}
        items={[
          item({
            action: "deleted",
            oldValue: JSON.stringify({
              relation: "secondary_parent",
              item_id: "Q1",
              parent_item_id: "Q2",
              action: "remove",
              exclude_other_parents: null,
            }),
          }),
        ]}
      />,
    );

    expect(screen.getByText(/Secondary parent/)).toBeInTheDocument();
    expect(screen.getByText("Remove")).toBeInTheDocument();
    expect(screen.queryByText("No")).not.toBeInTheDocument();
  });

  it.each(["canonical_parent_additions", "canonical_overrides"])(
    "reads a snapshot stored under the former list name %s with the current list",
    (formerName) => {
      const current = formerName === "canonical_overrides" ? "forced_global_genres" : "genre_additions";
      render(
        <CurationHistory
          lists={[{ ...parentAdditions, name: current }]}
          labels={labels}
          items={[
            item({
              action: "created",
              newValue: JSON.stringify({ list_name: formerName, item_id: "Q1" }),
            }),
          ]}
        />,
      );

      expect(screen.getByRole("link", { name: curationListTitle(current) })).toHaveAttribute(
        "href",
        `/admin/curation/${current}`,
      );
      expect(screen.getByRole("link", { name: /Rock/ })).toBeInTheDocument();
    },
  );

  it("reads former genre and boolean columns the current list no longer declares", () => {
    render(
      <CurationHistory
        lists={[{ ...parentAdditions, columns: ["item_id"], columnSpecs: parentAdditions.columnSpecs.slice(0, 1) }]}
        labels={labels}
        items={[
          item({
            action: "created",
            newValue: JSON.stringify({
              list_name: "canonical_parent_additions",
              item_id: "Q1",
              parent_id: "Q2",
              exclude_other_parents: true,
            }),
          }),
        ]}
      />,
    );

    expect(screen.getByRole("link", { name: /Pop/ })).toBeInTheDocument();
    expect(screen.getByText("Yes")).toBeInTheDocument();
  });

  it("titles the genre columns of former edges", () => {
    render(
      <CurationHistory
        lists={[parentAdditions]}
        labels={labels}
        items={[
          item({
            action: "created",
            newValue: JSON.stringify({ relation: "derivation", child_item_id: "Q1", origin_item_id: "Q2" }),
          }),
        ]}
      />,
    );

    expect(screen.getByText("Child")).toBeInTheDocument();
    expect(screen.getByText("Origin")).toBeInTheDocument();
  });

  it("links the genre columns of the retired expression styles list", () => {
    render(
      <CurationHistory
        lists={[parentAdditions]}
        labels={{ Q1: "Flamenco", Q2: "Rumba" }}
        items={[
          item({
            action: "created",
            newValue: JSON.stringify({ list_name: "expression_styles", expression_item_id: "Q1", style_item_id: "Q2" }),
          }),
        ]}
      />,
    );

    expect(screen.getByRole("link", { name: /Flamenco/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Rumba/ })).toBeInTheDocument();
  });

  it("links both genre columns of the retired derivations list", () => {
    render(
      <CurationHistory
        lists={[parentAdditions]}
        labels={{ Q1: "Flamenco", Q2: "Rumba" }}
        items={[
          item({
            action: "created",
            newValue: JSON.stringify({ list_name: "genre_derivations", item_id: "Q1", origin_item_id: "Q2" }),
          }),
        ]}
      />,
    );

    expect(screen.getByRole("link", { name: /Flamenco/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Rumba/ })).toBeInTheDocument();
  });

  it("degrades only the item whose snapshot is unreadable", () => {
    render(
      <CurationHistory
        lists={[parentAdditions]}
        labels={labels}
        items={[
          item({ newValue: "not json" }),
          item({
            uuid: "00000000-0000-4000-8000-000000000003",
            action: "created",
            newValue: snapshot({ item_id: "Q1" }),
          }),
        ]}
      />,
    );

    const [broken, readable] = screen.getAllByRole("article");
    expect(within(broken).getByText("Details unreadable for this version of the interface.")).toBeInTheDocument();
    expect(within(readable).getByRole("link", { name: /Rock/ })).toBeInTheDocument();
  });
});
