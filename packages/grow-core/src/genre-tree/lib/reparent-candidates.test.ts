import { describe, it, expect } from "vitest";
import { getReparentCandidates, getReparentSource } from "./reparent-candidates";
import { buildGenreClassification } from "./classification";
import { classificationEdges, classificationNodes, classificationUuid, type ClassificationKey } from "../classification-fixture";
import { GenreUuidSchema } from "../schemas/ids";

const classification = buildGenreClassification(classificationNodes(), classificationEdges());
const candidatesFor = (key: ClassificationKey) =>
  getReparentCandidates(classification, GenreUuidSchema.parse(classificationUuid(key))).map((node) => node.name);
const sourceFor = (key: ClassificationKey) => getReparentSource(classification, classificationUuid(key));

describe("getReparentCandidates", () => {
  it("excludes the genre, its direct parent, its descendants and regional genres", () => {
    expect(candidatesFor("K")).toEqual(["Mainstream Pop", "World", "France", "Brazil"]);
  });

  it("excludes a descendant reached only through a second parent", () => {
    const names = candidatesFor("R");
    expect(names).not.toContain("Shared child");
    expect(names).toContain("World");
  });
});

describe("getReparentSource", () => {
  it("replaces nothing for a root and the only parent otherwise", () => {
    expect(sourceFor("R")).toEqual({ kind: "root" });
    expect(sourceFor("K")).toEqual({ kind: "parent", uuid: classificationUuid("R") });
  });

  it.each<[string, ClassificationKey]>([
    ["a regional genre", "X"],
    ["a succession child", "Q"],
    ["an unplaced genre", "N"],
  ])("is disabled for %s", (_label, key) => {
    expect(sourceFor(key).kind).toBe("disabled");
  });

  it("is disabled for a global genre with several parents", () => {
    const global = buildGenreClassification(classificationNodes({ X: { treeName: "global" } }), classificationEdges());
    expect(getReparentSource(global, classificationUuid("X"))).toEqual({
      kind: "disabled",
      reason: "A genre with several parents cannot be moved.",
    });
  });
});
