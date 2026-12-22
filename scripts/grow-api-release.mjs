import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

export const GROW_API_PACKAGE = "@behindthemusictree/grow-api";
const PIN_FIELDS = ["dependencies", "devDependencies", "optionalDependencies"];
const STABLE = /^(\d+)\.(\d+)\.(\d+)$/;
const COMMIT = /^[0-9a-f]{40}$/;
const LOCKFILE_ENTRY = /^ {2}'@behindthemusictree\/grow-api@([^'(]+)/gm;

const run = promisify(execFile);

/**
 * @typedef {{ file: string, pkg: any }} Manifest
 * @typedef {{
 *   manifest(version: string): Promise<{ growApi?: { apiVersion?: string }, growApiSource?: string }>,
 *   versions(): Promise<string[]>,
 *   contractMap(version: string): Promise<{ apiVersion?: string, sources?: string[] }>,
 * }} Registry
 */

/** @param {string} left @param {string} right */
function compareStable(left, right) {
  const rightParts = right.split(".").map(Number);
  const difference = left
    .split(".")
    .map(Number)
    .map((part, index) => part - rightParts[index])
    .find((value) => value !== 0);
  return Math.sign(difference ?? 0);
}

/** @param {string} version */
const peerRange = (version) => `>=${version} <${Number(version.split(".")[0]) + 1}.0.0`;

/** @param {Manifest[]} manifests */
function readPins(manifests) {
  return manifests.flatMap(({ file, pkg }) =>
    PIN_FIELDS.filter((field) => pkg[field]?.[GROW_API_PACKAGE] !== undefined).map((field) => ({
      file,
      field,
      spec: String(pkg[field][GROW_API_PACKAGE]),
    })),
  );
}

/** @param {Manifest[]} manifests */
function readSinglePin(manifests) {
  const specs = [...new Set(readPins(manifests).map(({ spec }) => spec))];
  if (specs.length !== 1) {
    throw new Error(
      specs.length === 0
        ? `No ${GROW_API_PACKAGE} pin: nothing to resolve`
        : `${GROW_API_PACKAGE} is pinned to different versions: ${specs.join(", ")}`,
    );
  }
  return specs[0];
}

/**
 * @param {{ manifests: Manifest[], lockfile: string }} input
 * @returns {string[]}
 */
export function findViolations({ manifests, lockfile }) {
  const violations = [];
  const pins = readPins(manifests);
  for (const { file, field, spec } of pins) {
    if (!STABLE.test(spec)) {
      violations.push(`${file}: ${field}.${GROW_API_PACKAGE} is "${spec}"; production requires an exact stable version`);
    }
  }

  const specs = [...new Set(pins.map(({ spec }) => spec))];
  if (specs.length > 1) violations.push(`${GROW_API_PACKAGE} is pinned to different versions: ${specs.join(", ")}`);
  const version = specs.length === 1 && STABLE.test(specs[0]) ? specs[0] : undefined;

  for (const { file, pkg } of manifests) {
    const peer = pkg.peerDependencies?.[GROW_API_PACKAGE];
    if (peer === undefined) continue;
    const valid = version ? peer === peerRange(version) : /^>=\d+\.\d+\.\d+ <\d+\.0\.0$/.test(peer);
    if (!valid) {
      const expected = version ? `"${peerRange(version)}"` : "a stable range";
      violations.push(`${file}: peerDependencies.${GROW_API_PACKAGE} is "${peer}"; expected ${expected}`);
    }
  }

  const locked = [...new Set([...lockfile.matchAll(LOCKFILE_ENTRY)].map((match) => match[1].replace(/:$/, "")))];
  for (const entry of locked) {
    if (version ? entry !== version : !STABLE.test(entry)) {
      violations.push(`pnpm-lock.yaml: contains ${GROW_API_PACKAGE}@${entry}${version ? `, pinned ${version}` : ""}`);
    }
  }
  if (pins.length > 0 && locked.length === 0) violations.push(`pnpm-lock.yaml: no ${GROW_API_PACKAGE} entry`);

  const minVersion = manifests.find(({ file }) => file === "package.json")?.pkg.growApi?.minVersion;
  if (typeof minVersion !== "string" || !STABLE.test(minVersion)) {
    violations.push(`package.json: growApi.minVersion must be an exact stable version, got "${minVersion}"`);
  } else if (version && compareStable(minVersion, version) < 0) {
    violations.push(`package.json: growApi.minVersion ${minVersion} is below the pinned ${version}`);
  }
  return violations;
}

