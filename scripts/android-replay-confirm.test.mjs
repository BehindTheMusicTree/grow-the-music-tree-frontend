import assert from "node:assert/strict";
import { test } from "node:test";
import { confirmationMode, dependencyBumpProblem, isDependencyOnlyManifestChange, parseArgs } from "./android-replay-confirm.mjs";

const SHA = "2515cf3073e9a28291e2217e82f6880f979ca640";
const commit = (over = {}) => ({ sha: SHA, author: "op", committer: "op", ...over });
const own = { sha: SHA, crossRepository: false, author: "op", viewer: "op", commits: [commit()], interactive: false };

test("parses a PR with its flags in any order", () => {
  assert.deepEqual(parseArgs(["490"]), { pr: "490", publish: true, qualify: false, checkDevice: false, confirm: undefined, only: undefined });
  assert.deepEqual(parseArgs(["--confirm", "2515cf3073e9", "490", "--no-publish"]), { pr: "490", publish: false, qualify: false, checkDevice: false, confirm: "2515cf3073e9", only: undefined });
  assert.equal(parseArgs(["--qualify"]).qualify, true);
  assert.equal(parseArgs(["--check-device"]).checkDevice, true);
  assert.equal(parseArgs(["490", "--only", "pinch-jank"]).only, "pinch-jank");
  assert.equal(parseArgs(["--qualify", "--only", "missing-tiles"]).only, "missing-tiles");
});

test("rejects malformed arguments", () => {
  for (const argv of [[], ["abc"], ["490", "491"], ["490", "--confirm"], ["490", "--yes"], ["--qualify", "490"], ["--qualify", "--confirm", "2515cf3073e9"],
    ["--check-device", "490"], ["--check-device", "--qualify"], ["--check-device", "--confirm", "2515cf3073e9"], ["--check-device", "--no-publish"],
    ["490", "--only"], ["490", "--only", "unknown"], ["490", "--only", "constructor"], ["--check-device", "--only", "pinch-jank"]]) {
    assert.throws(() => parseArgs(argv), /usage/, argv.join(" "));
  }
});

test("asks in a terminal and refuses a non-interactive run without --confirm", () => {
  assert.equal(confirmationMode({ ...own, interactive: true }), "ask");
  assert.throws(() => confirmationMode(own), /interactive terminal/);
});

test("--confirm covers the operator's own same-repository PR at that head", () => {
  assert.equal(confirmationMode({ ...own, confirm: "2515cf3073e9" }), "confirmed");
  assert.equal(confirmationMode({ ...own, confirm: SHA, interactive: true }), "confirmed");
  assert.equal(confirmationMode({ ...own, confirm: SHA, commits: [commit({ sha: "a".repeat(40) }), commit({ committer: "web-flow" })] }), "confirmed");
});

test("--confirm refuses a PR carrying someone else's or unlinked commits", () => {
  const confirm = "2515cf3073e9";
  assert.throws(() => confirmationMode({ ...own, confirm, commits: [commit(), commit({ author: "mallory" })] }), /your own commits.*mallory/);
  assert.throws(() => confirmationMode({ ...own, confirm, commits: [commit({ committer: "mallory" })] }), /your own commits/);
  assert.throws(() => confirmationMode({ ...own, confirm, commits: [commit({ author: null })] }), /unlinked author/);
  assert.throws(() => confirmationMode({ ...own, confirm, commits: [commit({ author: "web-flow", committer: "web-flow" })] }), /your own commits/);
  assert.throws(() => confirmationMode({ ...own, confirm, commits: [] }), /could not list/);
  assert.throws(() => confirmationMode({ ...own, confirm, commits: [commit({ sha: "a".repeat(40) })] }), /up to its head/);
  assert.throws(() => confirmationMode({ ...own, confirm, commits: [commit(), commit({ sha: "b".repeat(40) })] }), /up to its head/);
});

test("--confirm refuses another head, a short prefix, a fork or someone else's PR", () => {
  assert.throws(() => confirmationMode({ ...own, confirm: "cd610570f4cf" }), /not the PR head/);
  assert.throws(() => confirmationMode({ ...own, confirm: "2515cf3" }), /at least its first 12/);
  assert.throws(() => confirmationMode({ ...own, confirm: "2515CF3073E9" }), /not the PR head/);
  assert.throws(() => confirmationMode({ ...own, confirm: "2515cf3073e9", crossRepository: true }), /fork/);
  assert.throws(() => confirmationMode({ ...own, confirm: "2515cf3073e9", author: "someone" }), /your own PRs/);
  assert.throws(() => confirmationMode({ ...own, confirm: "2515cf3073e9", author: undefined }), /your own PRs/);
});

// A Dependabot bump of vite in the playground, as #522 is opened: one manifest version and the lockfile.
const bump = (head, changes = [["M", "apps/genre-tree-view-playground/package.json"], ["M", "pnpm-lock.yaml"]]) => ({
  changes,
  manifests: new Map([["apps/genre-tree-view-playground/package.json", { base: '{"name":"p","devDependencies":{"vite":"7.3.2"}}', head }]]),
});
const dependabot = (over = {}) => ({
  sha: SHA, crossRepository: false, author: "app/dependabot", viewer: "op", interactive: false, confirm: "2515cf3073e9",
  commits: [{ sha: SHA, author: "dependabot[bot]", committer: "web-flow", verified: true }],
  bump: bump('{"name":"p","devDependencies":{"vite":"8.4.4"}}'),
  ...over,
});

