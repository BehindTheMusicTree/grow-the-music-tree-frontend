import assert from "node:assert/strict";
import { test } from "node:test";
import { confirmationMode, parseArgs } from "./android-replay-confirm.mjs";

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
