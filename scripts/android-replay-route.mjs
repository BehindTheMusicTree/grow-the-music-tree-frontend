// Decide whether a PR needs the physical Android replays (missing tiles and pinch jank) and the tree's browser tests.
//
// `changes` are `[status, path]` entries as listed by `git diff --no-renames --name-status` from the merge base to
// the head. Only what the playground provably does not build is exempt; everything else, including unknown, empty or
// malformed input, requires the replay. A file in `COMPARED` is exempt only when the caller has verified, from the
// base and head contents, that nothing the playground builds changed (see `sameForPlayground`).
import { execFileSync } from "node:child_process";
import { replayClosure } from "./android-replay-closure.mjs";

export const COMPARED = ["package.json", "pnpm-workspace.yaml", "pnpm-lock.yaml"];

// True only while the playground depends on no other workspace package, which a test enforces.
const EXEMPT_PREFIXES = ["src/", "public/", "e2e/", "docs/", "bruno/", ".agents/", ".githooks/", ".vscode/", ".claude/", "packages/grow-core/", "packages/grow-ui/", "packages/region-map/", "apps/region-map-playground/"];
const EXEMPT_FILES = new Set([
  "LICENSE",
  "packages/genre-tree-view/LICENSE",
  "Dockerfile",
  ".dockerignore",
  ".gitignore",
  ".env",
  ".env.example",
  "next.config.ts",
  "tailwind.config.js",
  "postcss.config.js",
  "components.json",
  "eslint.config.mjs",
  "vitest.config.ts",
  "vitest.setup.ts",
  "playwright.config.ts",
  "playwright.region-map.config.ts",
  "tsconfig.json",
  "renovate.json",
  // The validated phones change which results count, not what renders.
  "browser/android/physical/validated-devices.json",
]);
const EXEMPT_PATTERNS = [
  /^(packages\/genre-tree-view\/)?[^/]+\.md$/,
  /^\.github\/(?!workflows\/android-)/,
  /^scripts\/(?!android-)/,
  // Helpers shared with the replay (browser/gesture-geometry.ts) and browser/android/ stay required.
  /^packages\/genre-tree-view\/src\/(?:.+\/)?__tests__\/.+\.test\.tsx?$/,
  /^browser\/[^/]+\.spec\.ts$/,
];
const TREE_TEST_PREFIXES = ["browser/", "packages/genre-tree-view/src/"];
const TREE_TEST_FILES = new Set([".github/workflows/validate.yml"]);

const required = (reason) => ({ required: true, reason });
const isEntry = (entry) => Array.isArray(entry) && entry.length === 2 && entry.every((part) => typeof part === "string" && part);

/** Parse NUL-separated status/path pairs; null when the stream is malformed. */
export function parse(raw) {
  const tokens = raw.split("\0");
  if (tokens.at(-1) === "") tokens.pop();
  if (tokens.length % 2) return null;
  const entries = [];
  for (let i = 0; i < tokens.length; i += 2) entries.push([tokens[i], tokens[i + 1]]);
  return entries;
}

/** The content of a `COMPARED` file as data. yq sees only PATH: the text may come from an untrusted PR. */
export function parseCompared(path, text) {
  if (path.endsWith(".json")) return JSON.parse(text);
  return JSON.parse(execFileSync("yq", ["-p=yaml", "-o=json", "."], { input: text, encoding: "utf8", env: { PATH: process.env.PATH }, maxBuffer: 64 * 1024 * 1024 }));
}

const pick = (object, keys) => JSON.stringify(keys.map((key) => object[key] ?? null));
const omit = (object, keys) => JSON.stringify(Object.fromEntries(Object.entries(object).filter(([key]) => !keys.includes(key))));

const SAME = {
  "package.json": (base, head) => pick(base, ["packageManager", "engines", "pnpm", "type"]) === pick(head, ["packageManager", "engines", "pnpm", "type"]),
  // The effect of these four is read from the lockfile.
  "pnpm-workspace.yaml": (base, head) => omit(base, ["catalog", "catalogs", "overrides", "peerDependencyRules"]) === omit(head, ["catalog", "catalogs", "overrides", "peerDependencyRules"]),
  "pnpm-lock.yaml": (base, head) => replayClosure(base) === replayClosure(head),
};

/** True when the playground builds the same thing from both parsed versions of a `COMPARED` file. */
export function sameForPlayground(path, base, head) {
  try {
    if (!base || !head || typeof base !== "object" || typeof head !== "object") return false;
    return SAME[path]?.(base, head) ?? false;
  } catch (error) {
    console.error(`sameForPlayground ${path}: ${error.message}`);
    return false;
  }
}

export function classifyAndroidReplay(changes, verified = new Set()) {
  if (!Array.isArray(changes) || changes.length === 0 || !changes.every(isEntry)) return required("empty or malformed diff");
  for (const [status, path] of changes) {
    if (EXEMPT_FILES.has(path) || EXEMPT_PREFIXES.some((p) => path.startsWith(p)) || EXEMPT_PATTERNS.some((re) => re.test(path))) continue;
    if (status === "M" && COMPARED.includes(path) && verified.has(path)) continue;
    return required(`${path} can affect rendering`);
  }
  return { required: false, reason: "no change the playground builds" };
}

/** "full" when the tree's tests can be affected, else "skip". */
export function classifyTreeTests(changes, verified) {
  if (classifyAndroidReplay(changes, verified).required) return "full";
  return changes.some(([, path]) => TREE_TEST_FILES.has(path) || TREE_TEST_PREFIXES.some((p) => path.startsWith(p))) ? "full" : "skip";
}
