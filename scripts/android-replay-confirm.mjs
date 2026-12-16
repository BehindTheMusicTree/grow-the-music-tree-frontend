import { CHECKS } from "./android-replay-evidence.mjs";

// How `pnpm android:pr` gets the operator's go-ahead to build a PR head on this machine.
//
// Interactive by default: the operator types the head SHA they reviewed. `--confirm <sha>` skips the prompt (for a
// non-interactive shell or an agent replaying its own PR) but only covers a branch of this repository whose PR and
// every commit belong to the account running the replay; anyone else's code still needs a person at the keyboard.
// GitHub links unsigned commits to accounts by email, so this keeps out mistakes and casual pushes, not forgery.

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

/**
 * "confirmed" when `--confirm` validly covers this head, "ask" when the operator must type it; throws otherwise.
 * `author` and `viewer` are GitHub logins; `crossRepository` is true for a PR from a fork; `commits` are the PR's
 * commits as `{ sha, author, committer }` logins (null when GitHub links no account).
 */
export function confirmationMode({ confirm, sha, crossRepository, author, viewer, commits, interactive }) {
  if (confirm === undefined) {
    if (!interactive) {
      throw new Error("confirming the PR head needs an interactive terminal; for your own PR, pass --confirm <first 12 characters of the head SHA>");
    }
    return "ask";
  }
  if (!/^[0-9a-f]{12,40}$/.test(confirm) || !sha.startsWith(confirm)) {
    throw new Error(`--confirm ${confirm} is not the PR head ${sha.slice(0, 12)} (give at least its first 12 characters)`);
  }
  if (crossRepository) throw new Error("--confirm does not cover a PR from a fork: review it and confirm interactively");
  if (!author || author !== viewer) {
    throw new Error(`--confirm only covers your own PRs (author ${author ?? "unknown"}, replaying as ${viewer}): review it and confirm interactively`);
  }
  // The list must end at the head being built: the API caps a PR at 250 commits and the branch can move between reads.
  if (commits?.at(-1)?.sha !== sha) throw new Error("--confirm could not list the PR's commits up to its head: review it and confirm interactively");
  const foreign = commits.find((c) => c.author !== viewer || (c.committer !== viewer && c.committer !== GITHUB_COMMITTER));
  if (foreign) {
    throw new Error(`--confirm only covers your own commits (${foreign.sha.slice(0, 12)} by ${foreign.author ?? "an unlinked author"}, committed by ${foreign.committer ?? "an unlinked committer"}): review it and confirm interactively`);
  }
  return "confirmed";
}