/** @param {{ pin: string, registry: Registry }} input */
export async function resolveStable({ pin, registry }) {
  if (STABLE.test(pin)) return { version: pin, plannedVersion: pin };

  const { growApi, growApiSource: source } = await registry.manifest(pin);
  const plannedVersion = growApi?.apiVersion;
  if (!source || !plannedVersion) {
    throw new Error(`${GROW_API_PACKAGE}@${pin} declares no growApiSource and growApi.apiVersion`);
  }

  const matches = [];
  for (const candidate of (await registry.versions()).filter((entry) => STABLE.test(entry))) {
    const map = await registry.contractMap(candidate);
    if (map.apiVersion !== candidate || !Array.isArray(map.sources)) {
      throw new Error(`Invalid contract map in ${GROW_API_PACKAGE}@${candidate}: cannot rule out an ambiguous release`);
    }
    if (map.sources.includes(source)) matches.push(candidate);
  }

  const commit = `${source.slice(0, 7)}…`;
  if (matches.length === 0) {
    throw new Error(
      `No stable ${GROW_API_PACKAGE} release contains ${commit} (pinned by ${pin}, planned as ${plannedVersion}). ` +
        "Release the API to main with a merge commit, then rerun.",
    );
  }
  if (matches.length > 1) throw new Error(`Ambiguous contract map: ${matches.join(", ")} all contain ${commit}.`);

  const [version] = matches;
  const major = pin.split(".")[0];
  if (version.split(".")[0] !== major) {
    throw new Error(
      `${commit} shipped in ${version}, but the pin targets major ${major}. ` +
        `Adopt a ${version} prerelease on develop first.`,
    );
  }
  return { version, plannedVersion };
}

/** @param {string} root @returns {Promise<Manifest[]>} */
async function readManifests(root) {
  const files = ["package.json"];
  for (const entry of await readdir(path.join(root, "packages"), { withFileTypes: true })) {
    if (entry.isDirectory()) files.push(path.join("packages", entry.name, "package.json"));
  }
  return Promise.all(
    files.map(async (file) => ({ file, pkg: JSON.parse(await readFile(path.join(root, file), "utf8")) })),
  );
}

/** @param {string} root */
const readLockfile = (root) => readFile(path.join(root, "pnpm-lock.yaml"), "utf8");

/**
 * The API commit the installed client was built from.
 * @param {string} root
 */
export async function readContractSource(root) {
  const pin = readSinglePin(await readManifests(root));
  const directory = path.join(root, "node_modules", GROW_API_PACKAGE);
  /** @param {string} file */
  const readInstalled = async (file) => {
    try {
      return JSON.parse(await readFile(path.join(directory, file), "utf8"));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      throw new Error(`${GROW_API_PACKAGE}@${pin}: ${file} is not installed`);
    }
  };

  const manifest = await readInstalled("package.json");
  if (manifest.version !== pin) {
    throw new Error(`${GROW_API_PACKAGE} ${manifest.version} is installed but ${pin} is pinned`);
  }

  // Only prereleases carry growApiSource; a stable release lists its commits oldest first, ending at its tag.
  let source = manifest.growApiSource;
  if (STABLE.test(pin)) {
    const map = await readInstalled("dist/contract-map.json");
    if (map.apiVersion !== pin) throw new Error(`Invalid contract map in ${GROW_API_PACKAGE}@${pin}`);
    source = map.sources?.at(-1);
  }
  if (!COMMIT.test(source ?? "")) throw new Error(`${GROW_API_PACKAGE}@${pin} declares no source commit`);
  return source;
}

/** @param {Manifest[]} manifests @param {string} version */
function applyVersion(manifests, version) {
  for (const { file, pkg } of manifests) {
    for (const field of PIN_FIELDS) {
      if (pkg[field]?.[GROW_API_PACKAGE] !== undefined) pkg[field][GROW_API_PACKAGE] = version;
    }
    if (pkg.peerDependencies?.[GROW_API_PACKAGE] !== undefined) {
      pkg.peerDependencies[GROW_API_PACKAGE] = peerRange(version);
    }
    if (file !== "package.json") continue;
    const current = pkg.growApi?.minVersion;
    if (typeof current !== "string" || !STABLE.test(current)) {
      throw new Error(`package.json: growApi.minVersion must be an exact stable version, got "${current}"`);
    }
    if (compareStable(current, version) < 0) pkg.growApi.minVersion = version;
  }
}

