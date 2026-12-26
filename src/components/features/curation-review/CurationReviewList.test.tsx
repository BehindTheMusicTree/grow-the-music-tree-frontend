import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import CurationReviewList from "./CurationReviewList";

const base = { ruleId: null, key: "Q1", column: "item_id", evidence: null, reportedOn: "2026-10-19T00:00:00Z" };

describe("CurationReviewList", () => {
  afterEach(cleanup);

  it("shows list, QID, French reason and target of each item", () => {
    render(
      <CurationReviewList
        items={[
          { ...base, list: "genre_parents", itemId: "Q1", reason: "redirect_conflict", target: "Q2" },
          { ...base, list: "genre_roots", itemId: "Q3", reason: "missing", target: null },
          { ...base, list: "genre_roots", itemId: "Q4", reason: "not_in_tree", target: null },
        ]}
      />,
    );

    expect(screen.getByRole("link", { name: "genre_parents" })).toHaveAttribute(
      "href",
      "/admin/curation/genre_parents",
    );
    expect(screen.getByRole("link", { name: "Q1" })).toHaveAttribute("href", "/admin/curation/genre/Q1");
    expect(screen.getByRole("link", { name: "Q2" })).toBeInTheDocument();
    expect(screen.getByText("Conflicting merge")).toBeInTheDocument();
    expect(screen.getByText("Deleted on Wikidata")).toBeInTheDocument();
    expect(screen.getByText("Outside the tree")).toBeInTheDocument();
  });

  it("links an edge item to the edges of its genre and names no genre for its decision id", () => {
    render(
      <CurationReviewList
        items={[
          {
            ...base,
            ruleId: "11111111-1111-4111-8111-111111111111",
            key: "decision-1",
            list: "genre_edges",
            column: "target_item_id",
            itemId: "Q6",
            reason: "missing",
            target: null,
          },
        ]}
      />,
    );

    expect(screen.getByRole("link", { name: "genre_edges" })).toHaveAttribute("href", "/admin/curation/edges?q=Q6");
    expect(screen.getByRole("cell", { name: "Target" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "decision-1" })).not.toBeInTheDocument();
  });

  it("shows a dash for an item without a list, a rule id or a key", () => {
    render(
      <CurationReviewList
        items={[
          { ...base, list: null, key: null, column: "parent_item_id", itemId: "Q1", reason: "missing", target: null },
        ]}
      />,
    );

    expect(screen.getByRole("cell", { name: "—" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Parent" })).toBeInTheDocument();
  });

  const aliasItem = {
    ...base,
    list: "genre_alias",
    key: "aor",
    column: "target_item_id",
    itemId: "Q428656",
    reason: "alias_target_ineligible",
    target: null,
  };

  it("takes an alias alert to its entry and shows how many songs it covers", () => {
    render(
      <CurationReviewList
        items={[
          {
            ...aliasItem,
            evidence: {
              label: "album-oriented rock",
              entryUuid: "11111111-1111-4111-8111-111111111111",
              exposure: { recording: 3, releaseGroup: 2, artist: 1, any: 5 },
            },
          },
        ]}
      />,
    );

    expect(screen.getByRole("link", { name: "genre_alias" })).toHaveAttribute(
      "href",
      "/admin/curation/genre_alias?edit=11111111-1111-4111-8111-111111111111",
    );
    expect(screen.getByRole("cell", { name: "Target of “aor”" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "aor" })).not.toBeInTheDocument();
    expect(screen.getByText("5 songs (recording: 3, album: 2, artist: 1)")).toBeInTheDocument();
  });

  it("links an alias alert without an entry or a count to its list only", () => {
    render(<CurationReviewList items={[aliasItem]} />);

    expect(screen.getByRole("link", { name: "genre_alias" })).toHaveAttribute("href", "/admin/curation/genre_alias");
    expect(screen.getByRole("cell", { name: "Target of “aor”" })).toBeInTheDocument();
    expect(screen.queryByText(/chansons/)).not.toBeInTheDocument();
  });

  it.each([
    ["redirect_conflict", "Conflicting merge"],
    ["redirect_self_edge", "Self-referencing merge"],
    ["missing", "Deleted on Wikidata"],
    ["not_in_tree", "Outside the tree"],
    ["invalid_rule", "Invalid rule"],
    ["unreached_genre", "Unattached genre"],
    ["synthetic_overview_superseded", "Replaceable generated overview"],
    ["synthetic_overview_orphaned", "Orphaned generated overview"],
    ["synthetic_overview_renamed", "Renamed generated overview"],
    ["genre_not_in_graph", "Genre missing from the graph"],
    ["overview_name_ambiguous", "Ambiguous overview name"],
    ["classification_cardinality", "Several global parents"],
    ["alias_target_missing", "Missing alias target"],
    ["alias_target_ineligible", "Ineligible alias target"],
    ["alias_source_auto_resolved", "Alias no longer needed"],
  ])("labels the %s reason", (reason, label) => {
    render(<CurationReviewList items={[{ ...base, list: "a", itemId: "Q1", reason, target: null }]} />);

    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("shows an unknown reason as it is, with a generic explanation", () => {
    render(
      <CurationReviewList items={[{ ...base, list: "a", itemId: "Q1", reason: "future_reason", target: null }]} />,
    );

    expect(screen.getByText("future_reason")).toBeInTheDocument();
    expect(screen.getByText("Reason unknown to this version of the interface.")).toBeInTheDocument();
  });

  it("falls back to a generic sentence per reason without evidence", () => {
    render(
      <CurationReviewList
        items={[
          { ...base, list: "a", itemId: "Q1", reason: "redirect_conflict", target: "Q2", evidence: null },
          { ...base, key: "Q3", list: "a", itemId: "Q3", reason: "missing", target: null },
          { ...base, key: "Q4", list: "a", itemId: "Q4", reason: "not_in_tree", target: null },
        ]}
      />,
    );

    expect(screen.getByText(/merged on Wikidata into an item already/)).toBeInTheDocument();
    expect(screen.getByText("The item no longer exists on Wikidata.")).toBeInTheDocument();
    expect(screen.getByText(/no longer meets the criterion/)).toBeInTheDocument();
  });

  it("explains not_in_tree from evidence", () => {
    render(
      <CurationReviewList
        items={[
          {
            ...base,
            list: "genre_roots",
            itemId: "Q1",
            reason: "not_in_tree",
            target: null,
            evidence: {
              label: "Foo rock",
              modified: "2026-10-12T10:00:00+00:00",
              instanceOf: [
                { id: "Q5", label: "danse" },
                { id: "Q123", label: null },
              ],
              subclassOf: [{ id: "Q9", label: "musique folk" }],
            },
          },
        ]}
      />,
    );

    expect(
      screen.getByText(
        "No longer an instance of “music genre” (Modified on 12/10/2026). Today: instance of “danse”, “Q123”, subclass of “musique folk”.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Foo rock" })).toBeInTheDocument();
  });

  it("explains missing and redirect_conflict from evidence", () => {
    render(
      <CurationReviewList
        items={[
          { ...base, list: "a", itemId: "Q1", reason: "missing", target: null, evidence: { label: "X" } },
          {
            ...base,
            key: "Q3",
            list: "a",
            itemId: "Q3",
            reason: "redirect_conflict",
            target: "Q2",
            evidence: { conflictList: "theme_genres" },
          },
        ]}
      />,
    );

    expect(screen.getByText("The item no longer exists on Wikidata.")).toBeInTheDocument();
    expect(
      screen.getByText("Merged into an item already in the list Themes (not genres)."),
    ).toBeInTheDocument();
  });

  it("explains an indigenous exclusion that lost its P2341", () => {
    render(
      <CurationReviewList
        items={[
          {
            ...base,
            list: "indigenous_to_exclusions",
            itemId: "Q1",
            reason: "not_in_tree",
            target: null,
            evidence: { hasIndigenousTo: false },
          },
        ]}
      />,
    );

    expect(screen.getByText("No more “indigenous to” (P2341).")).toBeInTheDocument();
  });

  it("attributes a redirected item's evidence to its target", () => {
    render(
      <CurationReviewList
        items={[
          {
            ...base,
            list: "genre_roots",
            itemId: "Q1",
            reason: "not_in_tree",
            target: "Q2",
            evidence: { label: "Cible rock", modified: "2026-10-12T10:00:00+00:00" },
          },
        ]}
      />,
    );

    expect(
      screen.getByText(
        "Merged into “Cible rock”, which is no longer an instance of “music genre” (target modified on 12/10/2026).",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Cible rock" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Q1" })).toBeInTheDocument();
  });

  it("uses the genre sentence when an indigenous exclusion still has P2341", () => {
    render(
      <CurationReviewList
        items={[
          {
            ...base,
            list: "indigenous_to_exclusions",
            itemId: "Q1",
            reason: "not_in_tree",
            target: null,
            evidence: { hasIndigenousTo: true },
          },
        ]}
      />,
    );

    expect(screen.getByText("No longer an instance of “music genre”.")).toBeInTheDocument();
    expect(screen.queryByText(/P2341/)).not.toBeInTheDocument();
  });

  it("reports a lost P2341 even when the item is still a music genre", () => {
    render(
      <CurationReviewList
        items={[
          {
            ...base,
            list: "indigenous_to_exclusions",
            itemId: "Q1",
            reason: "not_in_tree",
            target: null,
            evidence: { hasIndigenousTo: false, instanceOf: [{ id: "Q188451", label: "genre musical" }] },
          },
        ]}
      />,
    );

    expect(screen.getByText(/No more “indigenous to” \(P2341\)\./)).toBeInTheDocument();
    expect(screen.queryByText(/Toujours un genre musical/)).not.toBeInTheDocument();
  });

  it("says an item is still a music genre instead of claiming it lost the type", () => {
    render(
      <CurationReviewList
        items={[
          {
            ...base,
            list: "genre_roots",
            itemId: "Q1",
            reason: "not_in_tree",
            target: null,
            evidence: { instanceOf: [{ id: "Q188451", label: "genre musical" }] },
          },
        ]}
      />,
    );

    expect(
      screen.getByText(
        "Still a music genre on Wikidata: missing from the tree at the last run (recent change or statement rank)",
      ),
    ).toBeInTheDocument();
  });

  it("explains a self-referencing redirect without the conflict-list sentence", () => {
    render(
      <CurationReviewList
        items={[
          {
            ...base,
            key: "Q10",
            column: "parent_item_id",
            list: "global_parent_additions",
            itemId: "Q99",
            reason: "redirect_self_edge",
            target: "Q10",
            evidence: { conflictList: "global_parent_additions" },
          },
        ]}
      />,
    );

    expect(
      screen.getByText("Merged into the item that carries the rule itself (self-referencing rule)."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/déjà présent/)).not.toBeInTheDocument();
  });

  it("names a kept genre without a QID and links nowhere", () => {
    render(
      <CurationReviewList
        items={[
          {
            ...base,
            key: null,
            list: null,
            itemId: "",
            reason: "genre_not_in_graph",
            target: null,
            evidence: { name: "Local genre" },
          },
        ]}
      />,
    );

    expect(screen.getByText("Local genre")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("does not link a local id to Wikidata", () => {
    render(<CurationReviewList items={[{ ...base, list: "a", itemId: "LOCAL:x", reason: "missing", target: null }]} />);

    expect(screen.queryByRole("link", { name: /sur Wikidata/ })).not.toBeInTheDocument();
  });

  it("links the QID to Wikidata and its history in a new tab", () => {
    render(<CurationReviewList items={[{ ...base, list: "a", itemId: "Q7", reason: "missing", target: null }]} />);

    const page = screen.getByRole("link", { name: "Q7 on Wikidata" });
    expect(page).toHaveAttribute("href", "https://www.wikidata.org/wiki/Q7");
    expect(page).toHaveAttribute("target", "_blank");
    expect(page).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByRole("link", { name: "History of Q7 on Wikidata" })).toHaveAttribute(
      "href",
      "https://www.wikidata.org/wiki/Q7?action=history",
    );
  });

  it("shows the dropped rule when the column is not the row's own item", () => {
    render(
      <CurationReviewList
        items={[
          {
            ...base,
            key: "Q10",
            column: "parent_item_id",
            list: "global_parent_additions",
            itemId: "Q99",
            reason: "missing",
            target: null,
          },
          {
            ...base,
            key: "Q11",
            column: "overview_item_id",
            list: "regional_overviews",
            itemId: "Q98",
            reason: "missing",
            target: null,
          },
        ]}
      />,
    );

    expect(screen.getByText(/Parent of/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Q10" })).toBeInTheDocument();
    expect(screen.getByText(/Overview of/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Q11" })).toBeInTheDocument();
  });

  it("explains an invalid rule from its evidence detail and falls back without it", () => {
    render(
      <CurationReviewList
        items={[
          {
            ...base,
            list: "a",
            itemId: "Q1",
            reason: "invalid_rule",
            target: null,
            evidence: { detail: "Racine classée régionale" },
          },
          { ...base, key: "Q2", list: "a", itemId: "Q2", reason: "invalid_rule", target: null, evidence: null },
        ]}
      />,
    );
    expect(screen.getByText("Racine classée régionale")).toBeInTheDocument();
    expect(screen.getByText("The rule contradicts Wikidata: the pipeline ignored it.")).toBeInTheDocument();
  });

  it("explains an ambiguous overview name from its members and falls back without them", () => {
    render(
      <CurationReviewList
        items={[
          {
            ...base,
            list: "a",
            itemId: "Q1",
            reason: "overview_name_ambiguous",
            target: null,
            evidence: { name: "Pop", members: ["Q1", "Q2"] },
          },
          {
            ...base,
            key: "Q2",
            list: "a",
            itemId: "Q2",
            reason: "overview_name_ambiguous",
            target: null,
            evidence: { name: "Pop" },
          },
        ]}
      />,
    );
    expect(
      screen.getByText(
        "The overviews “Pop” (2) share the same name with no distinct qualifier: choose a label in label_overrides.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Several overviews share the same name with no distinct qualifier: choose a label in label_overrides."),
    ).toBeInTheDocument();
  });
});
