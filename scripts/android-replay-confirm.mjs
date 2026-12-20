import { CHECKS } from "./android-replay-evidence.mjs";

// How `pnpm android:pr` gets the operator's go-ahead to build a PR head on this machine.
//
// Interactive by default: the operator types the head SHA they reviewed. `--confirm <sha>` skips the prompt (for a
// non-interactive shell or an agent replaying its own PR) but only covers a branch of this repository whose PR and
// every commit belong to the account running the replay, or a Dependabot dependency bump whose every commit is
// verified and by Dependabot and whose diff only changes dependency versions. Anyone else's code still needs a person
// at the keyboard. GitHub links unsigned commits to accounts by email, so this keeps out mistakes and casual pushes,
// not forgery.

/** Splits `<PR> [--only <check>] [--no-publish] [--confirm <sha>] | --qualify [--only <check>] | --check-device`; throws on anything else. */
export function parseArgs(argv) {
  const usage = "usage: pnpm android:pr <PR number> [--only <check>] [--no-publish] [--confirm <head SHA>] | pnpm android:pr --qualify [--only <check>] | pnpm android:pr --check-device";
  const options = { pr: undefined, publish: true, qualify: false, checkDevice: false, confirm: undefined, only: undefined };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--qualify") options.qualify = true;
    else if (arg === "--only") {
      options.only = argv[++i];
      if (!Object.hasOwn(CHECKS, options.only)) throw new Error(`${usage}\n--only takes one of: ${Object.keys(CHECKS).join(", ")}`);
    }
    else if (arg === "--check-device") options.checkDevice = true;
    else if (arg === "--no-publish") options.publish = false;
    else if (arg === "--confirm") {
      options.confirm = argv[++i];
      if (options.confirm === undefined) throw new Error(usage);
    } else if (!arg.startsWith("--") && options.pr === undefined) options.pr = arg;
    else throw new Error(usage);
  }
  const standalone = options.qualify || options.checkDevice;
  const invalid = standalone
    ? (options.qualify && options.checkDevice) || options.pr !== undefined || options.confirm !== undefined || (options.checkDevice && !options.publish) || (options.checkDevice && options.only !== undefined)
    : !options.pr || !/^[1-9]\d{0,6}$/.test(options.pr);
  if (invalid) {
    throw new Error(usage);
  }
  return options;
}

// GitHub commits on behalf of the author (e.g. "Update branch"); the author login is still checked.
const GITHUB_COMMITTER = "web-flow";
// Dependabot opens its PRs as the app account and commits as its bot; both are checked, never assumed.
export const DEPENDABOT_AUTHOR = "app/dependabot";
const DEPENDABOT_COMMITTER = "dependabot[bot]";
const DEPENDENCY_SECTIONS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];
// Root and workspace manifests only: a bump of another package.json is not what this check covers.
const MANIFEST = /^(?:(?:apps|packages)\/[^/]+\/)?package\.json$/;
// A registry version or range only: no alias (`npm:`), git, URL, `file:` or `link:` source, which would fetch code elsewhere.
const REGISTRY_VERSION = /^[\^~]?\d+(\.\d+){0,2}(-[0-9A-Za-z.-]+)?$/;

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

/** True when both texts parse as objects and differ only in version strings of dependencies that already exist. */
export function isDependencyOnlyManifestChange(baseText, headText) {
  let base;
  let head;
  try {
    base = JSON.parse(baseText);
    head = JSON.parse(headText);
  } catch {
    return false;
  }
  if (!isObject(base) || !isObject(head)) return false;
  const withoutDependencies = (manifest) => Object.fromEntries(Object.entries(manifest).filter(([key]) => !DEPENDENCY_SECTIONS.includes(key)));
  if (JSON.stringify(withoutDependencies(base)) !== JSON.stringify(withoutDependencies(head))) return false;
  let changed = false;
  for (const section of DEPENDENCY_SECTIONS) {
    const before = base[section] ?? {};
    const after = head[section] ?? {};
    if (!isObject(before) || !isObject(after)) return false;
    const names = Object.keys(before);
    if (names.slice().sort().join("\0") !== Object.keys(after).slice().sort().join("\0")) return false;
    for (const name of names) {
      if (typeof before[name] !== "string" || typeof after[name] !== "string") return false;
      if (before[name] === after[name]) continue;
      if (!REGISTRY_VERSION.test(after[name])) return false;
      changed = true;
    }
  }
  return changed;
}