/** @param {{ root: string, registry: Registry, updateLockfile: (root: string) => Promise<unknown> }} input */
export async function prepareRelease({ root, registry, updateLockfile }) {
  const manifests = await readManifests(root);
  const { version, plannedVersion } = await resolveStable({ pin: readSinglePin(manifests), registry });

  const files = [...manifests.map(({ file }) => file), "pnpm-lock.yaml"];
  const snapshot = () => Promise.all(files.map((file) => readFile(path.join(root, file), "utf8")));
  const before = await snapshot();
  applyVersion(manifests, version);
  try {
    for (const [index, { file, pkg }] of manifests.entries()) {
      const content = `${JSON.stringify(pkg, null, 2)}\n`;
      // Rewriting an untouched manifest would only churn its formatting.
      if (JSON.stringify(JSON.parse(before[index])) === JSON.stringify(pkg)) continue;
      await writeFile(path.join(root, file), content);
    }
    await updateLockfile(root);
    const violations = findViolations({ manifests: await readManifests(root), lockfile: await readLockfile(root) });
    if (violations.length > 0) throw new Error(violations.join("\n"));
  } catch (error) {
    await Promise.all(files.map((file, index) => writeFile(path.join(root, file), before[index])));
    throw error;
  }
  const after = await snapshot();
  return { version, plannedVersion, changed: after.some((content, index) => content !== before[index]) };
}

/** @param {string} root @returns {Registry} */
export function createNpmRegistry(root) {
  /** @param {string[]} args */
  const npm = async (...args) => (await run("npm", [...args, "--prefer-online"], { cwd: root })).stdout;
  return {
    async manifest(version) {
      return JSON.parse(await npm("view", `${GROW_API_PACKAGE}@${version}`, "growApi", "growApiSource", "--json"));
    },
    async versions() {
      return [JSON.parse(await npm("view", GROW_API_PACKAGE, "versions", "--json"))].flat();
    },
    async contractMap(version) {
      const directory = await mkdtemp(path.join(os.tmpdir(), "grow-api-map-"));
      try {
        const output = await npm("pack", `${GROW_API_PACKAGE}@${version}`, "--pack-destination", directory, "--silent");
        const tarball = path.join(directory, output.trim());
        const { stdout } = await run("tar", ["-xOf", tarball, "package/dist/contract-map.json"]);
        return JSON.parse(stdout);
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    },
  };
}

// pnpm freezes the lockfile by default when CI is set.
/** @param {string} root */
export const updatePnpmLockfile = (root) =>
  run("pnpm", ["install", "--lockfile-only", "--ignore-scripts", "--no-frozen-lockfile"], { cwd: root });

async function main(command) {
  const root = process.cwd();
  if (command === "source") {
    console.log(await readContractSource(root));
    return;
  }
  if (command === "check") {
    const violations = findViolations({ manifests: await readManifests(root), lockfile: await readLockfile(root) });
    if (violations.length > 0) throw new Error(violations.join("\n"));
    console.log(`${GROW_API_PACKAGE}: stable pins, lockfile and minimum version agree`);
    return;
  }
  const { version, plannedVersion, changed } = await prepareRelease({
    root,
    registry: createNpmRegistry(root),
    updateLockfile: updatePnpmLockfile,
  });
  const planned = plannedVersion === version ? "" : ` (planned ${plannedVersion}, confirmed ${version})`;
  console.log(`${GROW_API_PACKAGE} ${version}${planned}: ${changed ? "files updated" : "already up to date"}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command] = process.argv.slice(2);
  if (command !== "check" && command !== "resolve" && command !== "source") {
    console.error("usage: grow-api-release.mjs check|resolve|source");
    process.exit(2);
  }
  try {
    await main(command);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    for (const line of message.split("\n")) console.error(`::error::${line}`);
    process.exit(1);
  }
}
