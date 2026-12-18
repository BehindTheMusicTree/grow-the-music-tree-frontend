# grow-core

`@behindthemusictree/grow-core` — headless transport, auth, popup state, player and genre-tree data
logic for BehindTheMusicTree React apps. It is a private workspace package consumed from source
(`exports` point at `src/`), so there is no build step and no published package.

## Boundary

`packages/grow-core/scripts/check-headless.mjs` (run by `pnpm --filter @behindthemusictree/grow-core lint`)
fails if any headless source imports `@behindthemusictree/grow-ui` or `@behindthemusictree/ui`.
Styled components belong in `grow-ui`.

## Commands

From the repository root:

- `pnpm --filter @behindthemusictree/grow-core lint` — type check and headless boundary check
- `pnpm --filter @behindthemusictree/grow-core test` — unit and integration tests
