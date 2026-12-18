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
  it("app-kit exposes its headless entry points from source", () => {
    const exports = readExports("packages/app-kit");
    expect(Object.keys(exports)).toEqual([
      ".",
      "./transport",
      "./auth",
      "./popup",
      "./track-noun",
      "./player",
      "./genre-tree",
      "./genre-tree/testing",
    ]);
    for (const [key, entry] of Object.entries(exports)) {
      const target = targetOf(entry);
      expect(target, key).toMatch(/^\.\/src\/.+\.ts$/);
      expect(existsSync(path.join(root, "packages/app-kit", target)), key).toBe(true);
    }
  });

  it("app-kit-ui exposes its styled entry points and stylesheet from source", () => {
    const exports = readExports("packages/app-kit-ui");
    expect(Object.keys(exports)).toEqual([".", "./popup", "./auth", "./genre-tree", "./genre-tree/styles.css"]);
    for (const [key, entry] of Object.entries(exports)) {
      const target = key.endsWith(".css") ? (entry as string) : targetOf(entry);
      expect(target, key).not.toContain("dist/");
      expect(existsSync(path.join(root, "packages/app-kit-ui", target)), key).toBe(true);
    }
  });
});
