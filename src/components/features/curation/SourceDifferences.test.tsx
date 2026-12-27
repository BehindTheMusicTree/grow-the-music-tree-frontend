import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import type { SourceDifference, SourceDifferencesPage } from "@schemas/api/curation";
import SourceDifferences from "./SourceDifferences";

const pushMock = vi.fn();
let searchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
  usePathname: () => "/admin/curation/source-differences",
  useSearchParams: () => searchParams,
}));

const difference = (values: Partial<SourceDifference>): SourceDifference => ({
  objectId: "Q5777",
  objectLabel: "Extremadura",
  objectKind: "subdivision",
  field: "end_year",
  source: "wikidata",
  sourceValue: null,
  suggestedValue: null,
  referenceValue: "1983",
  valueLabel: null,
  ...values,
});

const page = (values: Partial<SourceDifferencesPage> = {}): SourceDifferencesPage => ({
  report: { reportedOn: "2026-12-27T01:00:00Z", count: 3 },
  overallTotal: 1,
  page: 1,
  pageSize: 50,
  totalPages: 1,
  next: null,
  previous: null,
  results: [difference({})],
  ...values,
});

describe("SourceDifferences", () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    searchParams = new URLSearchParams();
  });

  it("shows the date and count of the last report", () => {
    render(<SourceDifferences differences={page()} />);

    expect(screen.getByText(/Last report:/)).toHaveTextContent("Last report: 27 Dec 2026, 02:00, 3 differences");
  });

  it.each([
    [{ report: null, results: [] }, "No report received yet."],
    [{ report: { reportedOn: "2026-12-27T01:00:00Z", count: 0 }, results: [] }, "No differences in the last report."],
    [{ overallTotal: 0, results: [] }, "No differences match these filters."],
  ])("explains an empty list: %o", (values, message) => {
    render(<SourceDifferences differences={page(values)} field="kind" />);

    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("goes back to page 1 when a filter changes", () => {
    searchParams = new URLSearchParams("source=wikidata&page=3");
    render(<SourceDifferences differences={page()} source="wikidata" />);

    fireEvent.change(screen.getByRole("combobox", { name: "Field" }), { target: { value: "kind" } });

    expect(pushMock).toHaveBeenCalledWith("/admin/curation/source-differences?source=wikidata&field=kind");
  });

  it("offers the filtered source even when the pipeline list does not know it", () => {
    render(<SourceDifferences differences={page({ results: [] })} source="new_source" />);

    expect(screen.getByRole("combobox", { name: "Source" })).toHaveValue("new_source");
  });

  it("shows an open year, and links QIDs but not other identifiers", () => {
    render(
      <SourceDifferences
        differences={page({
          results: [difference({ objectId: "Q183@1871" }), difference({ objectId: "stan1293", source: "glottolog" })],
        })}
      />,
    );

    expect(screen.getByRole("link", { name: "Q183@1871" })).toHaveAttribute(
      "href",
      "https://www.wikidata.org/wiki/Q183",
    );
    expect(screen.queryByRole("link", { name: "stan1293" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("cell", { name: "Open" })).toHaveLength(4);
  });

  it("names the genre of an existence difference next to the source value", () => {
    render(
      <SourceDifferences
        differences={page({
          results: [
            difference({
              field: "existence",
              source: "genre_anchor",
              sourceValue: "Q11399",
              suggestedValue: "present",
              referenceValue: "absent",
              valueLabel: "Rock",
            }),
          ],
        })}
      />,
    );

    const cell = screen.getByRole("cell", { name: /Rock/ });
    expect(within(cell).getByRole("link", { name: "Q11399" })).toBeInTheDocument();
  });
});
