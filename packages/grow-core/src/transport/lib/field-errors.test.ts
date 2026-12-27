import { describe, it, expect } from "vitest";
import { fieldErrorMessages } from "./field-errors";

describe("fieldErrorMessages", () => {
  it("lists every field's messages", () => {
    const error = Object.assign(new Error("Invalid input"), {
      json: { details: { fieldErrors: { item_id: [{ message: "First", code: "a" }], row: [{ message: "Second" }] } } },
    });

    expect(fieldErrorMessages(error)).toEqual(["First", "Second"]);
  });

  it.each([
    ["no body", new Error("Nope")],
    ["another body", Object.assign(new Error("Nope"), { json: { detail: "Nope" } })],
  ])("is empty for an error with %s", (_name, error) => {
    expect(fieldErrorMessages(error)).toEqual([]);
  });
});
