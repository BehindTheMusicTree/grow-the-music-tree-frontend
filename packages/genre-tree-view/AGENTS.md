# Project guidance

`@behindthemusictree/genre-tree-view` is a reusable, presentational React and D3
hierarchy visualization library. Consumers own data fetching, mutations and
popups; the library exposes callback props for those actions. Grow consumes it.

It is a private package of the `grow-the-music-tree-frontend` workspace, consumed
as `workspace:*` from its sources: nothing is built or published, and the version
stays `0.0.0`. The playground is `apps/genre-tree-view-playground` and the browser
checks are in `browser/`. The playground's `wheel-radial-pop-core` example uses a
canonical genre-tree fixture.

Read `ARCHITECTURE.md` for renderers, layout modules and the public API. Branching,
pull requests and validation follow the repository's root `AGENTS.md` and
`CONTRIBUTING.md`. Physical Android replays are described in
`docs/genre-tree-view/phone-replays.md`.

From the repository root, `pnpm --filter genre-tree-view-playground dev` starts the
playground; `pnpm --filter @behindthemusictree/genre-tree-view coverage` runs the
library tests with their thresholds (`vitest.config.ts`), and `pnpm test:tree` the
browser checks against the built playground.

A bare `#n` in code of this package written before the import refers to a
`BehindTheMusicTree/genre-tree-view` issue or pull request.

When changing a shared layout or tree
helper, verify each renderer that consumes it. Keep architecture documentation current when behavior or exports change.

Graphify can help navigate the code when installed and `graphify-out/` exists;
do not assume it is available in every agent environment.
