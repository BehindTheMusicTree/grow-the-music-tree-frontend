# app-kit

`@behindthemusictree/app-kit` — headless transport, auth, popup state, player and genre-tree data
logic for BehindTheMusicTree React apps. It is a private workspace package consumed from source
(`exports` point at `src/`), so there is no build step and no published package.

## Boundary

`packages/app-kit/scripts/check-headless.mjs` (run by `pnpm --filter @behindthemusictree/app-kit lint`)
fails if any headless source imports `@behindthemusictree/app-kit-ui` or `@behindthemusictree/ui`.
Styled components belong in `app-kit-ui`.

## Commands

From the repository root:

- `pnpm --filter @behindthemusictree/app-kit lint` — type check and headless boundary check
- `pnpm --filter @behindthemusictree/app-kit test` — unit and integration tests
