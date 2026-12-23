import assert from "node:assert/strict";
import { test } from "node:test";
import { parse } from "./ci-route.mjs";
import { classifyAndroidReplay, isVersionOnlyChange } from "./android-replay-route.mjs";

const z = (...t) => t.join("\0") + "\0";
const route = (raw, verified) => classifyAndroidReplay(parse(raw), verified);
const PKG = "packages/genre-tree-view/package.json";

test("documentation only is not required", () => {
  const r = route(z("M", "README.md", "M", "docs/a.png", "M", ".github/skills/code-review/SKILL.md"));
  assert.equal(r.required, false);
  assert.match(r.reason, /documentation/i);
});
test("source, css, playground, dependencies and build config require the test", () => {
  for (const path of [
    "packages/genre-tree-view/src/index.ts",
    "packages/genre-tree-view/src/radial.css",
    "apps/playground/src/main.tsx",
    "pnpm-lock.yaml",
    "package.json",
    "vite.config.ts",
    "browser/android/physical/pinch-missing-tiles.spec.ts",
    "scripts/android-replay-route.mjs",
    ".github/workflows/android-replay-route.yml",
  ]) {
    assert.equal(route(z("M", path)).required, true, path);
  }
});
test("unknown paths require the test", () => {
  assert.equal(route(z("M", "NOTES.md")).required, true);
});
test("a mixed diff requires the test", () => {
  assert.equal(route(z("M", "README.md", "M", "packages/genre-tree-view/src/index.ts")).required, true);
});
test("empty, missing or malformed input requires the test", () => {
  assert.equal(route("").required, true);
  assert.equal(classifyAndroidReplay(null).required, true);
  assert.equal(classifyAndroidReplay(undefined).required, true);
  assert.equal(route(z("M")).required, true);
  assert.equal(classifyAndroidReplay([["M"]]).required, true);
  assert.equal(classifyAndroidReplay([["", "README.md"]]).required, true);
});
test("a rename from a doc into source requires the test", () => {
  assert.equal(route(z("D", "README.md", "A", "packages/genre-tree-view/src/README.md")).required, true);
});
test("a version-only package.json bump is exempt only when verified", () => {
  const raw = z("M", PKG, "M", "CHANGELOG.md", "M", ".release-please-manifest.json");
  assert.equal(route(raw).required, true);
  assert.equal(route(raw, new Set([PKG])).required, false);
  assert.equal(route(raw, new Set(["other/package.json"])).required, true);
});
test("verification never exempts a non-version file or a non-modification", () => {
  assert.equal(route(z("M", "packages/genre-tree-view/src/index.ts"), new Set(["packages/genre-tree-view/src/index.ts"])).required, true);
  assert.equal(route(z("D", PKG), new Set([PKG])).required, true);
  assert.equal(route(z("A", PKG), new Set([PKG])).required, true);
});
test("branch or author names never exempt", () => {
  const r = classifyAndroidReplay([["M", "packages/genre-tree-view/src/index.ts"]], new Set(), { branch: "release-please--branches--main", author: "app/release-please" });
  assert.equal(r.required, true);
});
test("isVersionOnlyChange compares everything except version", () => {
  const a = JSON.stringify({ name: "x", version: "1.0.0", dependencies: { a: "1" } });
  assert.equal(isVersionOnlyChange(a, JSON.stringify({ name: "x", version: "1.0.1", dependencies: { a: "1" } })), true);
  assert.equal(isVersionOnlyChange(a, JSON.stringify({ name: "x", version: "1.0.1", dependencies: { a: "2" } })), false);
  assert.equal(isVersionOnlyChange(a, JSON.stringify({ name: "x", version: "1.0.1", scripts: { build: "x" } })), false);
  assert.equal(isVersionOnlyChange(a, a), false);
  assert.equal(isVersionOnlyChange(a, "{not json"), false);
  assert.equal(isVersionOnlyChange("", a), false);
  assert.equal(isVersionOnlyChange(a, JSON.stringify({ name: "x", dependencies: { a: "1" } })), false);
});
test("adding a validated phone is not required", () => {
  assert.equal(route(z("M", "browser/android/physical/validated-devices.json")).required, false);
  assert.equal(route(z("M", "browser/android/physical/recorded-pinch.ts")).required, true);
});
test("unit tests and desktop browser specs are exempt, replay helpers and sources are not", () => {
  const r = route(z("M", "packages/genre-tree-view/src/__tests__/GenreTree.test.tsx", "A", "browser/pan-zoom.spec.ts"));
  assert.equal(r.required, false);
  assert.match(r.reason, /test-only/);
  for (const path of ["browser/gesture-geometry.ts", "browser/trace.ts", "browser/android/pan-zoom.spec.ts", "packages/genre-tree-view/src/__tests__/helper.ts", "packages/genre-tree-view/src/index.test.ts"]) {
    assert.equal(route(z("M", path)).required, true, path);
  }
  assert.equal(route(z("M", "browser/pan-zoom.spec.ts", "M", "packages/genre-tree-view/src/index.ts")).required, true);
});
