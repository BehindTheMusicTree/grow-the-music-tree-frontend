// Operator command: replay the recorded pinch on a physical Android phone (#475).
//
//   pnpm android:pr <PR> [--only <check>] [--no-publish] [--confirm <head SHA>]   replay a PR head for each check and publish the sanitized results
//   pnpm android:pr --qualify [--only <check>]   check that the connected phone reproduces each check's baseline
//   pnpm android:pr --check-device        exit 0 when a phone validated for every check is connected, 1 with the reason otherwise
// Checks: missing-tiles, pinch-jank (#475, #516).
//
// Runs from a clean checkout of origin/develop, so the test, the evidence validation and the publication are the
// trusted versions; only the playground under test is built from the candidate, in a temporary detached worktree
// without token variables in its environment and with git hooks disabled. The install skips lifecycle scripts, but building runs the PR's build
// config on this machine: review the diff first, and never run an unreviewed contribution here. `--confirm` replaces the typed
// confirmation only for your own same-repository PR or a verified Dependabot dependency bump (android-replay-confirm.mjs).
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { confirmationMode, DEPENDABOT_AUTHOR, parseArgs } from "./android-replay-confirm.mjs";
import { CHECKS, VALIDATED, outcomeOf, parseEnvelope, validatedModels } from "./android-replay-evidence.mjs";
import { CONTROL_FIXTURE_PATH, LEGACY_FIXTURE_PATH, assertLegacyFixtureMatches, isLegacyBaseline, replayEnv } from "./android-replay-fixture.mjs";
import { addCandidateWorktree } from "./android-replay-worktree.mjs";

const REPO = "BehindTheMusicTree/grow-the-music-tree-frontend";
const SENSITIVE = /(^|\/)(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|\.npmrc|\.nvmrc|[^/]*\.config\.[cm]?[jt]s)$|^scripts\/|^browser\/|^patches\/|^\.pnpmfile\.[cm]?js$|^\.github\/|^\.githooks\//;

// The candidate runs on this machine; an interrupted run must still remove its worktree and temporary files.
const cleanups = new Set();
process.on("exit", () => cleanups.forEach((cleanup) => cleanup()));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(130));

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...opts }).trim();
const git = (...args) => run("git", args);
const fail = (message) => {
  throw new Error(message);
};

