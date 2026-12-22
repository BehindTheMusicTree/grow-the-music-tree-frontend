// Route a PR to the full browser tests and benchmark, or to a skip (#438, BehindTheMusicTree/github-config#85).
//
// Reads `git diff --no-renames -z --name-status` on stdin (a rename lists its old path as a deletion and its new
// path as an addition) and prints `mode=skip` or `mode=full`. Skip only when every path is explicitly known to have
// no effect on the Playwright suites and the CodSpeed benchmark; anything unknown, an empty or malformed diff, or a
// mixed diff runs in full. Add a path here only after checking that the library, the playground, `browser/` and the
// tooling configs do not read it (the package publishes `dist` only).
import { fileURLToPath } from "node:url";

export const SKIP_FILES = new Set([
  "README.md",
  "ARCHITECTURE.md",
  "CONTRIBUTING.md",
  "CHANGELOG.md",
  "AGENTS.md",
  "LICENSE",
  ".release-please-manifest.json",
  "release-please-config.json",
  ".github/release-policy.json",
  ".github/workflows/android-browser.yml",
  ".github/workflows/org-conformance.yml",
  ".github/workflows/pr-title.yml",
  ".github/workflows/publish.yml",
]);
export const SKIP_PREFIXES = [".github/skills/", "docs/"];

export function isSkippable(path) {
  return SKIP_FILES.has(path) || SKIP_PREFIXES.some((p) => path.startsWith(p));
}

/** Parse NUL-separated status/path pairs; null when the stream is malformed. */
export function parse(raw) {
  const tokens = raw.split("\0");
  if (tokens.at(-1) === "") tokens.pop();
  if (tokens.length % 2) return null;
  const entries = [];
  for (let i = 0; i < tokens.length; i += 2) entries.push([tokens[i], tokens[i + 1]]);
  return entries;
}

export function classify(entries) {
  if (!entries || entries.length === 0) return { mode: "full", offending: [] };
  const offending = entries.filter(([, path]) => !isSkippable(path)).map(([, path]) => path);
  return { mode: offending.length ? "full" : "skip", offending };
}

async function main() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const { mode, offending } = classify(parse(Buffer.concat(chunks).toString("utf8")));
  if (mode === "full") console.error(`ci-route: full run (${offending.slice(0, 5).join("; ") || "empty or malformed diff"})`);
  console.log(`mode=${mode}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
