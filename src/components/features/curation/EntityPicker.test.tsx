import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import EntityPicker from "./EntityPicker";

let targets: unknown[] = [];
const rows = [
  { id: "Q1356", name: "Maharashtra", startYear: null, endYear: null },
  { id: "Q18677875", name: "Normandy", startYear: 1600, endYear: 1713 },
  { id: "Q1", name: "Since", startYear: 1713, endYear: null },
  { id: "Q2", name: "Until", startYear: null, endYear: 1713 },
];

vi.mock("@lib/site-urls", () => ({ getGrowBackendBaseUrl: () => "/api" }));
vi.mock("@behindthemusictree/grow-core/transport", () => ({
  useFetchWrapper: () => ({ fetch: vi.fn() }),
  useQueryWithParse: ({ schema }: { schema: { parse: (input: unknown) => unknown } }) => ({ data: schema.parse(targets) }),
}));

describe("EntityPicker", () => {
  beforeEach(() => {
    targets = rows;
  });
  afterEach(cleanup);

  it("rejects a version 1 row", () => {
    targets = [{ id: "Q1356", name: "Maharashtra", kind: "admin_unit", hidden: false }];

    expect(() => render(<EntityPicker label="Entité" value="" onChange={vi.fn()} />)).toThrow();
  });

  it("offers every region with its years and names the selected one", () => {
    render(<EntityPicker label="Entité" value="Q18677875" onChange={vi.fn()} />);

    expect(screen.getByText("Normandy")).toBeInTheDocument();
    expect(document.querySelectorAll("datalist option")).toHaveLength(4);
    const option = (id: string) => document.querySelector(`datalist option[value="${id}"]`)?.textContent;
    expect(option("Q18677875")).toBe("Normandy (1600–1713)");
    expect(option("Q1356")).toBe("Maharashtra");
    expect(option("Q1")).toBe("Since (1713–)");
    expect(option("Q2")).toBe("Until (–1713)");
  });

  it("passes a typed id up, including one the map does not list", () => {
    const onChange = vi.fn();
    render(<EntityPicker label="Entité" value="" onChange={onChange} />);

    fireEvent.change(screen.getByLabelText("Entité"), { target: { value: "stan1295" } });

    expect(onChange).toHaveBeenCalledWith("stan1295");
  });
});
