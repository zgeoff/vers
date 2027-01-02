ARG BUN_VERSION=1.5.0
ARG NODE_VERSION=24.18.0

FROM oven/bun:${BUN_VERSION}-slim AS base

WORKDIR /app

# --- prune the workspace down to what @vers/web needs ---
FROM base AS pruner

COPY . .

# a standalone turbo binary at the catalog version, so the pruned lockfile comes from the turbo
# that the workspace pins and Renovate bumps — no workspace install needed to run prune
RUN --mount=type=cache,target=/root/.bun/install/cache \
  bun add --global "turbo@$(bun -p "require('./package.json').workspaces.catalog.turbo")" && \
  turbo prune @vers/web --docker

# --- full install (with devDependencies) to run the vite build ---
FROM base AS installer

COPY --from=pruner /app/out/json/ .

# @vers/source (the root manifest) carries the build-driving devDependencies:
# turbo for the codegen graph and the @tsconfig base every tsconfig extends
RUN --mount=type=cache,target=/root/.bun/install/cache bun install --frozen-lockfile --filter=@vers/web --filter=@vers/source

# --- build the client + SSR server bundle ---
FROM installer AS builder

# the sourcemap upload goes over TLS, and the slim base image omits the
# system CA store. The Sentry CLI before version 4 read it through libcurl, so
# without it every upload failed certificate verification. Version 4 uploads
# from JavaScript, so keep the store here until a Docker build shows the upload works without it
RUN apt-get update && \
  apt-get install -y --no-install-recommends ca-certificates && \
  rm -rf /var/lib/apt/lists/*

COPY --from=pruner /app/out/full/ .
# turbo prune only copies workspace packages — the tsconfig every
# project's tsconfig.json extends lives outside any package, so it comes
# straight from the build context
COPY tsconfig.base.json tsconfig.base.json

# the codegen builds the offline game's rules with this version of Bun alone
COPY .bun-version .bun-version

ARG VITE_SENTRY_DSN
ENV VITE_SENTRY_DSN=$VITE_SENTRY_DSN
ARG VITE_SIM_ENGINE_HASH
ENV VITE_SIM_ENGINE_HASH=$VITE_SIM_ENGINE_HASH
ARG VITE_UMAMI_WEBSITE_ID
ENV VITE_UMAMI_WEBSITE_ID=$VITE_UMAMI_WEBSITE_ID

WORKDIR /app/apps/web

# without removing dev/test env files, vite loads the wrong one in our prod
# bundle — doesn't reproduce outside docker, not worth chasing further
RUN rm -f .env.development .env.test && \
  /app/node_modules/.bin/turbo run codegen typegen --filter=@vers/web...

# the sourcemap upload token comes in as a build secret, mounted for the build
# that uploads the sourcemaps only, so codegen never sees it and no layer, image
# config or cache key holds it; with no secret the file is absent and the build
# skips sourcemaps
RUN --mount=type=secret,id=SENTRY_AUTH_TOKEN \
  SENTRY_AUTH_TOKEN="$(cat /run/secrets/SENTRY_AUTH_TOKEN 2>/dev/null || true)" && \
  export SENTRY_AUTH_TOKEN && \
  bun run build --mode production && \
  rm -f dist/client/mockServiceWorker.js

# --- production-only deps, hoisted so the SSR bundle can resolve every
# runtime import from one flat node_modules regardless of directory depth ---
FROM base AS prod-deps

COPY --from=pruner /app/out/json/ .

RUN --mount=type=cache,target=/root/.bun/install/cache bun install --frozen-lockfile --production --linker=hoisted --ignore-scripts --filter=@vers/web

# --- runtime ---
FROM node:${NODE_VERSION}-alpine

LABEL fly_launch_runtime="Node.js"

WORKDIR /app

ENV NODE_ENV="production"

COPY --link --from=prod-deps /app/node_modules ./node_modules
COPY --link --from=builder /app/apps/web/package.json ./package.json
COPY --link --from=builder /app/apps/web/server.mjs ./server.mjs
COPY --link --from=builder /app/apps/web/dist ./dist

EXPOSE 3000
CMD [ "server.mjs" ]