test("isDependencyOnlyManifestChange accepts version-only bumps of existing dependencies", () => {
  const base = '{"name":"p","dependencies":{"a":"1.0.0","b":"2"},"devDependencies":{"c":"3"}}';
  assert.equal(isDependencyOnlyManifestChange(base, '{"name":"p","dependencies":{"a":"1.1.0","b":"2"},"devDependencies":{"c":"3.1"}}'), true);
  assert.equal(isDependencyOnlyManifestChange(base, base), false);
  assert.equal(isDependencyOnlyManifestChange(base, '{"name":"q","dependencies":{"a":"1.1.0","b":"2"},"devDependencies":{"c":"3"}}'), false);
  assert.equal(isDependencyOnlyManifestChange(base, 'not json'), false);
  assert.equal(isDependencyOnlyManifestChange(base, '[]'), false);
  assert.equal(isDependencyOnlyManifestChange(base, '{"name":"p","dependencies":{"a":"1.1.0"},"devDependencies":{"c":"3"}}'), false);
  assert.equal(isDependencyOnlyManifestChange(base, '{"name":"p","dependencies":{"a":{"version":"1.1.0"},"b":"2"},"devDependencies":{"c":"3"}}'), false);
  for (const spec of ["npm:evil@1.0.0", "github:evil/vite", "https://evil.example/vite.tgz", "file:../../x", "link:/tmp/x", "workspace:*", "catalog:"]) {
    assert.equal(isDependencyOnlyManifestChange(base, `{"name":"p","dependencies":{"a":"${spec}","b":"2"},"devDependencies":{"c":"3"}}`), false, spec);
  }
  // An unchanged non-registry value (workspace link) is not a fetch: only the changed version is checked.
  const workspaceBase = '{"name":"p","dependencies":{"@btmt/ui":"workspace:*","a":"1.0.0"}}';
  assert.equal(isDependencyOnlyManifestChange(workspaceBase, '{"name":"p","dependencies":{"@btmt/ui":"workspace:*","a":"1.1.0"}}'), true);
});

test("--confirm covers a verified Dependabot dependency bump at that head", () => {
  assert.equal(confirmationMode(dependabot()), "dependabot");
  assert.equal(confirmationMode(dependabot({ commits: [{ sha: SHA, author: "dependabot[bot]", committer: "dependabot[bot]", verified: true }] })), "dependabot");
});

test("--confirm refuses a Dependabot PR with an unverified or human commit", () => {
  const unverified = [{ sha: SHA, author: "dependabot[bot]", committer: "web-flow", verified: false }];
  assert.throws(() => confirmationMode(dependabot({ commits: unverified })), /verified and by Dependabot/);
  const human = [{ sha: "a".repeat(40), author: "dependabot[bot]", committer: "web-flow", verified: true }, { sha: SHA, author: "Andreas-Garcia", committer: "Andreas-Garcia", verified: true }];
  assert.throws(() => confirmationMode(dependabot({ commits: human })), /Andreas-Garcia/);
  assert.throws(() => confirmationMode(dependabot({ commits: [{ sha: SHA, author: "dependabot[bot]", committer: null, verified: true }] })), /unlinked committer/);
  assert.throws(() => confirmationMode(dependabot({ commits: [{ sha: "a".repeat(40), author: "dependabot[bot]", committer: "web-flow", verified: true }] })), /up to its head/);
});

test("--confirm refuses a Dependabot PR from a fork, without a diff, or with a non-bump diff", () => {
  assert.throws(() => confirmationMode(dependabot({ crossRepository: true })), /fork/);
  assert.throws(() => confirmationMode(dependabot({ bump: undefined })), /could not read the Dependabot diff/);
  for (const changes of [
    [["M", "pnpm-workspace.yaml"]],
    [["M", "scripts/android-replay-pr.mjs"]],
    [["M", ".github/workflows/validate.yml"]],
    [["M", "packages/a/b/package.json"]],
    [["A", "apps/genre-tree-view-playground/package.json"]],
    [["M", "pnpm-lock.yaml"], ["D", "pnpm-lock.yaml"]],
    [],
  ]) {
    assert.throws(() => confirmationMode(dependabot({ bump: { changes, manifests: new Map() } })), /changes dependency versions and nothing else/, JSON.stringify(changes));
  }
});

test("dependencyBumpProblem refuses scripts, new dependencies, non-string versions and missing manifests", () => {
  const base = '{"devDependencies":{"vite":"7.3.2"}}';
  const refused = (head) => dependencyBumpProblem({ changes: [["M", "package.json"]], manifests: new Map([["package.json", { base, head }]]) });
  assert.equal(refused('{"devDependencies":{"vite":"8.4.4"}}'), undefined);
  assert.match(refused('{"devDependencies":{"vite":"8.4.4"},"scripts":{"postinstall":"x"}}'), /changes more than dependency versions/);
  assert.match(refused('{"devDependencies":{"vite":"8.4.4","evil":"1"}}'), /changes more than dependency versions/);
  assert.match(refused('{"devDependencies":{"vite":{"version":"8.4.4"}}}'), /changes more than dependency versions/);
  assert.match(dependencyBumpProblem({ changes: [["M", "package.json"]], manifests: new Map() }), /changes more than dependency versions/);
});
