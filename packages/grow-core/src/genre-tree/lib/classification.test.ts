import { describe, it, expect } from "vitest";
import { buildGenreClassification, expandOccurrences, getDescendantUuids } from "./classification";
import {
  classificationEdges,
  classificationNodes,
  classificationUuid,
  occurrenceOf,
} from "../classification-fixture";

const EXPECTED = [
  occurrenceOf("P"),
  occurrenceOf("R"),
  occurrenceOf("R", "K"),
  occurrenceOf("R", "K", "Q"),
  occurrenceOf("R", "K", "V"),
  occurrenceOf("W"),
  occurrenceOf("W", "F"),
  occurrenceOf("W", "F", "X"),
  occurrenceOf("W", "B"),
  occurrenceOf("W", "B", "X"),
];

const build = (edges = classificationEdges()) => buildGenreClassification(classificationNodes(), edges);

describe("genre classification", () => {
  it("expands every classification path from the declared roots", () => {
    const { all } = expandOccurrences(build());
    expect(all.map((o) => o.id)).toEqual(EXPECTED);
  });

  it("lists both occurrences of a genre with two paths, and places neither a child without a placement edge nor an unaccepted root", () => {
    const classification = build();
    const { idsByGenre } = expandOccurrences(classification);
    expect(idsByGenre.get(classificationUuid("X"))).toEqual([occurrenceOf("W", "F", "X"), occurrenceOf("W", "B", "X")]);
    expect(classification.nodesByUuid.has(classificationUuid("N"))).toBe(false);
    expect(classification.nodesByUuid.has(classificationUuid("U"))).toBe(false);
    expect(classification.links).toHaveLength(7);
  });

  it("does not depend on the order of the edges", () => {
    const { all } = expandOccurrences(build([...classificationEdges()].reverse()));
    expect(all.map((o) => o.id).sort()).toEqual([...EXPECTED].sort());
  });

  it("throws on a cycle", () => {
    const cycle = { parentId: classificationUuid("Q"), childId: classificationUuid("R"), type: "classification" };
    expect(() => build([...classificationEdges(), cycle])).toThrow(/cycle/);
  });

  it("throws on an edge to an unknown genre", () => {
    const dangling = { parentId: classificationUuid("R"), childId: "unknown", type: "classification" };
    expect(() => build([...classificationEdges(), dangling])).toThrow(/unknown genre/);
  });

  it("finds descendants through any path", () => {
    expect(getDescendantUuids(build(), classificationUuid("W"))).toEqual(
      new Set(["F", "B", "X"].map((key) => classificationUuid(key as "F"))),
    );
  });
});
