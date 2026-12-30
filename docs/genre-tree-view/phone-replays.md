# Physical Android replays

`pnpm test:android:physical` replays a recorded gesture on a phone connected over
USB, once per check. Each check has its own spec and its own baseline commit, the
affected build the check is validated on:

- `Android / missing tiles` (BehindTheMusicTree/genre-tree-view#475): `browser/android/physical/pinch-missing-tiles.spec.ts`
  replays `recorded-pinch.ts` (a Redmi Note 9 Pro pinch) and counts the missing tiles
  Chrome reports in its trace. It always replays three gestures, each in a fresh tab, and
  tolerates at most one missing tile across the three, on a first render pass only
  (`scripts/android-replay-tiles.mjs`); a larger count, a later pass or a second tile fails.
  Baseline `067dc249`, where the third pass misses 380 tiles. The tolerance covers a count
  Chrome sporadically reports on an unchanged tree (BehindTheMusicTree/grow-the-music-tree-frontend#1120);
  it can hide a real isolated tile.
- `Android / pinch jank` (BehindTheMusicTree/genre-tree-view#465, BehindTheMusicTree/genre-tree-view#516): `browser/android/physical/pinch-jank.spec.ts`
  replays `recorded-pinch-jank.ts` and fails when a commit blocks the main thread for
  50 ms or more during a pinch. Dropped frames are reported in the check but do not
  fail it. Baseline `ac3cb0f`, where commits block for 126 to 133 ms on the Redmi.

Both checks need Chrome on Android through ADB: iPhones and other browsers do not
expose the trace counters. Connect one phone with ADB authorized, unlock it and open
Chrome in portrait, then run `pnpm --filter genre-tree-view-playground build` and `pnpm test:android:physical`. The runner
reserves TCP 4174 for the preview and TCP 9334 for Chrome DevTools. It opens a fresh
playground tab without clearing Chrome data. A replay records the two mappings it adds
in `$TMPDIR/android-replay-tunnels-<serial>.json` and removes them on exit. A killed run
leaves that record: the next replay on the phone removes only the mappings it names, and
refuses a mapping that no replay opened (remove that one manually with `adb reverse --remove`
or `adb forward --remove` once you confirm it is stale).

On its affected baseline, a check's spec is deliberately red: a valid run ends with
that check's failure assertion, not a setup, input, or tracing error. Per-run
attachments are written under `android-physical-results/`. They hold the phone's
serial number and build fingerprint, so never upload them. The emulator and desktop
browser suites do not run these tests.

## Validated phones

`browser/android/physical/validated-devices.json` lists, per check, the phones that
reproduce that check's baseline (`baselines`). A phone is validated for a check once
its replays of that baseline all show the failure: a phone that never fails there
would pass every PR and prove nothing. A phone validated for one check is not
validated for the other. Two historical baselines, `067dc249` (missing tiles) and `ac3cb0f` (pinch jank), predate the `fixture=control` marker (BehindTheMusicTree/genre-tree-view#530): qualifying on them skips that one DOM check only, and only when the baseline serves the same fixture blob as `develop` (`scripts/android-replay-fixture.mjs`); qualification stops before any replay otherwise. With a phone that is not listed for a check, `pnpm android:pr`
offers to run that qualification; `pnpm android:pr --qualify [--only <check>]` runs it
directly. On success it prints the `checks` entry to add in a PR, with its output in
the description. A pass on the baseline, or a recording that does not replay on that
screen, means the phone cannot be validated for that check.

## `Android / missing tiles` and `Android / pinch jank` on pull requests

Every PR to `develop` gets both checks on its head commit, written by a dedicated GitHub
App from `android-replay-route.yml`:

- **Not required** (success) when the playground provably builds nothing that changed
  (`scripts/android-replay-route.mjs`): the Next.js application (`src/`, `public/`, `e2e/`,
  its root configuration), `docs/`, the root and library Markdown files, `packages/grow-*`,
  `.github/` except `workflows/android-*`, `scripts/` except `android-*`, the validated-phone
  list, the library's unit tests under `__tests__` and the desktop browser specs at the top of
  `browser/` (not `browser/android/` nor the helpers the replay imports). The root
  `package.json`, `pnpm-workspace.yaml` and `pnpm-lock.yaml` are exempt only when their base
  and head contents show that the playground resolves and builds the same things. Branch and
  author names never exempt a PR.
- **Waiting for an Android replay** (pending) for anything else, including the library's
  source and CSS, the playground and its fixture, its dependencies, `tsconfig.grow-core.json`,
  `.npmrc`, `.nvmrc`, the replay workflows and scripts, unknown paths and mixed diffs.

A new head commit waits again, unless the measurement of the previous head is carried over:
the push adds to that head (no force-push), what it adds would be **Not required** on its
own, and that head holds a measurement. This covers "Update branch" after unrelated merges.
A success and a failure are both carried, with the original measurement date, so a newer
replay still takes precedence. Any API error leaves the head waiting. Two quick pushes can
cancel the run in between, which breaks the chain and asks for a new replay.

Both checks are required on `develop` once they are listed as required checks, so a PR
that waits cannot merge, auto-merge included, until an operator publishes a replay of
that exact commit, for each check, on a phone validated for that check. A replay that
fails its check turns it red: missing tiles for `Android / missing tiles`, a blocked
commit for `Android / pinch jank`. An invalid replay (no phone, setup error, incomplete
trace, no render passes or frame reports, no zoom-out, phone not validated) publishes
nothing for that check. An agent may replay only its own PR or a Dependabot dependency bump, under the conditions in
`AGENTS.md`; otherwise it says in the PR description and in its report that the PR
waits for a replay.

Retries: an invalid replay that measured nothing (no phone, locked phone, lost focus,
ADB error, a viewport or setup failure before any measurement) may be retried on the same
commit once its cause is fixed, at most once more. Keep each attempt's log. A replay that
measured a regression is not retried on the same commit; that includes an interrupted
missing-tiles batch whose printed gestures already exceed its budget. Two consecutive invalid replays
on one commit stop the retries: diagnose the setup before trying again.

To replay a PR, from a clean checkout of `origin/develop` with dependencies installed
and a validated phone connected:

```sh
git switch --detach origin/develop && pnpm install --frozen-lockfile
pnpm android:pr <PR>          # both checks; add --only <check> for one, --no-publish to measure only
```

`pnpm android:pr --check-device` only checks the phone: it exits 0 when a phone
validated for every check is connected and 1 with the reason otherwise, and builds
nothing.

The command shows the diff and the files that run during install or build, and
asks you to type the head commit after review. `--confirm <SHA>` (at least its first
12 characters) replaces the prompt, for a shell without a terminal or an agent replaying
its own PR, but only for a branch of this repository whose PR and commits (author
and committer) all belong to the GitHub account running the replay (GitHub's own
`web-flow` committer, used by "Update branch", is accepted). A Dependabot PR of this repository is covered too, when every commit is verified and by `dependabot[bot]` (committed by it or by `web-flow`) and its diff only changes the registry version ranges of existing dependencies in root or workspace `package.json` files and `pnpm-lock.yaml`; any other diff, a `pnpm-workspace.yaml` change included, needs the typed confirmation. The lockfile is not inspected beyond `pnpm install --frozen-lockfile`: the check relies on the verified Dependabot commits. Any other PR
needs the typed confirmation, and without a terminal the command stops. GitHub links
unsigned commits to accounts by email, so this check stops mistakes, not forgery. It builds that commit once in a
temporary worktree without token variables and with git hooks disabled, installing without lifecycle scripts, runs the trusted `develop` specs against
the candidate playground, one Playwright run per check, and dispatches
`android-replay-publish.yml` once per valid check with a whitelisted summary
(`scripts/android-replay-evidence.mjs`). The publisher accepts
only operators listed in the `ANDROID_REPLAY_OPERATORS` repository variable,
re-reads the PR head, recomputes the outcome and ignores an older attempt.
Building a PR runs its build configuration and dependencies on your machine
with your user's access: do not replay a contribution you have not reviewed.

The checks are written by a dedicated GitHub App whose key only `develop` can use;
`android-replay-app.md` gives every registration field and the repository
settings.
