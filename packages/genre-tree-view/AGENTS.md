# Project guidance

`@behindthemusictree/genre-tree-view` is a reusable, presentational React and D3
hierarchy visualization library. Consumers own data fetching, mutations and
popups; the library exposes callback props for those actions. Grow consumes it.

The pnpm workspace contains the published library in `packages/genre-tree-view`
and a Vite playground in `apps/playground`. The playground's
`wheel-radial-pop-core` example uses a canonical genre-tree fixture synchronized
by the pipelines infrastructure.

Read `ARCHITECTURE.md` for renderers, layout modules and the public API. Read
`CONTRIBUTING.md` for branching, validation and releases. Branch from `main` and
open a pull request with a Conventional Commit title. `publish.yml` manages
release-please, release tags and npm Trusted Publishing.

From the repository root, `pnpm dev` starts the playground and a library watch
build; `pnpm build`, `pnpm typecheck` and `pnpm lint` cover the workspace.
`pnpm test` runs library and playground tests; `pnpm coverage` checks the library
coverage thresholds described in `CONTRIBUTING.md`. CI runs build, typecheck, lint
and coverage. See the package scripts and contributing guide for scoped commands.

A PR to `main` that changes anything beyond documentation, skills, release metadata
and the validated-phone list
waits for the required `Android / missing tiles` and `Android / pinch jank` checks: a
replay on a phone validated for each check, connected to the operator's machine
(`CONTRIBUTING.md` § Physical Android replays). You may replay a PR of this repository whose
author is you (the `gh api user` login) and that is not from a fork, or a Dependabot PR of this repository that is not from a fork and that `pnpm android:pr` confirms as a verified dependency bump, after its final review, and again after each new head commit: first run
`pnpm android:pr --check-device`; if it fails, tell the user that no validated
phone is connected (with its message) and do not prepare the replay. Otherwise,
from a dedicated worktree detached at `origin/main` with dependencies installed,
run `pnpm android:pr <PR> --confirm <first 12 characters of the head SHA>`.
Never replay any other PR or a fork, never dispatch `android-replay-publish.yml`
and never write that check yourself. If no validated phone is connected or the
replay is invalid, follow `CONTRIBUTING.md` § Physical Android replays (Retries): retry only
an invalid replay that measured nothing, once its cause is fixed, and at most once more. Otherwise
state in the PR description and in your final report that it needs an Android replay, with
`pnpm android:pr <PR>`.

When reviewing changes, read `.github/skills/code-review/SKILL.md` for
repository-specific correctness checks. When changing a shared layout or tree
helper, verify each renderer that consumes it. Keep architecture documentation current when behavior or exports change.

Graphify can help navigate the code when installed and `graphify-out/` exists;
do not assume it is available in every agent environment.
