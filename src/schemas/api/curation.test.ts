import { zCurationColumnSpecKindEnum } from "@behindthemusictree/grow-api";
import { describe, it, expect } from "vitest";
import {
  buildCurationRowSchema,
  CurationEdgesPageSchema,
  CurationHistoryPageSchema,
  CurationReviewEvidenceSchema,
  CurationReviewItemsSchema,
  CurationStatusSchema,
  isEditableCurationList,
  toCurationRow,
} from "./curation";

const list = {
  name: "global_parent_additions",
  keyColumns: ["item_id"],
  columns: ["item_id", "reason", "exclude_other_parents"],
  columnSpecs: [
    { name: "item_id", kind: "item_id" as const, optional: false },
    { name: "reason", kind: "text" as const, optional: false },
    { name: "exclude_other_parents", kind: "bool" as const, optional: false },
  ],
  description: "",
  count: 0,
};

describe("buildCurationRowSchema", () => {
  const schema = buildCurationRowSchema(list);

  it.each(["Q1", "LOCAL:afro-pop"])("accepts item id %s", (itemId) => {
    expect(schema.safeParse({ item_id: itemId, reason: "r", exclude_other_parents: "" }).success).toBe(true);
  });

  it("rejects a malformed item id, a blank column and a non-boolean flag", () => {
    const result = schema.safeParse({ item_id: "X1", reason: " ", exclude_other_parents: "yes" });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join("."))).toEqual([
      "item_id",
      "reason",
      "exclude_other_parents",
    ]);
  });

  it("takes a row with only ids and a reason, since names are resolved rather than typed", () => {
    expect(schema.safeParse({ item_id: "Q1", reason: "r", exclude_other_parents: "" }).success).toBe(true);
  });

  it("lets an optional column stay blank but still checks it when filled", () => {
    const optionalList = {
      ...list,
      columns: ["item_id", "genre_item_id"],
      columnSpecs: [
        { name: "item_id", kind: "item_id" as const, optional: false },
        { name: "genre_item_id", kind: "item_id" as const, optional: true },
      ],
    };
    const optionalSchema = buildCurationRowSchema(optionalList);

    expect(optionalSchema.safeParse({ item_id: "Q1", genre_item_id: "" }).success).toBe(true);
    expect(optionalSchema.safeParse({ item_id: "Q1", genre_item_id: "Q2" }).success).toBe(true);
    expect(optionalSchema.safeParse({ item_id: "Q1", genre_item_id: "nope" }).success).toBe(false);
  });

  it("rejects a tab in a key column", () => {
    const result = schema.safeParse({ item_id: "Q1", reason: "a\tb", exclude_other_parents: "" });
    expect(result.success).toBe(true);
    expect(
      buildCurationRowSchema({ ...list, keyColumns: ["reason"] }).safeParse({
        item_id: "Q1",
        reason: "a\tb",
        exclude_other_parents: "",
      }).success,
    ).toBe(false);
  });
});

describe("buildCurationRowSchema kinds", () => {
  const kindSchema = (kind: "tradition_id" | "qid" | "entity_id" | "int", optional = false) =>
    buildCurationRowSchema({
      ...list,
      keyColumns: [],
      columns: ["value"],
      columnSpecs: [{ name: "value", kind, optional }],
    });

  it.each([
    ["tradition_id", "Q123", true],
    ["tradition_id", "LOCAL:blues", false],
    ["tradition_id", "abcd1234", false],
    ["qid", "Q123", true],
    ["qid", " Q123 ", true],
    ["qid", "Q0", false],
    ["qid", "Q012", false],
    ["qid", "LOCAL:blues", false],
    ["qid", "abcd1234", false],
    ["qid", "Q1@1918", false],
    ["qid", "", false],
    ["entity_id", "abcd1234", true],
    ["entity_id", "Q42", true],
    ["entity_id", "Q33946@1918", true],
    ["entity_id", "Q42@-300", true],
    ["entity_id", "Q42@0", false],
    ["entity_id", "abcd1234@1918", false],
    ["entity_id", "abc1234", false],
    ["entity_id", "LOCAL:blues", false],
    ["int", "1950", true],
    ["int", "-300", true],
    ["int", "19.5", false],
    ["int", "abc", false],
  ] as const)("%s accepts %s: %s", (kind, value, accepted) => {
    expect(kindSchema(kind).safeParse({ value }).success).toBe(accepted);
  });

  it("lets an optional int stay blank but checks it when filled", () => {
    const schema = kindSchema("int", true);

    expect(schema.safeParse({ value: "" }).success).toBe(true);
    expect(schema.safeParse({ value: "-12" }).success).toBe(true);
    expect(schema.safeParse({ value: "x" }).success).toBe(false);
  });

  it("lets an optional qid stay blank but checks it when filled", () => {
    const schema = kindSchema("qid", true);

    expect(schema.safeParse({ value: "" }).success).toBe(true);
    expect(schema.safeParse({ value: "Q142" }).success).toBe(true);
    expect(schema.safeParse({ value: "Q0142" }).success).toBe(false);
  });

  it("requires a non-optional int", () => {
    expect(kindSchema("int").safeParse({ value: "" }).success).toBe(false);
  });
});

