// Decide whether a PR needs the physical Android replays (missing tiles and pinch jank; separate from the desktop routing in ci-route.mjs).
//
// `classifyAndroidReplay(changes, verifiedVersionOnly)` takes the `[status, path]` entries listed as by
// `git diff --no-renames --name-status` from the merge base to the head (the check builds them from the compare API). It never exempts on branch or author
// names. Only a short list of documentation and metadata is exempt; everything else, including unknown, empty,
// malformed or mixed input, requires the test. A package.json is exempt only when the caller has verified, from the
// base and head contents, that the version field is the sole difference (see isVersionOnlyChange).
const DOC_FILES = new Set(["README.md", "ARCHITECTURE.md", "CONTRIBUTING.md", "CHANGELOG.md", "AGENTS.md", "CLAUDE.md", "LICENSE"]);
const DOC_PREFIXES = [".github/skills/", "docs/"];
// The validated phones change which results count, not what renders; the qualification counts go in the entry.
const RELEASE_METADATA = new Set([".release-please-manifest.json", "browser/android/physical/validated-devices.json"]);
// Test-only files that no build, preview or replay imports: unit tests under a package's `__tests__` and the desktop browser
// specs at the top of browser/. Helpers shared with the replay (browser/gesture-geometry.ts) and browser/android/ stay required.
const TEST_ONLY = [/^(packages|apps)\/[^/]+\/src\/(?:.+\/)?__tests__\/.+\.test\.tsx?$/, /^browser\/[^/]+\.spec\.ts$/];
export const VERSIONED_MANIFESTS = new Set(["packages/genre-tree-view/package.json"]);

const required = (reason) => ({ required: true, reason });

export function classifyAndroidReplay(changes, verifiedVersionOnly = new Set()) {
  if (!Array.isArray(changes) || changes.length === 0) return required("empty or malformed diff");
  const verified = verifiedVersionOnly instanceof Set ? verifiedVersionOnly : new Set();
  let versionOnly = false;
  let testOnly = false;
  for (const entry of changes) {
    if (!Array.isArray(entry) || entry.length !== 2) return required("empty or malformed diff");
    const [status, path] = entry;
    if (typeof status !== "string" || !status || typeof path !== "string" || !path) return required("empty or malformed diff");
    if (DOC_FILES.has(path) || RELEASE_METADATA.has(path) || DOC_PREFIXES.some((p) => path.startsWith(p))) continue;
    if (TEST_ONLY.some((re) => re.test(path))) {
      testOnly = true;
      continue;
    }
    if (status === "M" && VERSIONED_MANIFESTS.has(path) && verified.has(path)) {
      versionOnly = true;
      continue;
    }
    return required(`${path} can affect rendering`);
  }
  return {
    required: false,
    reason: versionOnly ? "documentation and verified version-only change" : testOnly ? "documentation and test-only change" : "documentation only",
  };
}

/** True when both JSON texts parse, have a version that changed, and are otherwise identical. */
export function isVersionOnlyChange(baseText, headText) {
  try {
    const base = JSON.parse(baseText);
    const head = JSON.parse(headText);
    if (!base || !head || typeof base !== "object" || typeof head !== "object") return false;
    if (typeof base.version !== "string" || typeof head.version !== "string" || base.version === head.version) return false;
    const { version: _b, ...restBase } = base;
    const { version: _h, ...restHead } = head;
    return JSON.stringify(restBase) === JSON.stringify(restHead);
  } catch {
    return false;
  }
}
