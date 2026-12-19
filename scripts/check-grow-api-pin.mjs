import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const GROW_API_PACKAGE = "@behindthemusictree/grow-api";
const DEPENDENCY_FIELDS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];
const STABLE_EXACT = /^\d+\.\d+\.\d+$/;

// Production builds may only consume an exact stable grow API package: a prerelease, a range or a tag
// would let an unreleased contract reach main. Manifests without the dependency pass.
export function findGrowApiPinViolations(manifests) {
  const violations = [];
  for (const { file, pkg } of manifests) {
    for (const field of DEPENDENCY_FIELDS) {
      const spec = pkg[field]?.[GROW_API_PACKAGE];
      if (spec === undefined || STABLE_EXACT.test(spec)) continue;
      violations.push(`${file}: ${field}.${GROW_API_PACKAGE} is "${spec}"; production requires an exact stable version (X.Y.Z)`);
    }
  }
  return violations;
}

async function readManifests(root) {
  const files = ["package.json"];
  const packagesDir = path.join(root, "packages");
  for (const entry of await readdir(packagesDir, { withFileTypes: true })) {
    if (entry.isDirectory()) files.push(path.join("packages", entry.name, "package.json"));
  }
  return Promise.all(
    files.map(async (file) => ({
      file,
      pkg: JSON.parse(await readFile(path.join(root, file), "utf8")),
    })),
  );
}

const isEntrypoint = process.argv[1] === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  const root = process.cwd();
  const violations = findGrowApiPinViolations(await readManifests(root));
  if (violations.length > 0) {
    for (const violation of violations) console.error(`::error::${violation}`);
    process.exit(1);
  }
  console.log(`${GROW_API_PACKAGE}: no prerelease, range or tag pin in production manifests`);
}