/**
 * The first reason a PR's diff is not a dependency-version bump, or undefined when it is one. `changes` are
 * `[status, path]` pairs from `git diff --no-renames --name-status`; `manifests` maps each changed package.json to its
 * `base` and `head` texts.
 */
export function dependencyBumpProblem({ changes, manifests }) {
  if (changes.length === 0) return "the diff is empty";
  for (const [status, path] of changes) {
    if (status !== "M") return `${status} ${path}`;
    if (path === "pnpm-lock.yaml") continue;
    if (!MANIFEST.test(path)) return `${path} is not a dependency file`;
    const manifest = manifests.get(path);
    if (!manifest || !isDependencyOnlyManifestChange(manifest.base, manifest.head)) return `${path} changes more than dependency versions`;
  }
  return undefined;
}

/**
 * "confirmed" or "dependabot" when `--confirm` validly covers this head, "ask" when the operator must type it; throws
 * otherwise. `author` and `viewer` are GitHub logins; `crossRepository` is true for a PR from a fork; `commits` are the
 * PR's commits as `{ sha, author, committer, verified }` (null logins when GitHub links no account); `bump` is the PR's
 * diff `{ changes, manifests }`, read only for a Dependabot PR.
 */
export function confirmationMode({ confirm, sha, crossRepository, author, viewer, commits, bump, interactive }) {
  if (confirm === undefined) {
    if (!interactive) {
      throw new Error("confirming the PR head needs an interactive terminal; for your own PR or a Dependabot bump, pass --confirm <first 12 characters of the head SHA>");
    }
    return "ask";
  }
  if (!/^[0-9a-f]{12,40}$/.test(confirm) || !sha.startsWith(confirm)) {
    throw new Error(`--confirm ${confirm} is not the PR head ${sha.slice(0, 12)} (give at least its first 12 characters)`);
  }
  if (crossRepository) throw new Error("--confirm does not cover a PR from a fork: review it and confirm interactively");
  if (author === DEPENDABOT_AUTHOR) return confirmDependabotBump({ sha, commits, bump });
  if (!author || author !== viewer) {
    throw new Error(`--confirm only covers your own PRs (author ${author ?? "unknown"}, replaying as ${viewer}): review it and confirm interactively`);
  }
  assertCommitsEndAtHead(commits, sha);
  const foreign = commits.find((c) => c.author !== viewer || (c.committer !== viewer && c.committer !== GITHUB_COMMITTER));
  if (foreign) {
    throw new Error(`--confirm only covers your own commits (${foreign.sha.slice(0, 12)} by ${foreign.author ?? "an unlinked author"}, committed by ${foreign.committer ?? "an unlinked committer"}): review it and confirm interactively`);
  }
  return "confirmed";
}

// The list must end at the head being built: the API caps a PR at 250 commits and the branch can move between reads.
function assertCommitsEndAtHead(commits, sha) {
  if (commits?.at(-1)?.sha !== sha) throw new Error("--confirm could not list the PR's commits up to its head: review it and confirm interactively");
}

function confirmDependabotBump({ sha, commits, bump }) {
  if (!bump) throw new Error("--confirm could not read the Dependabot diff: review it and confirm interactively");
  assertCommitsEndAtHead(commits, sha);
  const foreign = commits.find((c) => c.author !== DEPENDABOT_COMMITTER || (c.committer !== DEPENDABOT_COMMITTER && c.committer !== GITHUB_COMMITTER) || c.verified !== true);
  if (foreign) {
    throw new Error(`--confirm covers a Dependabot PR only when every commit is verified and by Dependabot (${foreign.sha.slice(0, 12)} by ${foreign.author ?? "an unlinked author"}, committed by ${foreign.committer ?? "an unlinked committer"}, verified ${foreign.verified === true}): review it and confirm interactively`);
  }
  const problem = dependencyBumpProblem(bump);
  if (problem) throw new Error(`--confirm covers a Dependabot PR only when it changes dependency versions and nothing else (${problem}): review it and confirm interactively`);
  return "dependabot";
}
