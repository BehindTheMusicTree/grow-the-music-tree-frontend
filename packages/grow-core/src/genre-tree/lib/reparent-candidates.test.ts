import { describe, it, expect } from "vitest";
import { getReparentCandidates } from "./reparent-candidates";
import type { GenreSelectionNode } from "../useGenreSelection";
import { makeGenreUuid } from "../testing";

const makeNode = (uuid: string, parentUuid: string | null): GenreSelectionNode => ({
  uuid: makeGenreUuid(uuid),
  name: uuid,
  treeName: "global",
  displayParentId: parentUuid ? makeGenreUuid(parentUuid) : null,
  rootId: null,
  classificationRootId: null,
  scene: null,
  isUnacceptedRoot: false,
  tmtId: null,
  side: null,
  isUmbrella: false,
  wikidataId: null,
  viewsCount: 0,
});

describe("getReparentCandidates", () => {
  const nodes = [
    makeNode("root", null),
    makeNode("rock", "root"),
    makeNode("punk", "rock"),
    makeNode("hardcore", "punk"),
    makeNode("jazz", "root"),
  ];

  it("excludes the genre, its current parent and all its descendants", () => {
    expect(getReparentCandidates(nodes, makeGenreUuid("rock")).map((node) => node.uuid)).toEqual([makeGenreUuid("jazz")]);
  });

  it("keeps siblings and ancestors other than the current parent", () => {
    expect(getReparentCandidates(nodes, makeGenreUuid("hardcore")).map((node) => node.uuid)).toEqual([
      makeGenreUuid("root"),
      makeGenreUuid("rock"),
      makeGenreUuid("jazz"),
    ]);
  });

  it("does not loop on a parent cycle", () => {
    const cyclic = [makeNode("a", "b"), makeNode("b", "a"), makeNode("c", null)];
    expect(getReparentCandidates(cyclic, makeGenreUuid("c")).map((node) => node.uuid)).toEqual([
      makeGenreUuid("a"),
      makeGenreUuid("b"),
    ]);
  });
});
