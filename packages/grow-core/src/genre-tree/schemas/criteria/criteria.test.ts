import { describe, it, expect } from "vitest";

import { CriteriaSimpleSchema } from "./simple";
import { CriteriaDetailedSchema } from "./detailed";
import { CriteriaCreationSchema } from "./creation";
import { CriteriaUpdateSchema } from "./update";

const uuid = "b1e6a1c8-0e3d-4d3d-9d2e-2f6c1a2b3c4d";
const minimumCriteria = { uuid, name: "Rock" };
const track = { uuid, title: "Track", artists: null };

describe("CriteriaSimpleSchema", () => {
  const valid = {
    uuid,
    name: "Rock",
    classificationParents: [],
    classificationRoot: null,
    createdOn: "2024-01-01T00:00:00.000Z",
    summary: "A genre summary",
  };

  it("parses a valid shape with a summary string", () => {
    expect(() => CriteriaSimpleSchema.parse(valid)).not.toThrow();
  });

  it("accepts a null summary", () => {
    expect(() => CriteriaSimpleSchema.parse({ ...valid, summary: null })).not.toThrow();
  });

  it("rejects a shape missing summary", () => {
    const { summary: _summary, ...invalid } = valid;
    expect(() => CriteriaSimpleSchema.parse(invalid)).toThrow();
  });
});

describe("CriteriaDetailedSchema", () => {
  const valid = {
    uuid,
    name: "Rock",
    summary: "A genre summary",
    classificationParents: [],
    ascendants: [],
    descendants: [],
    classificationRoot: minimumCriteria,
    children: [],
    criteriaPlaylist: minimumCriteria,
    tracks: [],
    essentialSongs: [track],
    tracksCount: 3,
    updatedOn: null,
  };

  it("parses a valid shape with essentialSongs", () => {
    expect(() => CriteriaDetailedSchema.parse(valid)).not.toThrow();
  });

  it("rejects a shape missing essentialSongs", () => {
    const { essentialSongs: _essentialSongs, ...invalid } = valid;
    expect(() => CriteriaDetailedSchema.parse(invalid)).toThrow();
  });

  it("rejects an invalid essentialSongs entry", () => {
    expect(() => CriteriaDetailedSchema.parse({ ...valid, essentialSongs: [{ uuid: "not-a-uuid" }] })).toThrow();
  });

  it("accepts a null summary", () => {
    expect(() => CriteriaDetailedSchema.parse({ ...valid, summary: null })).not.toThrow();
  });

  it("rejects a shape missing summary", () => {
    const { summary: _summary, ...invalid } = valid;
    expect(() => CriteriaDetailedSchema.parse(invalid)).toThrow();
  });
});

describe("CriteriaCreationSchema", () => {
  it("trims the name", () => {
    expect(CriteriaCreationSchema.parse({ name: "  Rock ", parent: uuid })).toEqual({ name: "Rock", parent: uuid });
  });

  it.each([
    ["a missing parent", { name: "Rock" }],
    ["a blank name", { name: "   ", parent: uuid }],
    ["a name over 256 characters", { name: "a".repeat(257), parent: uuid }],
  ])("rejects %s", (_case, value) => {
    expect(CriteriaCreationSchema.safeParse(value).success).toBe(false);
  });
});

describe("CriteriaUpdateSchema", () => {
  it("parses a valid shape without essentialSongs", () => {
    expect(() => CriteriaUpdateSchema.parse({ name: "Rock" })).not.toThrow();
  });

  it("parses a valid shape with essentialSongs", () => {
    expect(() => CriteriaUpdateSchema.parse({ essentialSongs: [uuid] })).not.toThrow();
  });

  it("rejects an invalid essentialSongs entry", () => {
    expect(() => CriteriaUpdateSchema.parse({ essentialSongs: ["not-a-uuid"] })).toThrow();
  });

  it("parses a null parent (make root)", () => {
    expect(() => CriteriaUpdateSchema.parse({ parent: null })).not.toThrow();
  });

  it("parses a side and rejects an unknown one", () => {
    expect(() => CriteriaUpdateSchema.parse({ side: "pop" })).not.toThrow();
    expect(() => CriteriaUpdateSchema.parse({ side: "edge" })).toThrow();
  });
});
