// Prints `mode=full` or `mode=skip` for the tree's CI jobs, from the merge commit of a pull request (HEAD^1 is the
// base tip). Any failure prints `mode=full`.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { COMPARED, classifyTreeTests, parse, parseCompared, sameForPlayground } from "./android-replay-route.mjs";

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

export function treeTestsMode(run = git) {
  try {
    const changes = parse(run("diff", "--no-renames", "-z", "--name-status", "HEAD^1", "HEAD"));
    const verified = new Set();
    for (const [status, path] of changes ?? []) {
      if (status !== "M" || !COMPARED.includes(path)) continue;
      const read = (ref) => parseCompared(path, run("show", `${ref}:${path}`));
      const [base, head] = [read("HEAD^1"), read("HEAD")];
      // The script that runs the tree tests: the phone replays never use it, so their comparison ignores it.
      if (path === "package.json" && base.scripts?.["test:tree"] !== head.scripts?.["test:tree"]) continue;
      if (sameForPlayground(path, base, head)) verified.add(path);
    }
    return classifyTreeTests(changes, verified);
  } catch (error) {
    console.error(`tree-tests route: ${error.message}`);
    return "full";
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`mode=${process.env.GITHUB_EVENT_NAME === "pull_request" ? treeTestsMode() : "full"}`);
