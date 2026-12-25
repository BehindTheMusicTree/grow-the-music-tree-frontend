import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

type PackageJson = { exports: Record<string, unknown> };

const readExports = (dir: string) => {
  const manifest = JSON.parse(readFileSync(path.join(root, dir, "package.json"), "utf8")) as PackageJson;
  return manifest.exports;
};

const targetOf = (entry: unknown): string => {
  if (typeof entry === "string") return entry;
  if (entry && typeof entry === "object" && "default" in entry && typeof entry.default === "string") {
    return entry.default;
  }
  throw new Error(`export without a default target: ${JSON.stringify(entry)}`);
};

describe("private kit export contract", () => {
  it("grow-core exposes its headless entry points from source", () => {
    const exports = readExports("packages/grow-core");
    expect(Object.keys(exports)).toEqual([
      ".",
      "./transport",
      "./popup",
      "./track-noun",
      "./player",
      "./genre-tree",
      "./genre-tree/classification-fixture",
      "./genre-tree/testing",
    ]);
    for (const [key, entry] of Object.entries(exports)) {
      const target = targetOf(entry);
      expect(target, key).toMatch(/^\.\/src\/.+\.ts$/);
      expect(existsSync(path.join(root, "packages/grow-core", target)), key).toBe(true);
    }
  });

  it("grow-ui exposes its styled entry points and stylesheet from source", () => {
    const exports = readExports("packages/grow-ui");
    expect(Object.keys(exports)).toEqual([".", "./popup", "./feedback", "./genre-tree", "./genre-tree/styles.css"]);
    for (const [key, entry] of Object.entries(exports)) {
      const target = key.endsWith(".css") ? (entry as string) : targetOf(entry);
      expect(target, key).not.toContain("dist/");
      expect(existsSync(path.join(root, "packages/grow-ui", target)), key).toBe(true);
    }
  });
});
