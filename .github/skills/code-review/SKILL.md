---
name: code-review
description: Guide for reviewing pull requests in this repository. Use this when asked to review a pull request or diff.
---

This repository is `@behindthemusictree/genre-tree-view`, a presentational D3-based tree
visualization component for React (pnpm workspace: `packages/genre-tree-view` is the published
library, `apps/playground` is a Vite app for manual testing). See `AGENTS.md` and `ARCHITECTURE.md`
for the module breakdown and public export surface, and `CONTRIBUTING.md` for the branching model
and contribution conventions.

When reviewing a pull request, check for:

- **Rendering-only boundary**: this package owns rendering only. Data fetching, mutations, and
  popups/dialogs belong to the consumer via callback props (`onPlayPause`, `onAddChild`,
  `onRenameRequest`, `onDeleteRequest`, `onReparentRequest`, `onReparent`, `additionalActions`).
  Flag any change that reaches outside this boundary (e.g. direct API calls, owning dialog state).
- **Shared layout pipeline consistency**: a change to shared layout math (radii, spacing,
  angle conventions) or tree helpers should be checked against every renderer that consumes
  them, not just the one being edited. Consult `ARCHITECTURE.md` and the implementation for
  the applicable rendering paths, including the outline.
- **Radial geometry conventions**: polar-to-cartesian conversions in this codebase follow the CSS
  `rotate()` convention (`x = radius * sin(angle)`, `y = -radius * cos(angle)`). Flag any new radial
  math that silently uses the standard math convention instead.
- **Margin/clearance accounting applied exactly once**: radial spacing constants (e.g. node
  half-width plus outer margin) must be applied in exactly one place in the sizing chain. Watch for
  a margin being both baked into a circle's own radius calculation and re-subtracted per-node
  downstream — that double-application cancels out incorrectly for the tightest-fit case.
- **Test coverage**: use the coverage policy in `CONTRIBUTING.md`: global floors and stricter
  per-file interaction floors in `vitest.config.ts`. Check the affected behavior contracts,
  not just the percentage. A behavioral change should come with updated or new tests in
  `packages/genre-tree-view/src/__tests__/`. If an existing test's expected value encodes the old
  (pre-change) behavior as correct, it should be rewritten, not left passing by coincidence.
- **Physical Android replay**: a rendering change can pass every desktop and emulator suite and
  still drop tiles on a phone (#475) or block commits during a pinch (#465). If `Android / missing tiles`
  or `Android / pinch jank` is waiting, say the PR needs a replay with `pnpm android:pr <PR>` (see `AGENTS.md`
  for when an agent may run it); never treat a pending, missing or stale result as a pass.
- **Changelog**: use a Conventional Commit PR title that describes the user-facing change.
  Release-please generates the entries for `CHANGELOG.md`.
- **Git workflow**: branch from `main` and open a pull request with a Conventional Commit title.
