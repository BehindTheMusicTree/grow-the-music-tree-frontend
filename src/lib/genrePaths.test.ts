import { describe, expect, it } from "vitest";
import { buildGenreClassification } from "@behindthemusictree/grow-core/genre-tree";
import {
  classificationEdges,
  classificationNodes,
  classificationUuid,
  occurrenceOf,
} from "@behindthemusictree/grow-core/genre-tree/classification-fixture";

import { isGenrePath, pathEndsAt, zoomForLayout } from "./genrePaths";

const classification = buildGenreClassification(classificationNodes(), classificationEdges());
const X = classificationUuid("X");

describe("pathEndsAt", () => {
  it("compares the last uuid of the path", () => {
    expect(pathEndsAt(occurrenceOf("W", "F", "X"), X)).toBe(true);
    expect(pathEndsAt(occurrenceOf("W", "F", "X"), classificationUuid("F"))).toBe(false);
    expect(pathEndsAt(occurrenceOf("W", "F", "X"), null)).toBe(false);
  });
});

describe("isGenrePath", () => {
  it.each([
    ["W", "F", "X"],
    ["W", "B", "X"],
  ] as const)("accepts the placement %s %s %s", (...keys) => {
    expect(isGenrePath(classification, occurrenceOf(...keys), X)).toBe(true);
  });

  it.each([
    ["does not start at a root", occurrenceOf("F", "X")],
    ["skips a parent", occurrenceOf("W", "X")],
    ["follows an expression edge", occurrenceOf("R", "X")],
    ["follows no edge", occurrenceOf("R", "F", "X")],
    ["starts at an unaccepted root", occurrenceOf("U", "V")],
  ])("rejects a path that %s", (_, path) => {
    expect(isGenrePath(classification, path, path.split(".").at(-1)!)).toBe(false);
  });

  it("rejects a valid path to another genre", () => {
    expect(isGenrePath(classification, occurrenceOf("W", "F", "X"), classificationUuid("F"))).toBe(false);
  });
});

describe("zoomForLayout", () => {
  it("names the genre by uuid in the merged layout", () => {
    expect(zoomForLayout(classification, occurrenceOf("W", "F", "X"), "merged")).toBe(X);
  });

  it("names a genre with one place by its occurrence in the duplicates layout", () => {
    expect(zoomForLayout(classification, classificationUuid("F"), "duplicates")).toBe(occurrenceOf("W", "F"));
  });

  it("gives no zoom for a genre with several places in the duplicates layout", () => {
    expect(zoomForLayout(classification, X, "duplicates")).toBeNull();
  });
});
