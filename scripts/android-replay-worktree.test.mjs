import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { addCandidateWorktree } from "./android-replay-worktree.mjs";

test("checking out a candidate never runs its git hooks", (t) => {
  const root = mkdtempSync(join(tmpdir(), "android-replay-worktree-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const repo = join(root, "repo");
  const env = { PATH: process.env.PATH, HOME: root, GIT_CONFIG_NOSYSTEM: "1" };
  const git = (...args) => execFileSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@t", ...args], { env, encoding: "utf8" }).trim();
  mkdirSync(join(repo, ".githooks"), { recursive: true });
  const marker = join(root, "hook-ran");
  writeFileSync(join(repo, ".githooks", "post-checkout"), `#!/bin/sh\ntouch "${marker}"\n`);
  chmodSync(join(repo, ".githooks", "post-checkout"), 0o755);
  git("init", "--quiet");
  git("add", ".");
  git("commit", "--quiet", "-m", "candidate");
  git("config", "core.hooksPath", ".githooks");

  const dir = join(root, "candidate");
  addCandidateWorktree(dir, git("rev-parse", "HEAD"), { env, cwd: repo });

  assert.ok(existsSync(join(dir, ".githooks", "post-checkout")));
  assert.equal(existsSync(marker), false);
});
