import { describe, expect, it } from "vitest";
import { GenealogySchema } from "@schemas/api/genealogy";
import fixture from "@schemas/api/genealogy.fixture.json";
import {
  HEADER_HEIGHT,
  HEADER_ROW_HEIGHT,
  buildAnchorIndex,
  focusZoom,
  headerHeight,
  showsColumnLabels,
  traditionPosition,
} from "./geometry";

describe("headerHeight", () => {
  it("keeps only the region row while column labels are hidden", () => {
    expect(showsColumnLabels(1)).toBe(false);
    expect(headerHeight(1)).toBe(HEADER_ROW_HEIGHT);
  });

  it("adds the column-label row once columns are wide enough", () => {
    expect(showsColumnLabels(2)).toBe(true);
    expect(headerHeight(2)).toBe(HEADER_HEIGHT);
  });
});

describe("focusZoom", () => {
  it("raises a low zoom to the minimum and centers right of the side panel", () => {
    expect(focusZoom({ x: 100, y: 200 }, 0.5, { width: 1000, height: 700 }, { left: 408 })).toEqual({
      k: 1.5,
      x: 554,
      y: 72,
    });
  });

  it("keeps a higher zoom and centers above the bottom sheet", () => {
    expect(focusZoom({ x: 100, y: 200 }, 2, { width: 390, height: 500 }, { bottom: 240 })).toEqual({
      k: 2,
      x: 17,
      y: -248,
    });
  });
});

describe("traditionPosition", () => {
  const data = GenealogySchema.parse(fixture);
  const anchors = buildAnchorIndex(data);
  const sepolcro = data.traditions.find((tradition) => tradition.wikidataId === "Q105762622")!;

  it("returns null for a tradition without a known place or year", () => {
    expect(traditionPosition(anchors, sepolcro)).toBeNull();
  });

  it("places a tradition that has both", () => {
    const placed = data.traditions.find((tradition) => traditionPosition(anchors, tradition) !== null);
    expect(placed).toBeDefined();
  });
});