describe("buildCurationRowSchema choices", () => {
  const choicesSchema = (optional: boolean) =>
    buildCurationRowSchema({
      ...list,
      keyColumns: [],
      columns: ["operation"],
      columnSpecs: [{ name: "operation", kind: "text", optional, choices: ["replace", "merge"] }],
    });

  it.each([
    [false, "merge", []],
    [false, "", ["Required"]],
    [false, "split", ["Must be one of: replace, merge"]],
    [true, "replace", []],
    [true, "", []],
    [true, "split", ["Must be one of: replace, merge"]],
  ])("optional %s, value %j: errors %j", (optional, operation, messages) => {
    const result = choicesSchema(optional).safeParse({ operation });

    expect(result.error?.issues.map((issue) => issue.message) ?? []).toEqual(messages);
  });
});

describe("isEditableCurationList", () => {
  it.each(zCurationColumnSpecKindEnum.options)("supports the %s kind of the API client", (kind) => {
    const columnSpecs = [{ name: "value", kind, optional: false }];

    expect(isEditableCurationList({ ...list, columns: ["value"], columnSpecs })).toBe(true);
  });
});

describe("toCurationRow", () => {
  it('maps booleans to "true"/"" and fills missing columns', () => {
    expect(toCurationRow(list, { item_id: "Q1", exclude_other_parents: false })).toEqual({
      item_id: "Q1",
      reason: "",
      exclude_other_parents: "",
    });
  });
});

const UUID = "11111111-1111-4111-8111-111111111111";
const NOW = "2026-11-30T10:00:00Z";
const pageOf = (results: unknown[]) => ({
  labels: {},
  overallTotal: results.length,
  next: null,
  previous: null,
  results,
  page: 1,
  pageSize: 100,
  totalPages: 1,
});

describe("CurationEdgesPageSchema", () => {
  const edge = (row: Record<string, unknown>) => ({
    uuid: UUID,
    row: {
      decision_id: null,
      item_id: "Q2",
      relation: "classification",
      target_item_id: "Q1",
      action: "assert",
      reason: "",
      ...row,
    },
    createdOn: NOW,
    updatedOn: null,
  });

  it.each([null, "33333333-3333-4333-8333-333333333333"])("keeps the row snake_case (decision_id %s)", (id) => {
    const parsed = CurationEdgesPageSchema.parse(pageOf([edge({ decision_id: id })]));

    expect(parsed.results[0].row).toEqual(edge({ decision_id: id }).row);
  });

  it("accepts a relation and an action added later", () => {
    const page = pageOf([edge({ relation: "later_relation", action: "later_action" })]);

    expect(CurationEdgesPageSchema.safeParse(page).success).toBe(true);
  });

  it("rejects an edge without a target", () => {
    expect(CurationEdgesPageSchema.safeParse(pageOf([edge({ target_item_id: null })])).success).toBe(false);
  });
});

describe("CurationReviewItemsSchema", () => {
  it("accepts an item without a rule and a reason added later", () => {
    const item = {
      ruleId: null,
      list: null,
      key: null,
      column: "item_id",
      itemId: "Q1",
      reason: "later_reason",
      target: null,
      evidence: null,
      reportedOn: NOW,
    };

    expect(CurationReviewItemsSchema.safeParse([item]).success).toBe(true);
  });

  it("keeps the members of an ambiguous overview name and drops a malformed list", () => {
    expect(CurationReviewEvidenceSchema.parse({ name: "Pop", members: ["Q1", "Q2"] }).members).toEqual(["Q1", "Q2"]);
    expect(CurationReviewEvidenceSchema.parse({ name: "Pop", members: "Q1" }).members).toBeUndefined();
  });
});

describe("CurationHistoryPageSchema", () => {
  it.each(["root_accepted", "later_action"])("accepts the %s action", (action) => {
    const entry = { uuid: UUID, action, actorPseudo: null, oldValue: null, newValue: null, createdOn: NOW, entry: UUID };

    expect(CurationHistoryPageSchema.safeParse(pageOf([entry])).success).toBe(true);
  });
});

describe("CurationStatusSchema", () => {
  it("accepts a status before any applied export", () => {
    expect(CurationStatusSchema.parse({ appliedExportOn: null, pendingCount: 0 }).appliedExportOn).toBeNull();
  });
});
