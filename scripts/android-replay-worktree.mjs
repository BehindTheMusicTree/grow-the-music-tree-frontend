import { execFileSync } from "node:child_process";

/** Checks out a candidate commit without running git hooks: `core.hooksPath` is relative here, so the
 * `post-checkout` that would run on the operator's machine is the candidate's own file. */
export function addCandidateWorktree(dir, sha, { env, cwd } = {}) {
  execFileSync("git", ["-c", "core.hooksPath=/dev/null", "worktree", "add", "--quiet", "--detach", dir, sha], { cwd, env, stdio: "pipe" });
}
