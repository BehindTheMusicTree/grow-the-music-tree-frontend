import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { replayClosure } from "./android-replay-closure.mjs";
import { classifyAndroidReplay, classifyTreeTests, parse, parseCompared, sameForPlayground } from "./android-replay-route.mjs";
import { treeTestsMode } from "./android-tree-tests-route.mjs";

const z = (...t) => t.join("\0") + "\0";
const route = (raw, verified) => classifyAndroidReplay(parse(raw), verified);
const LOCK = "pnpm-lock.yaml";

const PLAYGROUND = "apps/genre-tree-view-playground";
const LIBRARY = "packages/genre-tree-view";
const lock = () => {
  const names = ["d3@7.9.0", "vite@7.3.8", "@vitejs/plugin-react@5.1.1", "@behindthemusictree/ui@0.42.1", "react@19.1.0", "react-dom@19.1.0", "next@16.4.5"];
  const version = (v) => ({ version: v });
  return {
    lockfileVersion: "9.0",
    settings: {},
    importers: {
      [PLAYGROUND]: {
        dependencies: { "@behindthemusictree/genre-tree-view": version(`link:../../${LIBRARY}`) },
        devDependencies: { vite: version("7.3.8"), "@vitejs/plugin-react": version("5.1.1") },
      },
      [LIBRARY]: {
        dependencies: { d3: version("7.9.0") },
        devDependencies: { "@behindthemusictree/ui": version("0.42.1"), react: version("19.1.0"), "react-dom": version("19.1.0") },
      },
    },
    packages: Object.fromEntries(names.map((n) => [n, { resolution: { integrity: `sha512-${n}` } }])),
    snapshots: Object.fromEntries(names.map((n) => [n, {}])),
  };
};
const integrity = (name) => {
  const l = lock();
  l.packages[name].resolution.integrity = "sha512-changed";
  return l;
};

