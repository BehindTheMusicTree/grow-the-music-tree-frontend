# Architecture

Internal, code-level walkthrough of how this app is put together and why. For what the app does,
how to build/run/deploy it, and repo conventions, see [README.md](README.md), [AGENTS.md](AGENTS.md)
and [docs/](docs/) — this file links to those rather than repeating
them, and only covers the parts not already documented elsewhere.

## App Router layout

```
src/app/
├── layout.tsx              # Root layout: <html>/<body>, fonts, metadata, global CSS imports
├── globals.css
├── providers.tsx             # Client component: React Query, player, popup, track-list providers
├── AppContent.tsx            # Client component: header, player footer, sidebar
├── health/route.ts           # GET /health — { status: "ok" }, used by Coolify's healthcheck
├── api/
│   └── grow-proxy/[...path]/route.ts             # Server-only proxy to grow-the-music-tree-api
└── (app)/                    # Route group: everything wrapped in Providers + AppContent
    ├── layout.tsx
    ├── page.tsx               # "/" — the genre tree, read-only unless admin
    └── about/page.tsx
```

`(app)` exists purely to scope `Providers`/`AppContent` (React Query, player state, the app shell
chrome) to the pages that need them, while `/health` stays outside that wrapping since Coolify's
healthcheck hits it directly and it must stay a trivial, dependency-free route (see
[Build/deploy](#builddeploy) below).

Canonical path constants live in `src/lib/constants/routes.ts` (`PATHS.ABOUT`) — reach for these
instead of hardcoding path strings.

**Login/personal-library pages do not exist anymore.** `/account`, `/auth/{google,spotify}/callback`,
`/me-genre-tree`, `/me-uploaded-library`, `/spotify-library`, `/genre-playlists` and the
`AuthCallbackHandler`/`SessionProvider`-driven Google/Spotify login flow that served them were
removed in v2.4.0 (see `CHANGELOG.md`) — `grow-the-music-tree-api` is single-tenant with no
per-user account model, so per-user auth was never going to be built against it. `docs/pages/account.md`,
`spotify-library.md`, and `spotify-auth-callback.md` under `docs/pages/`
describe this removed feature and are stale.

## Talking to `grow-the-music-tree-api`

A Next.js Route Handler proxies every request server-side, attaching the signed-in admin's Google
ID token (see [docs/frontend-auth.md](docs/frontend-auth.md)):

- `src/app/api/grow-proxy/[...path]/route.ts` — forwards `GET`/`POST`/`PUT`/`DELETE` to
  `getGrowApiUpstreamBaseUrl()` (`src/lib/grow-api-upstream-url.ts`) and streams the upstream
  response straight back. `/` goes through this proxy.

Client code never calls grow-api directly; it calls the same-origin path returned by
`src/lib/site-urls.ts`'s `getGrowBackendBaseUrl()` (`"/api/grow-proxy"`).

`getGrowApiUpstreamBaseUrl()` (server-only, used inside the Route Handler, not exported to client
code) returns the *real* upstream URL, `${GROW_API_ORIGIN}/v1/`. `GROW_API_ORIGIN` is a runtime
env var (origin only, validated at boot by `src/lib/env.server.ts`); the API version is the
`GROW_API_VERSION` constant in code, since it's part of the API contract, not deploy config. It
doesn't use `grow-core/transport`'s `buildBackendBaseUrl`, because that module calls
`React.createContext` at import time and Route Handlers aren't a React runtime.

### Backend error contract

Each failure has one owner, so a user sees one message and Sentry receives one event:

- **Read areas** own their terminal failure: an inline message with Retry, and the query passes
  `meta: INLINE_ERROR_META` (`@behindthemusictree/grow-core/transport`) so the fallback stays silent.
- **Mutations and other queries** that do not opt out get one fallback toast per failure
  (`src/lib/backend-error-toast.ts`, installed as `onFallbackError`). Network errors, rejected input,
  aborted calls, and reads that fail with 404, auth or another client error (409, 429, unmapped) never toast. A track list page is retried (see
  `TrackListContext`'s `loadMore`) before its failure reaches that toast.
- **Network failures** set the offline banner (`src/components/ui/OfflineBanner.tsx`, backed by
  `packages/grow-core/src/transport/backend-reachability.ts`). The next successful backend response clears it.
- **Auth failures** (`AuthRequired` and auth-detail codes) show no popup. A failed read shows nothing; a failed mutation gets the fallback toast, except that curation mutations toast it themselves (`useCurationMutation`) and so does the artists recovery on `/admin/imports`, whose other failures stay inline.
- **Sentry** receives terminal failures only, after the retries of a query or mutation. A request outside React Query reports where it is caught, through `reportBackendFailure`; the playback context reports once per outage. A failure inside the Next server (server render, route handler, server action, grow proxy exception) is reported by the server instead: the browser skips render errors carrying a `digest`, and proxy 500s carrying `X-Error-Reported: 1`.

## Read-only mode

The genre tree at `/` is read-only for everyone except the signed-in admin.
`src/components/features/genre-tree/GenreTreePage.tsx` passes `readOnly={!useIsAdmin()}` to
grow-core's `GenreTreeView`, which hides write-action UI. That's only the UI half: the grow-api proxy
rejects anonymous writes with `401`, and grow-api verifies the admin's Google ID token on its own.
See [docs/frontend-auth.md](docs/frontend-auth.md).

## State management

- **Server state**: TanStack Query (`@tanstack/react-query`), one `QueryClient` built by
  `createQueryClient({ onFallbackError })` (`@behindthemusictree/grow-core/transport`) and wrapped around the whole app in `providers.tsx`. Query
  hooks/keys for the genre tree and library live in grow-core (`libraryEndpoints`,
  `libraryQueryKeys`) and are parameterized per-page with the right scope/backend base URL — see
  `useLoadTrack` in `providers.tsx` for the pattern.
- **Grow-core-owned client state**: player state (`PlayerProvider`/`usePlayer`), popups
  (`PopupProvider`/`usePopup`), track-list sidebar visibility (`TrackListSidebarVisibilityProvider`)
  — all from `@behindthemusictree/grow-core`, composed in `providers.tsx`. This app supplies the
  `loadTrack` callback and the list/detail endpoints; grow-core owns the state shape.
- **Local React context** (`src/contexts/`): `NightModeProvider` (region map night side) and
  `PlayerPanelProvider` (player panel layout). The genre tree always renders the pop-core view.
- No Redux/Zustand/Jotai — nothing beyond React Query + the above context providers.

## Region map

Rendering lives in the private workspace package `packages/region-map` (`@behindthemusictree/region-map`);
the app keeps fetching and validating the index, selection, URL state, credits and night mode, in
`src/components/features/region-map/`. See the package [README](packages/region-map/README.md).
`apps/region-map-playground` runs it offline from a committed fixture.

## Build/deploy

Multi-stage `Dockerfile`: a `builder` stage (`node:26-alpine`, pnpm, `pnpm build` against
`output: "standalone"`) and a slim `runner` stage that copies only the standalone output and runs
`node server.js`. Full Coolify build/runtime env var setup is in
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md); the one constraint that lives only in the Dockerfile's
comments and is easy to regress:

- **`apk add curl` in the `runner` stage** — Coolify's post-deploy healthcheck runs `curl`/`wget`
  *inside* the container against `/health`; plain `node:26-alpine` ships neither, so without this
  the healthcheck always fails and Coolify rolls the deploy back. Installed with a 3-attempt retry
  to ride out transient Alpine mirror/TLS blips.
- **`ENV HOSTNAME=0.0.0.0` in the `runner` stage** — Docker auto-sets `$HOSTNAME` to the container
  ID, and Next's standalone `server.js` binds to `process.env.HOSTNAME` when set, instead of all
  interfaces. Left unset, the healthcheck's `localhost` request from inside the same container gets
  `Connection refused`.

Both caused a real staging/production rollback loop before being fixed (v2.4.0, see
`CHANGELOG.md`'s "Fixed" entries and `AGENTS.md`'s "Critical rules" section) — `/health`
(`src/app/health/route.ts`) must stay a dependency-free `{ status: "ok" }` handler, and neither
Dockerfile line should be removed as part of an unrelated cleanup.

## Testing

Vitest + Testing Library (happy-dom environment), tests co-located next to source as
`*.test.ts(x)`. Config: [`vitest.config.ts`](vitest.config.ts) — notably
`server.deps.inline: ["@behindthemusictree/grow-core"]` (grow-core ships un-prebundled ESM that needs
inlining under Vitest) and a coverage gate (`v8` provider, thresholds in the `coverage.thresholds`
block). The region map package has its own Vitest run, part of `pnpm test:kit`. Full strategy, mocking conventions, and directory rules: [docs/testing.md](docs/testing.md).