async function ask(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

function detectModel() {
  try {
    return run("adb", ["-d", "shell", "getprop", "ro.product.model"], { timeout: 10_000 });
  } catch (error) {
    if (error.code === "ENOENT") fail("adb not found; install the Android platform tools");
    let usb = "";
    try {
      usb = run("ioreg", ["-p", "IOUSB", "-w0"]);
    } catch {
      // Not macOS, or no USB registry: report the Android error only.
    }
    if (/iPhone|iPad/.test(usb)) {
      fail("an iPhone is connected: the replay needs Chrome on Android (ADB and Chrome's missing-tiles trace counter), which iOS does not provide");
    }
    fail("no Android phone over USB with ADB authorized (connect exactly one, unlocked, with Chrome open)");
  }
}

// The candidate never sees credentials the operator's shell may export.
function scrubbedEnv() {
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (/TOKEN|SECRET|PASSWORD|_KEY$|^SSH_|^GH_|^GITHUB_|^NPM_CONFIG_/i.test(key)) delete env[key];
  return env;
}

// The legacy layout is only for qualifying a phone on a pinned baseline that predates the move into this repository.
const LAYOUTS = {
  current: {
    steps: [["install", "--frozen-lockfile", "--ignore-scripts", "--filter", "genre-tree-view-playground..."], ["--filter", "genre-tree-view-playground", "build"]],
    dist: "apps/genre-tree-view-playground/dist",
  },
  legacy: { steps: [["install", "--frozen-lockfile"], ["build"]], dist: "apps/playground/dist" },
};

/** Build the playground of `sha` in a temporary worktree and pass its dist to `fn`; always cleans up. */
async function withBuild(sha, fn, { legacy = false } = {}) {
  const layout = legacy ? LAYOUTS.legacy : LAYOUTS.current;
  const dir = mkdtempSync(join(tmpdir(), "android-replay-build-"));
  const cleanup = () => {
    spawnSync("git", ["worktree", "remove", "--force", dir], { stdio: "ignore" });
    rmSync(dir, { recursive: true, force: true });
    spawnSync("git", ["worktree", "prune"], { stdio: "ignore" });
    cleanups.delete(cleanup);
  };
  cleanups.add(cleanup);
  try {
    const env = scrubbedEnv();
    addCandidateWorktree(dir, sha, { env });
    for (const step of layout.steps) {
      if (spawnSync("pnpm", step, { cwd: dir, env, stdio: "inherit" }).status !== 0) fail(`pnpm ${step.join(" ")} failed on ${sha.slice(0, 12)}`);
    }
    const dist = join(dir, layout.dist);
    if (!existsSync(join(dist, "index.html"))) fail(`${sha.slice(0, 12)} did not build the playground`);
    return await fn(dist);
  } finally {
    cleanup();
  }
}

const checksFor = (only) => (only ? [only] : Object.keys(CHECKS));

/** Run one check's trusted spec against `dist`; returns its whitelisted envelope text, or null without a measurement. */
function replay(dist, sha, check, { qualifying = false } = {}) {
  const results = mkdtempSync(join(tmpdir(), "android-replay-evidence-"));
  const cleanup = () => {
    rmSync(results, { recursive: true, force: true });
    cleanups.delete(cleanup);
  };
  cleanups.add(cleanup);
  try {
    const evidence = join(results, "evidence.json");
    const measuredAt = new Date().toISOString();
    const env = replayEnv(process.env, { check, sha, dist, evidence, qualifying });
    const test = spawnSync("pnpm", ["test:android:physical", CHECKS[check].spec], { env, stdio: "inherit" });
    if (!existsSync(evidence)) return null;
    const measurement = JSON.parse(readFileSync(evidence, "utf8"));
    if (measurement.check !== check) fail(`${CHECKS[check].spec} wrote the evidence of check ${String(measurement.check)}`);
    return JSON.stringify({ ...measurement, headSha: sha, measuredAt, exitCode: test.status ?? -1 });
  } finally {
    cleanup();
  }
}

async function qualify(model, checks) {
  for (const check of checks) {
    const { commit, issue, runs } = VALIDATED.baselines[check];
    const { name } = CHECKS[check];
    if (spawnSync("git", ["merge-base", "--is-ancestor", commit, "origin/develop"]).status !== 0) fail(`baseline ${commit} is not on develop`);
    if (isLegacyBaseline(check, commit)) {
      // The legacy baseline must serve the same control data as develop, or its measurement would not be comparable.
      const legacy = git("rev-parse", `${commit}:${LEGACY_FIXTURE_PATH}`);
      const control = git("rev-parse", `origin/develop:${CONTROL_FIXTURE_PATH}`);
      assertLegacyFixtureMatches(commit, legacy, control);
    }
    console.log(`\nQualifying ${model} for ${name}: ${runs} replays of ${commit.slice(0, 12)}, where #${issue} is known to show it.`);
    const values = await withBuild(commit, async (dist) => {
      const found = [];
      for (let i = 1; i <= runs; i++) {
        const text = replay(dist, commit, check, { qualifying: true });
        if (!text) fail(`run ${i} produced no measurement (setup, device or input error)`);
        const envelope = parseEnvelope(text);
        const { outcome, reason } = outcomeOf(envelope, { qualifying: true });
        console.log(`Baseline run ${i}/${runs}: ${outcome} (${reason})`);
        if (outcome === "invalid") fail(`the recorded replay does not run on ${model}: ${reason}`);
        if (outcome !== CHECKS[check].failure) fail(`${model} does not reproduce #${issue} on the baseline for ${name}, so a pass on it would prove nothing; it cannot be validated`);
        found.push(CHECKS[check].baselineValue(envelope));
      }
      return found;
    }, { legacy: isLegacyBaseline(check, commit) });
    const entry = { validated: new Date().toISOString().slice(0, 10), baseline: values };
    console.log(`\n${model} reproduces #${issue} for ${name}. To validate it for this check, add this entry under "checks" of its "devices" entry in`);
    console.log(`browser/android/physical/validated-devices.json in a PR (create the device entry if it is new), with this output in its description:\n`);
    console.log(JSON.stringify({ model, checks: { [check]: entry } }, null, 2));
  }
  console.log("\nOnce merged, run pnpm android:pr <PR> again from the updated develop.");
}

function prCommits(pr) {
  const jq = ".[] | {sha, author: .author.login, committer: .committer.login, verified: .commit.verification.verified}";
  const lines = run("gh", ["api", "--paginate", `repos/${REPO}/pulls/${pr}/commits?per_page=100`, "--jq", jq]);
  return lines ? lines.split("\n").map((line) => JSON.parse(line)) : [];
}

// The PR's diff against its merge base, read only to be checked by confirmationMode for a Dependabot PR.
function dependabotBump(base, sha) {
  const fields = git("diff", "-z", "--no-renames", "--name-status", base, sha).split("\0").filter(Boolean);
  const changes = [];
  for (let i = 0; i < fields.length; i += 2) changes.push([fields[i], fields[i + 1]]);
  const manifests = new Map();
  for (const [status, path] of changes) {
    if (status === "M" && path?.endsWith("package.json")) manifests.set(path, { base: git("show", `${base}:${path}`), head: git("show", `${sha}:${path}`) });
  }
  return { changes, manifests };
}

async function replayPr(pr, publish, confirm, checks) {
  const view = JSON.parse(run("gh", ["pr", "view", pr, "--repo", REPO, "--json", "state,headRefOid,baseRefName,url,isCrossRepository,author"]));
  if (view.state !== "OPEN" || view.baseRefName !== "develop") fail(`PR ${pr} is not open against develop`);
  const sha = view.headRefOid;
  git("fetch", "--quiet", "--no-tags", "origin", `refs/pull/${pr}/head`);
  if (git("rev-parse", "FETCH_HEAD") !== sha) fail("the PR head moved while fetching; run again");

  console.log(`${view.url} @ ${sha}\n${git("diff", "--stat", `origin/develop...${sha}`)}`);
  const sensitive = git("diff", "-z", "--no-renames", "--name-only", `origin/develop...${sha}`).split("\0").filter((f) => SENSITIVE.test(f));
  if (sensitive.length) console.log(`\nRuns on this machine when installed or built, review closely:\n  ${sensitive.join("\n  ")}`);
  const dependabot = confirm !== undefined && view.author?.login === DEPENDABOT_AUTHOR;
  const mode = confirmationMode({
    confirm,
    sha,
    crossRepository: view.isCrossRepository,
    author: view.author?.login,
    viewer: run("gh", ["api", "user", "--jq", ".login"]),
    commits: confirm === undefined ? undefined : prCommits(pr),
    bump: dependabot ? dependabotBump(git("merge-base", "origin/develop", sha), sha) : undefined,
    interactive: Boolean(process.stdin.isTTY),
  });
  if (mode === "confirmed") console.log(`\nConfirmed by --confirm for ${sha.slice(0, 12)}.`);
  else if (mode === "dependabot") console.log(`\nConfirmed by --confirm for ${sha.slice(0, 12)} (verified Dependabot dependency bump).`);
  else if ((await ask(`\nType ${sha.slice(0, 12)} to confirm you reviewed this diff and allow it to build here: `)) !== sha.slice(0, 12)) fail("not confirmed");

  const results = await withBuild(sha, async (dist) => {
    const found = [];
    for (const check of checks) {
      const text = replay(dist, sha, check);
      if (!text) {
        console.log(`\n${CHECKS[check].name}: no measurement (setup, device or input error); nothing published for it`);
        found.push({ check, outcome: "invalid" });
        continue;
      }
      const envelope = parseEnvelope(text);
      const { outcome, reason } = outcomeOf(envelope);
      console.log(`\nAndroid replay of ${sha} on ${envelope.model}, ${CHECKS[check].name}: ${outcome} (${reason}; ${CHECKS[check].describe(envelope)})`);
      found.push({ check, text, outcome });
    }
    return found;
  });
  const publishable = results.filter((r) => r.outcome !== "invalid");
  const invalid = results.filter((r) => r.outcome === "invalid").map((r) => CHECKS[r.check].name);
  if (!publishable.length) fail(`invalid replay (${invalid.join(", ")}); nothing published`);
  if (publish) {
    if (run("gh", ["pr", "view", pr, "--repo", REPO, "--json", "headRefOid", "--jq", ".headRefOid"]) !== sha) fail("the PR head moved during the replay; nothing published");
    for (const { text, check } of publishable) {
      run("gh", ["workflow", "run", "android-replay-publish.yml", "--repo", REPO, "--ref", "develop", "-f", `pr=${pr}`, "-f", `sha=${sha}`, "-f", `evidence=${text}`]);
      console.log(`Publication requested for ${CHECKS[check].name}: gh run list --repo ${REPO} --workflow android-replay-publish.yml --limit 1`);
    }
  }
  if (invalid.length) fail(`invalid replay for ${invalid.join(", ")}; the other checks were ${publish ? "published" : "not published (--no-publish)"}`);
}

async function main() {
  const { pr, publish, qualify: qualifyOnly, checkDevice, confirm, only } = parseArgs(process.argv.slice(2));

  // Lets an agent see whether a replay can run before preparing a trusted checkout; it builds and runs nothing.
  if (checkDevice) {
    const model = detectModel();
    const missing = checksFor().filter((check) => !validatedModels(check).has(model));
    if (missing.length) fail(`${model} is connected but not validated for ${missing.map((check) => CHECKS[check].name).join(", ")} (pnpm android:pr --qualify)`);
    console.log(`${model}: validated phone connected for every check`);
    return;
  }

  git("fetch", "--quiet", "--no-tags", "origin", "develop");
  if (git("rev-parse", "HEAD") !== git("rev-parse", "origin/develop")) fail("run from a checkout of origin/develop (git switch --detach origin/develop)");
  if (git("status", "--porcelain", "--untracked-files=no")) fail("the trusted checkout has local changes");
  if (!existsSync("node_modules/.bin/playwright")) fail("install the trusted checkout first: pnpm install --frozen-lockfile");

  const model = detectModel();
  const checks = checksFor(only);
  if (qualifyOnly) return qualify(model, checks);
  const unvalidated = checks.filter((check) => !validatedModels(check).has(model));
  if (unvalidated.length) {
    const names = unvalidated.map((check) => CHECKS[check].name).join(", ");
    console.log(`${model} is not a validated phone for ${names}: results count only from phones shown to reproduce the baseline.`);
    if (!process.stdin.isTTY) fail(`${model} is not validated for ${names}; qualify it from an interactive terminal (pnpm android:pr --qualify)`);
    if ((await ask("Replay the affected baselines on it now to check? [y/N] ")).toLowerCase() !== "y") fail(`${model} is not validated; nothing run`);
    return qualify(model, unvalidated);
  }
  return replayPr(pr, publish, confirm, checks);
}

await main().catch((error) => {
  console.error(`android-replay-pr: ${error.message}`);
  process.exitCode = 1;
});
