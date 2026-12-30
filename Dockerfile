# syntax=docker/dockerfile:1
FROM node:26-alpine AS builder
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# pnpm-workspace.yaml lists packages/* and apps/*: frozen install needs their manifests too.
COPY packages/grow-core/package.json packages/grow-core/
COPY packages/grow-ui/package.json packages/grow-ui/
COPY packages/genre-tree-view/package.json packages/genre-tree-view/
COPY packages/region-map/package.json packages/region-map/
COPY apps/genre-tree-view-playground/package.json apps/genre-tree-view-playground/
COPY apps/region-map-playground/package.json apps/region-map-playground/
RUN npm install -g "$(node -p 'require("./package.json").packageManager')"
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

# src/lib/env.ts is imported by next.config.ts, so its schema is validated at `next build` time:
# every NEXT_PUBLIC_* var baked into the client bundle must be passed as a build arg here, or the
# build fails. .github/workflows/build-and-deploy.yml passes these as build args.
# Server-only vars (src/lib/env.server.ts) are runtime env, validated at boot by src/instrumentation.ts.
ARG NEXT_PUBLIC_CONTACT_EMAIL
ARG NEXT_PUBLIC_AUDIOMETA_URL
ARG NEXT_PUBLIC_TILES_BASE_URL
ARG NEXT_PUBLIC_GROW_SITE_ORIGIN
ARG NEXT_PUBLIC_SENTRY_IS_ACTIVE
ARG NEXT_PUBLIC_SENTRY_DSN
ARG NEXT_PUBLIC_SENTRY_ENVIRONMENT
ARG NEXT_PUBLIC_SENTRY_RELEASE
ARG NEXT_PUBLIC_UMAMI_WEBSITE_ID
ARG NEXT_PUBLIC_UMAMI_ORIGIN

# Source map upload (next.config.ts). Only the deploy workflow sets SENTRY_UPLOAD=true; the token is a
# BuildKit secret mounted on the build step alone, so it never enters an ARG, ENV or image layer.
ARG SENTRY_UPLOAD
ARG SENTRY_ORG
ARG SENTRY_PROJECT
ENV NEXT_PUBLIC_CONTACT_EMAIL=$NEXT_PUBLIC_CONTACT_EMAIL \
    NEXT_PUBLIC_AUDIOMETA_URL=$NEXT_PUBLIC_AUDIOMETA_URL \
    NEXT_PUBLIC_TILES_BASE_URL=$NEXT_PUBLIC_TILES_BASE_URL \
    NEXT_PUBLIC_GROW_SITE_ORIGIN=$NEXT_PUBLIC_GROW_SITE_ORIGIN \
    NEXT_PUBLIC_SENTRY_IS_ACTIVE=$NEXT_PUBLIC_SENTRY_IS_ACTIVE \
    NEXT_PUBLIC_SENTRY_DSN=$NEXT_PUBLIC_SENTRY_DSN \
    NEXT_PUBLIC_SENTRY_ENVIRONMENT=$NEXT_PUBLIC_SENTRY_ENVIRONMENT \
    NEXT_PUBLIC_SENTRY_RELEASE=$NEXT_PUBLIC_SENTRY_RELEASE \
    NEXT_PUBLIC_UMAMI_WEBSITE_ID=$NEXT_PUBLIC_UMAMI_WEBSITE_ID \
    NEXT_PUBLIC_UMAMI_ORIGIN=$NEXT_PUBLIC_UMAMI_ORIGIN

COPY . .
# The guard runs on the trees the runner serves: a map left here would be published to visitors.
RUN --mount=type=secret,id=sentry_auth_token,required=false \
    set -eu; \
    if [ "${SENTRY_UPLOAD:-}" = "true" ]; then \
      test -s /run/secrets/sentry_auth_token || { echo "SENTRY_UPLOAD=true requires the sentry_auth_token secret" >&2; exit 1; }; \
      SENTRY_AUTH_TOKEN="$(cat /run/secrets/sentry_auth_token)" pnpm build; \
    else \
      pnpm build; \
    fi; \
    node scripts/check-browser-maps.mjs .next/static public

FROM node:26-alpine AS runner
WORKDIR /app
# Coolify's post-deploy healthcheck runs curl/wget inside the container; alpine ships neither
# reliably (no curl at all), so without this the healthcheck always fails and Coolify rolls back.
# Retry to ride out transient Alpine mirror/TLS blips, which otherwise fail the whole build.
RUN apk add --no-cache curl || (sleep 2 && apk add --no-cache curl) || (sleep 5 && apk add --no-cache curl)
RUN addgroup -g 1001 -S nodejs && adduser -S nextjs -u 1001 -G nodejs
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static/
COPY --from=builder --chown=nextjs:nodejs /app/public ./public/
ENV PORT=3000
# Docker auto-sets $HOSTNAME to the container ID; without this override, Next's standalone
# server binds there instead of all interfaces, so Coolify's localhost healthcheck can't connect.
ENV HOSTNAME=0.0.0.0
USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
