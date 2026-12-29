import { describe, expect, it } from "vitest";
import { curationColumnTitle } from "@lib/curationColumns";

describe("curationColumnTitle", () => {
  it("titles a column of a current list", () => {
    expect(curationColumnTitle("youtube_video_id")).toBe("YouTube video ID");
  });

  it("titles the name column neutrally, as added genres and identity periods share it", () => {
    expect(curationColumnTitle("label")).toBe("Name");
  });

  it("titles a column only older history snapshots carry", () => {
    expect(curationColumnTitle("style_item_id")).toBe("Style");
  });

  it("falls back to the raw name of an unknown column", () => {
    expect(curationColumnTitle("some_new_column")).toBe("some_new_column");
  });
});
