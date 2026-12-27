import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { zoomIdentity, zoomTransform } from "d3";
import fixture from "@schemas/api/genealogy.fixture.json";
import { GenealogySchema } from "@schemas/api/genealogy";
import GenealogyChart from "./GenealogyChart";
import { anchorPosition, buildAnchorIndex } from "./geometry";

const mocks = vi.hoisted(() => ({ isAdmin: true }));
vi.mock("@hooks/useIsAdmin", () => ({ useIsAdmin: () => mocks.isAdmin }));

const data = GenealogySchema.parse(fixture);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(SVGElement.prototype, "clientWidth");
  Reflect.deleteProperty(SVGElement.prototype, "clientHeight");
  mocks.isAdmin = true;
});

const chartProps = { focus: null, getInset: () => ({}) };

function renderChart(selectedId: string | null = null, onSelect = vi.fn()) {
  const { container } = render(<GenealogyChart {...chartProps} data={data} selectedId={selectedId} onSelect={onSelect} />);
  return { container, onSelect };
}

describe("GenealogyChart", () => {
  it("draws one marker per placed tradition and reports the unplaced ones", () => {
    const { container } = renderChart();

    expect(container.querySelectorAll("[data-tradition]")).toHaveLength(5);
    expect(screen.getByText("1 traditions without a place are not shown")).toBeTruthy();
  });

  it("hides the unplaced count from non-admins", () => {
    mocks.isAdmin = false;
    renderChart();

    expect(screen.queryByText("1 traditions without a place are not shown")).toBeNull();
  });

  it("draws the band fragments, then the lanes, after each other", () => {
    const { container } = renderChart();

    expect(container.querySelectorAll("[data-fragment]")).toHaveLength(data.bands.length);
    expect(container.querySelectorAll("[data-lane]")).toHaveLength(data.columns.flatMap((column) => column.lanes).length);
    const layers = Array.from(container.querySelectorAll("[data-layer]")).map((layer) => layer.getAttribute("data-layer"));
    expect(layers.indexOf("fragments")).toBeLessThan(layers.indexOf("lanes"));
  });

  it("draws successions as connectors and links as arrows or dashed lines", () => {
    const { container } = renderChart();

    expect(container.querySelectorAll("[data-succession]")).toHaveLength(1);
    const lineage = container.querySelector('[data-link="lineage"]');
    const association = container.querySelector('[data-link="association"]');
    expect(lineage?.getAttribute("marker-end")).toMatch(/^url\(#/);
    expect(lineage?.getAttribute("stroke-dasharray")).toBeNull();
    expect(association?.getAttribute("stroke-dasharray")).toBeTruthy();
    expect(association?.getAttribute("marker-end")).toBeNull();
  });

  it("does not draw a link of a kind it does not know", () => {
    const [link] = data.traditionLinks;
    const { container } = render(
      <GenealogyChart
        {...chartProps}
        data={{ ...data, traditionLinks: [...data.traditionLinks, { ...link, kind: "future" }] }}
        selectedId={null}
        onSelect={vi.fn()}
      />,
    );

    expect(container.querySelector('[data-link="future"]')).toBeNull();
    expect(container.querySelectorAll("[data-link]")).toHaveLength(2);
    expect(container.querySelectorAll("[data-tradition]")).toHaveLength(5);
  });

  it("selects a tradition from its marker, with the mouse or the keyboard", () => {
    const { onSelect } = renderChart();
    const tradition = data.traditions.find((entry) => entry.anchorId && entry.start !== null)!;

    fireEvent.click(screen.getByRole("button", { name: tradition.label }));
    fireEvent.keyDown(screen.getByRole("button", { name: tradition.label }), { key: "Enter" });

    expect(onSelect).toHaveBeenCalledTimes(2);
    expect(onSelect).toHaveBeenCalledWith(tradition.wikidataId);
  });

  it("selects a tradition from its label, which shows the pointer and a contrast halo", () => {
    // Labels are laid out against the viewport, which happy-dom reports as empty.
    vi.stubGlobal("ResizeObserver", undefined);
    Object.defineProperty(SVGElement.prototype, "clientWidth", { configurable: true, get: () => 5000 });
    Object.defineProperty(SVGElement.prototype, "clientHeight", { configurable: true, get: () => 5000 });
    const onSelect = vi.fn();
    const first = render(<GenealogyChart {...chartProps} data={data} selectedId={null} onSelect={onSelect} />);
    const placedId = first.container.querySelector("[data-tradition]")!.getAttribute("data-tradition")!;
    first.rerender(<GenealogyChart {...chartProps} data={data} selectedId={placedId} onSelect={onSelect} />);
    const { container } = first;
    const label = container.querySelector<SVGTextElement>("[data-tradition-label]")!;
    expect(label).not.toBeNull();

    fireEvent.click(label);

    expect(onSelect).toHaveBeenCalledWith(label.dataset.traditionLabel);
    expect(label.getAttribute("class")).toContain("cursor-pointer");
    expect(label.getAttribute("stroke")).toBe("#ffffff");
    expect(label.getAttribute("aria-hidden")).toBe("true");
  });

  it("marks the selected tradition as pressed", () => {
    const tradition = data.traditions.find((entry) => entry.anchorId && entry.start !== null)!;
    renderChart(tradition.wikidataId);

    expect(screen.getByRole("button", { name: tradition.label }).getAttribute("aria-pressed")).toBe("true");
  });

  it("offers the same zoom controls as the genre tree", () => {
    renderChart();

    expect(screen.getByRole("button", { name: "Zoom in" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Zoom out" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Fit to frame" })).toBeTruthy();
  });

  it("moves to a picked tradition once it is selected, once per request", () => {
    vi.stubGlobal("ResizeObserver", undefined);
    Object.defineProperty(SVGElement.prototype, "clientWidth", { configurable: true, get: () => 1000 });
    Object.defineProperty(SVGElement.prototype, "clientHeight", { configurable: true, get: () => 700 });
    const getInset = vi.fn(() => ({}));
    const focus = { id: "Q100307135", seq: 1 };
    const element = (selectedId: string | null, request = focus) => (
      <GenealogyChart data={data} selectedId={selectedId} onSelect={vi.fn()} focus={request} getInset={getInset} />
    );
    const { rerender } = render(element(null));
    expect(getInset).not.toHaveBeenCalled();

    rerender(element(focus.id));
    rerender(element(focus.id, { ...focus }));
    expect(getInset).toHaveBeenCalledTimes(1);

    rerender(element(focus.id, { ...focus, seq: 2 }));
    expect(getInset).toHaveBeenCalledTimes(2);
  });

  it("has fitted the chart before moving to a tradition picked while it was loading", () => {
    vi.stubGlobal("ResizeObserver", undefined);
    Object.defineProperty(SVGElement.prototype, "clientWidth", { configurable: true, get: () => 1000 });
    Object.defineProperty(SVGElement.prototype, "clientHeight", { configurable: true, get: () => 700 });
    const transforms: string[] = [];
    const getInset = vi.fn(() => {
      transforms.push(String(zoomTransform(screen.getByRole("img", { name: "Genealogy of music traditions" }))));
      return {};
    });
    render(
      <GenealogyChart data={data} selectedId="Q100307135" onSelect={vi.fn()} focus={{ id: "Q100307135", seq: 1 }} getInset={getInset} />,
    );

    expect(transforms).toHaveLength(1);
    expect(transforms[0]).not.toBe(String(zoomIdentity));
  });

  it("does not move for a tradition without a marker", () => {
    vi.stubGlobal("ResizeObserver", undefined);
    Object.defineProperty(SVGElement.prototype, "clientWidth", { configurable: true, get: () => 1000 });
    Object.defineProperty(SVGElement.prototype, "clientHeight", { configurable: true, get: () => 700 });
    const getInset = vi.fn(() => ({}));
    render(
      <GenealogyChart data={data} selectedId="Q105762622" onSelect={vi.fn()} focus={{ id: "Q105762622", seq: 1 }} getInset={getInset} />,
    );

    expect(getInset).not.toHaveBeenCalled();
  });

  it("shows the label and years of a hovered tradition", () => {
    const { container } = renderChart();
    const tradition = data.traditions.find((entry) => entry.anchorId && entry.start !== null)!;

    fireEvent.mouseMove(container.querySelector(`[data-tradition="${tradition.wikidataId}"]`)!, { clientX: 5, clientY: 5 });

    expect(screen.getByRole("tooltip").textContent).toContain(tradition.label);
  });
});

describe("anchorPosition", () => {
  const index = buildAnchorIndex({
    columns: [{ id: "c", position: 3, regionId: "r", lanes: [{ entityId: "Q1", label: "L", startYear: null, endYear: 1950 }] }],
    regions: [{ id: "r", label: "R", startPosition: 3, endPosition: 3 }],
    bands: [
      { entityId: "Q2", label: "B", fragment: 0, startPosition: 0, endPosition: 1, startYear: null, endYear: 1000 },
      { entityId: "Q2", label: "B", fragment: 1, startPosition: 6, endPosition: 8, startYear: 1001, endYear: 1950 },
    ],
    successions: [],
    traditions: [],
    traditionLinks: [],
  });

  it("uses the lane's column", () => {
    expect(anchorPosition(index, "Q1", 1900)).toBe(3);
  });

  it("picks the band fragment alive at the year, centred on its columns", () => {
    expect(anchorPosition(index, "Q2", 500)).toBe(0.5);
    expect(anchorPosition(index, "Q2", 1500)).toBe(7);
  });

  it("is null for an unknown anchor", () => {
    expect(anchorPosition(index, "Q9", 1500)).toBeNull();
  });
});
