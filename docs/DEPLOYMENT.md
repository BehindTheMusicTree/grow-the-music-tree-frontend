# Coolify deployment (staging and production)

This guide covers deploying the app to **Coolify**, self-hosted on the BTMT VPS, with **`develop` → staging** and **`main` → production**. Branch flow matches [CONTRIBUTING.md](../CONTRIBUTING.md) and [.github/workflows/validate.yml](../.github/workflows/validate.yml).

This repo's [`build-and-deploy.yml`](../.github/workflows/build-and-deploy.yml) builds the image and triggers the deploy. The Coolify application itself (`gtmt-front`, runtime env, domains) is owned by the `infrastructure` repo: an Ansible role (`ansible/roles/coolify`) configures it from `ansible/playbooks/group_vars/all.yml`'s `coolify_projects` list.

## 1. How it deploys

On push to `develop` or `main`, [`build-and-deploy.yml`](../.github/workflows/build-and-deploy.yml) builds the Dockerfile on a GitHub-hosted runner, pushes it to GHCR (`ghcr.io/behindthemusictree/gtmt-front`, tag `staging` or `prod`, plus `sha-<short>`), then asks Coolify to redeploy that tag. `NEXT_PUBLIC_*` values differ per environment, so each branch builds its own image. Re-run a failed deploy with **Run workflow** (`workflow_dispatch`).

| Environment | Branch    | Deploys when                | URL                                          |
| ----------- | --------- | ---------------------------- | --------------------------------------------- |
| Production  | `main`    | Push to `main`               | `grow.themusictree.org` (production domain)    |
| Staging     | `develop` | Push to `develop`            | `grow-staging.themusictree.org`                |

Deploy the Grow API with historical Gold recovery first, then deploy and verify the compatible pipeline poller, and only then deploy this interface in each environment. For rollback, remove this interface action first, restore the poller, then roll back the API after imports have drained.

## 2. Build-time vs. runtime environment variables

This is the distinction that matters most when adding a new env var:

- **`NEXT_PUBLIC_*` vars** are inlined into the JS bundle by `next build`. They must be passed as **Docker build args** (`ARG`/`ENV` in the `builder` stage of the [`Dockerfile`](../Dockerfile)) — [`build-and-deploy.yml`](../.github/workflows/build-and-deploy.yml) supplies these via `build-args`. Setting one only as a runtime container env var has no effect; it won't be in the built bundle.
- **Server-only vars** (read via `process.env.X` inside a Route Handler or other server code, never referenced with the `NEXT_PUBLIC_` prefix) are read at **request time** by the running Next.js server. They must be **runtime container env vars** — Coolify supplies these via its **`static_env`** config. These are the Auth.js admin sign-in vars `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `AUTH_TRUST_HOST` (see [frontend-auth.md](frontend-auth.md)), and `GROW_API_ORIGIN`, the grow-api origin without a path (the `v1` contract version is a constant in [`src/lib/grow-api-upstream-url.ts`](../src/lib/grow-api-upstream-url.ts)).

Both sets are declared in Zod schemas: build-time vars in [`src/lib/env.ts`](../src/lib/env.ts) (validated when `next.config.ts` loads, so `next build` fails with "Invalid public environment variables"), runtime vars in [`src/lib/env.server.ts`](../src/lib/env.server.ts) (validated at server boot by `src/instrumentation.ts`, so the container fails its healthcheck with "Invalid server environment variables").

## 3. Organization constants (branding and subdomains)

The banner **TheMusicTree** lockup and sidebar social icons use **`@behindthemusictree/brand`**. The lockup's organization site URL is embedded when that package is published; `NEXT_PUBLIC_THEMUSICTREE_URL` is not used.

[`src/lib/site-urls.ts`](../src/lib/site-urls.ts) also imports the org's subdomain label (`AUDIOMETA_FRONT_SUBDOMAIN`) and `ORG_DOMAIN` from `brand` to compute `NEXT_PUBLIC_BACKEND_BASE_URL` and the AudioMeta link at build/runtime. Keep `@behindthemusictree/brand` reasonably current (`pnpm install` after a version bump) so these constants exist and stay accurate.

## 4. Build-time env vars reference

These are the `NEXT_PUBLIC_*` `ARG`s declared in the [`Dockerfile`](../Dockerfile)'s `builder` stage. [`build-and-deploy.yml`](../.github/workflows/build-and-deploy.yml) passes them as build args, from org-level GitHub variables:

| Variable                       | Notes |
| ------------------------------ | ----- |
| `NEXT_PUBLIC_CONTACT_EMAIL`    | `CONTACT_EMAIL` |
| `NEXT_PUBLIC_TILES_BASE_URL`   | `TILES_BASE_URL` (public origin of the R2 tiles bucket, e.g. `https://tiles.<domain>`; required) |
| `NEXT_PUBLIC_GROW_SITE_ORIGIN` | `https://grow<-staging>.<domain>`, origin of this frontend used for absolute social-preview URLs (required) |
| `NEXT_PUBLIC_AUDIOMETA_URL`    | `https://<AUDIOMETA_FRONT_SUBDOMAIN>[-staging].<DOMAIN_NAME>` (`-staging` on `develop`) |
| `NEXT_PUBLIC_SENTRY_IS_ACTIVE` | `true` |
| `NEXT_PUBLIC_SENTRY_DSN`       | `SENTRY_DSN` (repository variable: the Grow front project's DSN; required while Sentry is active) |
| `NEXT_PUBLIC_SENTRY_ENVIRONMENT` | `staging` on `develop`, `production` on `main`; required while Sentry is active, no other branch builds it |
| `NEXT_PUBLIC_SENTRY_RELEASE`   | `github.sha` of the build commit; required while Sentry is active |
| `NEXT_PUBLIC_UMAMI_WEBSITE_ID` | `UMAMI_WEBSITE_ID` on `main`, empty elsewhere (analytics off) |
| `NEXT_PUBLIC_UMAMI_ORIGIN`     | `UMAMI_ORIGIN` on `main`, empty elsewhere; both Umami vars must be set together |

## 4a. Private source maps (Sentry)

Browser source maps never reach visitors. Only the deploy build generates them, so Sentry can symbolicate minified frames, and deletes them after upload. Local, PR and other builds generate none and need no credentials.

- **Repository variables** `SENTRY_ORG` and `SENTRY_PROJECT` (slugs of the Grow front Sentry project), required on `develop` and `main`.
- **Repository secret** `SENTRY_AUTH_TOKEN`: a token limited to uploading artifacts and creating releases for that project. Rotate it in GitHub and Sentry together.
- `build-and-deploy.yml` fails before building if a value is missing, and the Dockerfile fails if the token secret is empty. Both stop the deploy, so the previous image keeps serving.
- The build runs `scripts/check-browser-maps.mjs` on `.next/static` and `public`. It fails if a source map file or a directive pointing at a map that is served remains. Its missing-directory failure means the output layout changed, so update the guard along with the Dockerfile.

The release identity is the commit SHA (`NEXT_PUBLIC_SENTRY_RELEASE`), the same value used for the upload.

**Diagnosing a minified error that stays minified:** check that the event's release equals the deployed image's SHA; then check the release's artifacts in Sentry for the frame's bundle; then run `sentry-cli sourcemaps explain <event-id>`, which reports the missing artifact or debug ID. If the build failed, read the `Check Sentry upload configuration` step or the Docker build log, not the runtime.

## 4a-bis. Server errors (Sentry)

The Node server reports with the same `NEXT_PUBLIC_SENTRY_*` identity as the browser; it sends nothing while Sentry is inactive (`src/lib/sentry.server.ts`).

- **Reported:** unexpected errors from server rendering, route handlers and server actions (Next's `onRequestError`), and exceptions in the grow proxy. Redirects, not-found and aborted proxy requests are not errors. A 5xx that grow-api answers to a proxied request is reported by the browser only; one that fails a server render (admin pages) is a server error. A client component that throws in both the server and the browser render gives one event on each side.
- **Never sent:** headers, cookies, query strings (also removed from error messages), request bodies, IP addresses, breadcrumbs and local variables. Tracing is off.
- **Not covered:** errors the code catches itself (admin page counts, Google token refresh, Auth.js internals), process crashes and a failed startup environment check.
- **Volume:** identical failures (same error type and route) are capped at 10 per minute per container. A retried request produces one event per attempt, grouped in one issue.
- **Stack traces:** whether server frames are symbolicated by the source map upload is not verified; check the first staging event.

## 4a-ter. Checking browser reporting (Sentry)

Check on staging only: a production event alerts the responders, and local development sends nothing because `.env` sets `NEXT_PUBLIC_SENTRY_IS_ACTIVE=false`.

1. Open staging without an ad blocker (it can block Sentry requests), then run this in the browser console, with today's date:

   ```js
   setTimeout(() => { throw new Error("Sentry check 2026-01-31"); });
   ```

   The `setTimeout` matters: an error thrown directly in the console never reaches the page's error handler.
2. In Sentry, expect one event with `environment` `staging` and `release` equal to the deployed commit.
3. Resolve the issue.

## 4b. Production error alerts (Sentry)

- **Who sees it:** the BTMT responders, by email from Sentry and in the production alerts channel. The channel message can arrive several hours late. Staging alerts nobody.
- **Triage:** open the issue, check its environment and release, then find the version with `git tag --points-at <release-sha>`. Open a GitHub `Bug` for a real defect; archive noise with a reason.
- **Fix confirmation:** get the SHA with `git rev-parse 'vX.Y.Z^{commit}'`, check that production events carry that release, then resolve the issue. Resolve only after the production deploy: staging builds are Sentry releases too, so "resolved in next release" can be satisfied by staging. A recurrence is then reported as a regression.

## 5. Local build against the Dockerfile

To reproduce a Coolify build locally:

```bash
DOCKER_BUILDKIT=1 docker build \
  --build-arg NEXT_PUBLIC_CONTACT_EMAIL=you@example.com \
  --build-arg NEXT_PUBLIC_TILES_BASE_URL=https://tiles.themusictree.org \
  --build-arg NEXT_PUBLIC_GROW_SITE_ORIGIN=https://grow-staging.themusictree.org \
  --build-arg NEXT_PUBLIC_AUDIOMETA_URL=https://audiometa-staging.themusictree.org \
  --build-arg NEXT_PUBLIC_SENTRY_IS_ACTIVE=false \
  -t grow-the-music-tree-frontend .

docker run -p 3000:3000 -e PORT=3000 grow-the-music-tree-frontend
```

The `@behindthemusictree/*` packages are public on npmjs, so the build needs no registry token or build secret.

## 5a. Grow API health monitoring

[`api-public-health.yml`](../.github/workflows/api-public-health.yml) checks `https://grow-api.<domain>/health/` every 6 hours, and on demand with **Run workflow**, from a GitHub-hosted runner.

| Route | Accepted responses |
| --- | --- |
| Origin (`APP_ORIGIN_IP`) | `200` |
| Public (through Cloudflare) | `200`, or `403` with `cf-mitigated: challenge` |

Cloudflare Bot Fight Mode challenges GitHub runner IPs on proxied hostnames, and no Cloudflare rule can exempt them, so a challenge is expected on the public route. It is produced at the edge: a challenged run does not prove that Cloudflare can reach the origin (`521`/`522` errors stay hidden).

## 6. Summary

- **Staging**: Push to `develop` → GitHub Actions builds the `staging` image, Coolify deploys it.
- **Production**: Push to `main` → GitHub Actions builds the `prod` image, Coolify deploys it. There is no release-tag gate or manual deploy step in this repo; `main` is always deployable.
- **Build-time vs. runtime**: `NEXT_PUBLIC_*` vars are Docker build args (`build-and-deploy.yml`); server-only vars are runtime container env vars (Coolify `static_env`) — see [§2](#2-build-time-vs-runtime-environment-variables).
- **All Coolify app config** (runtime vars, domains, secrets sourcing) lives in the `infrastructure` repo's `ansible/playbooks/group_vars/all.yml`, not in this repo.
- **Releases**: `package.json` `version` / `CHANGELOG.md` versioning still follows Git Flow (see [VERSIONING.md](VERSIONING.md)) for traceability, but no deploy is gated on a version tag — tagging and deploying are independent.