test("a change the playground does not build is exempt", () => {
  for (const path of [
    "src/app/page.tsx",
    "packages/grow-ui/src/index.ts",
    "packages/region-map/src/RegionMapCanvas.tsx",
    "packages/region-map/package.json",
    "apps/region-map-playground/src/App.tsx",
    "playwright.region-map.config.ts",
    "README.md",
    "packages/genre-tree-view/CHANGELOG.md",
    "docs/a.png",
    ".github/workflows/validate.yml",
    "scripts/dev-up.sh",
    "tsconfig.json",
    "browser/android/physical/validated-devices.json",
    "browser/pan-zoom.spec.ts",
    "packages/genre-tree-view/src/__tests__/GenreTreeWheelRadialPopCore.test.tsx",
  ]) {
    assert.equal(route(z("M", path)).required, false, path);
  }
});
test("what the playground builds, the replay tooling and unknown paths require the replay", () => {
  for (const path of [
    "packages/genre-tree-view/src/index.ts",
    "packages/genre-tree-view/src/styles.css",
    "packages/genre-tree-view/src/__tests__/helper.ts",
    "packages/genre-tree-view/package.json",
    "apps/genre-tree-view-playground/src/main.tsx",
    "browser/gesture-geometry.ts",
    "browser/android/pan-zoom.spec.ts",
    "scripts/android-replay-route.mjs",
    ".github/workflows/android-replay-route.yml",
    "tsconfig.grow-core.json",
    ".npmrc",
    ".nvmrc",
    "playwright.android.config.ts",
    LOCK,
    "package.json",
  ]) {
    assert.equal(route(z("M", path)).required, true, path);
  }
});
test("the reason names the first path that can affect rendering", () => {
  assert.deepEqual(route(z("M", "docs/x.md", "A", "foo.bin")), { required: true, reason: "foo.bin can affect rendering" });
});
test("empty, missing or malformed input requires the replay", () => {
  assert.deepEqual(classifyAndroidReplay([]), { required: true, reason: "empty or malformed diff" });
  for (const changes of [null, undefined, parse(z("M")), [["M"]], [["", "README.md"]]]) assert.equal(classifyAndroidReplay(changes).required, true);
});
test("a compared file is exempt only when verified and modified", () => {
  assert.equal(route(z("M", LOCK), new Set([LOCK])).required, false);
  assert.equal(route(z("D", LOCK), new Set([LOCK])).required, true);
  assert.equal(route(z("M", "foo.bin"), new Set(["foo.bin"])).required, true);
});
test("a lockfile change outside the playground closure is exempt", () => {
  const head = integrity("next@16.4.5");
  assert.equal(sameForPlayground(LOCK, lock(), head), true);
  assert.deepEqual(route(z("M", "src/app/page.tsx", "M", LOCK), new Set([LOCK])).required, false);
});
test("a changed integrity inside the closure requires the replay", () => {
  assert.equal(sameForPlayground(LOCK, lock(), integrity("d3@7.9.0")), false);
  assert.equal(sameForPlayground(LOCK, lock(), integrity("react@19.1.0")), false);
  assert.deepEqual(route(z("M", "src/app/page.tsx", "M", LOCK)), { required: true, reason: "pnpm-lock.yaml can affect rendering" });
});
test("a lockfile without the playground importer is never the same", () => {
  const broken = lock();
  delete broken.importers[PLAYGROUND];
  assert.throws(() => replayClosure(broken), /no importer/);
  assert.equal(sameForPlayground(LOCK, broken, lock()), false);
});
test("root manifests compare only what reaches the playground build", () => {
  const pkg = { packageManager: "pnpm@11.5.2", engines: { node: "26" }, scripts: { a: "1" } };
  assert.equal(sameForPlayground("package.json", pkg, { ...pkg, scripts: { a: "2" } }), true);
  assert.equal(sameForPlayground("package.json", pkg, { ...pkg, packageManager: "pnpm@12" }), false);
  assert.equal(sameForPlayground("package.json", pkg, { ...pkg, type: "module" }), false);
  const workspace = parseCompared("pnpm-workspace.yaml", 'packages:\n  - "packages/*"\ncatalog:\n  a: 1\nminimumReleaseAge: 1\n');
  assert.equal(sameForPlayground("pnpm-workspace.yaml", workspace, { ...workspace, catalog: { a: 2 } }), true);
  assert.equal(sameForPlayground("pnpm-workspace.yaml", workspace, { ...workspace, minimumReleaseAge: 2 }), false);
  assert.equal(sameForPlayground("pnpm-workspace.yaml", workspace, undefined), false);
});
test("tree tests run for the tree, its specs and their workflow, and skip otherwise", () => {
  const mode = (path) => classifyTreeTests([["M", path]]);
  assert.equal(mode("src/app/page.tsx"), "skip");
  for (const path of ["browser/pan-zoom.spec.ts", "packages/genre-tree-view/src/__tests__/a.test.ts", ".github/workflows/validate.yml", "playwright.tree.config.ts"]) {
    assert.equal(mode(path), "full", path);
  }
});
test("the tree tests route compares the manifests at both ends and fails to full", () => {
  const texts = { "HEAD^1": '{"packageManager":"pnpm@11","version":"1"}', HEAD: '{"packageManager":"pnpm@11","version":"2"}' };
  const run = (command, ...args) => (command === "diff" ? z("M", "package.json") : texts[args[0].split(":")[0]]);
  assert.equal(treeTestsMode(run), "skip");
  texts.HEAD = '{"packageManager":"pnpm@11","scripts":{"test:tree":"true"}}';
  assert.equal(treeTestsMode(run), "full");
  texts.HEAD = '{"packageManager":"pnpm@11","scripts":{"pretest:tree":"false"}}';
  assert.equal(treeTestsMode(run), "full");
  assert.equal(
    treeTestsMode(() => {
      throw new Error("no git");
    }),
    "full",
  );
});
test("the playground depends on no workspace package but the tree, so the other packages can be exempt", () => {
  const workspaceDeps = (dir) => {
    const manifest = JSON.parse(readFileSync(new URL(`../${dir}/package.json`, import.meta.url)));
    return Object.entries({ ...manifest.dependencies, ...manifest.devDependencies }).filter(([, spec]) => spec.startsWith("workspace:")).map(([name]) => name);
  };
  assert.deepEqual(workspaceDeps(PLAYGROUND), ["@behindthemusictree/genre-tree-view"]);
  assert.deepEqual(workspaceDeps(LIBRARY), []);
});
