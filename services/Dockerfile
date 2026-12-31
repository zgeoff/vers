ARG BUN_VERSION=1.5.0

FROM oven/bun:${BUN_VERSION}-slim AS base

WORKDIR /app

# --- prune the workspace down to what the service's package needs ---
FROM base AS pruner

# the service's folder under services/, which each app's fly.toml and compose service set
ARG SERVICE

COPY . .

# a standalone turbo binary at the catalog version, so the pruned lockfile comes from the turbo
# that the workspace pins and Renovate bumps — no workspace install needed to run prune.
# A service with a codegen script runs it from @vers/scripts, which reads the starting content in
# @vers/workshop. Neither is a dependency of the service, or each edit to an operational script
# would release it.
RUN --mount=type=cache,target=/root/.bun/install/cache \
  test -n "$SERVICE" && \
  bun add --global "turbo@$(bun -p "require('./package.json').workspaces.catalog.turbo")" && \
  turbo prune "$(bun -p "require('./services/${SERVICE}/package.json').name")" \
    $(bun -p "require('./services/${SERVICE}/package.json').scripts.codegen ? '@vers/scripts @vers/workshop' : ''") \
    --docker

# --- compile the service's entrypoints to self-contained executables ---
# the full dependency set is needed here: `bun build --compile` inlines every JS
# import (workspace source + external deps) into the binary. The services have no
# native addons, so the result is standalone — no node_modules or source at runtime.
FROM base AS builder

ARG SERVICE

# the sim version a replay image serves: bakes the engine hash into the compiled binary's
# `process.env.SIM_ENGINE_HASH` read, so the value is fixed at build time and the deployed
# binary answers with it regardless of the runtime environment.
ARG SIM_ENGINE_HASH

COPY --from=pruner /app/out/json/ .

RUN --mount=type=cache,target=/root/.bun/install/cache \
  bun install --frozen-lockfile \
    --filter="$(bun -p "require('./services/${SERVICE}/package.json').name")" \
    $(bun -p "require('./services/${SERVICE}/package.json').scripts.codegen ? '--filter=@vers/scripts' : ''")

COPY --from=pruner /app/out/full/ .

# the codegen builds the rules with this version of Bun alone
COPY --from=pruner /app/.bun-version .

WORKDIR /app/services/${SERVICE}

RUN bun run --if-present codegen

# musl matches the alpine runtime below.
# --development keeps the message on each failed invariant: a production build drops it. It also
# replaces each `process.env.NODE_ENV` with "development", so code that needs the run's own value
# reads `globalThis.process.env.NODE_ENV`.
# a binary holds only the workers that are named as entrypoints beside its own: the one that watches
# the main thread, and a service's own `src/*-worker.ts`.
RUN mkdir /tmp/bin && \
  for entry in serve:server main:server server-file:server-file drain:drain serve-provider:provider; do \
    source="src/${entry%%:*}.ts"; \
    if [ -f "$source" ]; then \
      workers=""; \
      if [ "$source" = src/main.ts ]; then \
        workers="--entry-naming [name].[ext] ../../adapters/service-http/src/watch.ts $(ls src/*-worker.ts 2>/dev/null)"; \
      fi; \
      bun build "$source" $workers --compile --development --target=bun-linux-x64-musl \
        ${SIM_ENGINE_HASH:+--define "process.env.SIM_ENGINE_HASH='$SIM_ENGINE_HASH'"} \
        --outfile "/tmp/bin/${entry#*:}" || exit 1; \
    fi; \
  done

# --- runtime: the binaries on alpine (busybox shell kept for `fly ssh console`) ---
FROM alpine:3.25 AS runtime

# bun's musl binaries link against libgcc and libstdc++
RUN apk add --no-cache libgcc libstdc++

COPY --from=builder /tmp/bin/ /usr/local/bin/

ENV NODE_ENV="production"

EXPOSE 3000

# --- a service that holds a SQLite file, built with `--target with-file` ---
FROM runtime AS with-file

COPY --from=litestream/litestream:0.5.21@sha256:6b1f965e3f8d6bc6b8b6664f956526b340e10b5f7ae04dc2b51c9cbce097d1a1 \
  /usr/local/bin/litestream /usr/local/bin/litestream
COPY adapters/file-copies-litestream/litestream.yml /etc/litestream.yml

# it starts as root to hand the mounted volume to nobody, then runs everything as nobody
CMD ["server-file", "start"]

# --- any other service, and the default target ---
FROM runtime AS plain

USER nobody

CMD ["server"]
