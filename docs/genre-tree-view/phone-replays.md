# Table of content

- [Table of content](#table-of-content)
- [Setup](#setup)
- [Commands](#commands)
- [Branching and releases](#branching-and-releases)
- [Android browser gestures](#android-browser-gestures)

# Setup

```bash
pnpm install
pnpm dev              # builds the library in watch mode + runs apps/playground, in parallel
```

# Commands

Run from repo root unless noted.

```bash
pnpm build            # builds all workspace packages
pnpm typecheck        # tsc --noEmit across all packages
pnpm lint             # eslint across all packages
pnpm test             # vitest run, library and playground packages
pnpm coverage         # vitest run --coverage, library package only
pnpm exec playwright install chromium # once, for browser checks
pnpm test:browser      # Chromium touch/desktop gestures against pnpm build output
```

Scoped to the library only (`packages/genre-tree-view`):

```bash
pnpm --filter @behindthemusictree/genre-tree-view test:watch
pnpm --filter @behindthemusictree/genre-tree-view test -- <pattern>   # single test file/name
```

PRs are validated by `validate.yml` (build, typecheck, lint, coverage and browser gestures). The
`Tests success` job gates the workflow: it passes only when `route`, `build`, `drag-latency` and the organization
`coverage` job (merged Cobertura report: at least 85% lines, 80% branches and the organization's 90% on changed
lines) all succeed. The stricter thresholds below still apply inside `build`.

A PR whose changed files are all listed in `scripts/ci-route.mjs` (root documents, `docs/`, skills, release
metadata and workflows that do not run the suites) skips the Playwright browser tests, `drag-latency` and the
CodSpeed benchmark; the other checks still run. In `validate.yml`, `build` and `drag-latency` still run and pass,
skipping only those steps. Any unlisted path, mixed diff, empty diff or change to `validate.yml`, `bench.yml` or the
script runs everything, as does every push to `main`. List a path only after checking that nothing in the library,
playground, `browser/` or tooling configs reads it.
Browser checks use the compiled playground on the frozen gesture control fixture (`/?fixture=control`, 1,739 rows, `browser/control-fixture.ts`). The World fixture (`/` or `/?fixture=world`, 18,934 rows) is for World measurements only. They assert gesture
behavior; attached Chrome performance counters are diagnostics, not phone timing budgets.
`browser/pinch-jank.spec.ts` guards the phone pinch jank in the `build` (`chromium-touch`) and `drag-latency` (`chromium-gpu`) jobs: no composited layer larger
than the viewport may be re-created during a pinch or its settle (locally: `--project=chromium-touch`).
The pinch frame-latency benchmark is manual (CI runners are too noisy; the RasterTask test guards the cause).
On a machine with a real GPU: `GTV_GPU_TESTS=1 GTV_PINCH_JANK=1 pnpm exec playwright test browser/pinch-raster.spec.ts --project=chromium-gpu`.
Use `PLAYWRIGHT_CHANNEL=chrome pnpm test:browser` to use a locally installed Chrome instead. The coverage gate in
`packages/genre-tree-view/vitest.config.ts` enforces these minimums:

| Scope | Lines / statements | Branches | Functions |
| --- | --- | --- | --- |
| Whole library | 90% | 85% | 90% |
| Each selection, pan/zoom and node-selection module | 95% | 90% | 90% |

The stricter scope names `use-node-info-panel` and `use-pan-zoom` explicitly. Each file must pass independently so coverage in one cannot hide
untested behavior in another. Public export/type declarations and benchmarks remain excluded;
do not exclude executable behavior to make a gate pass. Thresholds do not auto-update.

Coverage is a minimum signal, not an acceptance criterion for correctness. For interaction
changes, reviewers must check regressions for the affected contracts: controlled and
uncontrolled selection, parent acceptance or rejection, panel opening/closing without callback
echoes, interrupted gestures/animations, and silent viewport restoration after layout or size
changes. Geometry changes need assertions about layout invariants in every affected renderer.
Tests should assert observable results rather than internal calls solely to increase coverage.
The browser checks in consuming apps must verify URL and Back/Forward behavior; this library
does not own routing. A passing percentage does not waive an unresolved correctness issue.

# Branching and releases

Branch from `main` and open a pull request back into `main`. Use a Conventional
Commit title, for example `fix(radial): keep labels inside the fitted frame`.
Squash merges use that title as the commit subject, which determines the next
release version and changelog.

On pushes to `main`, `publish.yml` validates release intent using
`.github/release-policy.json`. When a version increases, CI creates an annotated
`vX.Y.Z` tag, verifies the exact tagged commit, and publishes the built package
with npm provenance. It creates the GitHub Release after npm succeeds. On retry,
an existing npm version is accepted only when its SHA-512 integrity matches the
newly packed artifact. Use **Re-run failed jobs** to retry publication.

Release-please reconciles after successful publication and on ordinary pushes.
It opens or updates a release PR with the published package version, root
changelog and release manifest. The PR squash-merges after the required checks
pass. Keep the private workspace root at `0.0.0`. CI owns release tags.

# Android browser gestures

`pnpm test:android` uses Chrome inside one booted Android emulator, through
Playwright's experimental Android API. Install Android SDK platform-tools and an
API 35 x86_64 `google_apis` image, create a Pixel 5 AVD in portrait, then boot it
and run `adb devices`. Exactly one authorized, booted device must be listed.
Chrome 105 or newer must be installed. Non-rooted devices also need Chrome's
“Enable command line on non-rooted devices” flag. Keep the emulator awake.
See [Playwright Android requirements](https://playwright.dev/docs/api/class-android).

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm test:android
```

The runner starts the production preview on 127.0.0.1:4173, installs an ADB reverse
mapping for that port and removes it afterward. Reserve this port. Each test
**clears the selected device's Chrome app data**, launches Chrome, and closes it
on completion. Use a disposable emulator. Missing ADB, ambiguous devices, old or
missing Chrome, and unavailable preview fail explicitly.

Input uses CDP `Input.dispatchTouchEvent`, not native OS input. These are functional
regression tests against the control fixture, not emulator latency or FPS gates;
physical-phone latency needs separate measurements. Desktop and emulated-touch
checks remain in `pnpm test:browser`. Reports, screenshots on failure, traces and
console errors go to `android-report/` and `android-results/`.

`android-browser.yml` supports manual feature-branch runs and daily 03:17 UTC runs
checking out `main`. CI cold-boots API 35 with image-provided Chrome, records Chrome
and SDK image revisions, and retains diagnostics/logcat for 14 days. It does not
update Chrome during tests. This job initially runs manually/nightly. Promotion to
a required PR check needs a separate decision after ten consecutive first-attempt
clean runs, each under 15 minutes.

## Physical Android replays

`pnpm test:android:physical` replays a recorded gesture on a phone connected over
USB, once per check. Each check has its own spec and its own baseline commit, the
affected build the check is validated on:

- `Android / missing tiles` (#475): `browser/android/physical/pinch-missing-tiles.spec.ts`
  replays `recorded-pinch.ts` (a Redmi Note 9 Pro pinch) and counts the missing tiles
  Chrome reports in its trace. Baseline `067dc249`.
- `Android / pinch jank` (#465, #516): `browser/android/physical/pinch-jank.spec.ts`
  replays `recorded-pinch-jank.ts` and fails when a commit blocks the main thread for
  50 ms or more during a pinch. Dropped frames are reported in the check but do not
  fail it. Baseline `ac3cb0f`, where commits block for 126 to 133 ms on the Redmi.

Both checks need Chrome on Android through ADB: iPhones and other browsers do not
expose the trace counters. Connect one phone with ADB authorized, unlock it and open
Chrome in portrait, then run `pnpm build` and `pnpm test:android:physical`. The runner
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

### Validated phones

`browser/android/physical/validated-devices.json` lists, per check, the phones that
reproduce that check's baseline (`baselines`). A phone is validated for a check once
its replays of that baseline all show the failure: a phone that never fails there
would pass every PR and prove nothing. A phone validated for one check is not
validated for the other. Two historical baselines, `067dc249` (missing tiles) and `ac3cb0f` (pinch jank), predate the `fixture=control` marker (#530): qualifying on them skips that one DOM check only, and only when the baseline serves the same fixture blob as `main` (`scripts/android-replay-fixture.mjs`); qualification stops before any replay otherwise. With a phone that is not listed for a check, `pnpm android:pr`
offers to run that qualification; `pnpm android:pr --qualify [--only <check>]` runs it
directly. On success it prints the `checks` entry to add in a PR, with its output in
the description. A pass on the baseline, or a recording that does not replay on that
screen, means the phone cannot be validated for that check.

### `Android / missing tiles` and `Android / pinch jank` on pull requests

Every PR to `main` gets both checks on its head commit, written by a dedicated GitHub
App from `android-replay-route.yml`:

- **Not required** (success) when every changed path is documentation, a skill,
  release metadata, the validated-phone list, unit tests under `__tests__`,
  desktop browser specs at the top of `browser/` (not `browser/android/` nor the
  helpers the replay imports) or a
  `packages/genre-tree-view/package.json` change whose only difference is
  `version` (`scripts/android-replay-route.mjs`). Branch and author names never
  exempt a PR.
- **Waiting for an Android replay** (pending) for anything else, including source,
  CSS, the playground and its fixture, dependencies, build or test configuration,
  workflows, `scripts/`, unknown paths and mixed diffs. Every new head commit waits
  again.

Both checks are required on `main` once they are listed as required checks, so a PR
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
measured a regression is not retried on the same commit. Two consecutive invalid replays
on one commit stop the retries: diagnose the setup before trying again.

To replay a PR, from a clean checkout of `origin/main` with dependencies installed
and a validated phone connected:

```sh
git switch --detach origin/main && pnpm install --frozen-lockfile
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
`web-flow` committer, used by "Update branch", is accepted). A Dependabot PR of this repository is covered too, when every commit is verified and by `dependabot[bot]` (committed by it or by `web-flow`) and its diff only changes the registry version ranges of existing dependencies in root or workspace `package.json` files and `pnpm-lock.yaml`; any other diff needs the typed confirmation. The lockfile is not inspected beyond `pnpm install --frozen-lockfile`: the check relies on the verified Dependabot commits. Any other PR
needs the typed confirmation, and without a terminal the command stops. GitHub links
unsigned commits to accounts by email, so this check stops mistakes, not forgery. It builds that commit once in a
temporary worktree without token variables, runs the trusted `main` specs against
the candidate playground, one Playwright run per check, and dispatches
`android-replay-publish.yml` once per valid check with a whitelisted summary
(`scripts/android-replay-evidence.mjs`). The publisher accepts
only operators listed in the `ANDROID_REPLAY_OPERATORS` repository variable,
re-reads the PR head, recomputes the outcome and ignores an older attempt.
Building a PR runs its install scripts and build configuration on your machine
with your user's access: do not replay a contribution you have not reviewed.

The checks are written by a dedicated GitHub App whose key only `main` can use;
`docs/android-replay-app.md` gives every registration field and the repository
settings. After the first merge that adds `Android / pinch jank`, add it to the
required checks of `main`.
