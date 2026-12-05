# Container builds

Each server image that a [deploy](./deployment.md) rolls out is built from its app's Dockerfile.

## Dockerfiles

Docker buildx on the GitHub runner builds every server image from the app's Dockerfile, with the
repo root as the build context. Every domain service builds from the one service Dockerfile. The
`images` job's matrix, the app's `fly.toml` and its compose service each pass the service's folder
name to it as the `SERVICE` build arg. Each Dockerfile opens with a prune stage that cuts the
workspace to the target's dependency graph with `turbo prune`, and its later stages install, build,
and assemble a minimal runtime.

The install stages run a frozen install from the pruned manifests and the pruned lockfile, so the
build fails when bun resolves the smaller workspace differently from the lockfile that turbo wrote.
That round trip depends on the turbo release, because older releases kept the root workspace's
hoisting choices in the pruned lockfile (turborepo#11007). The prune stage therefore runs the turbo
version from the workspace catalog. The [`images` job](./deployment.md#images-and-cutover) of the
`Main` workflow builds every image after a merge, so a pull request that breaks a Dockerfile merges,
and its `Main` run fails in `images` before any release job starts.

## Build inputs

The root `.dockerignore` keeps every env file out of the build context, so no image holds one.
App-web takes its browser values as build args, and its source-map upload token as a BuildKit secret
that one `RUN` step mounts, so no layer, image config or cache holds it. The job exports no registry
cache, because a cache that holds every layer would put the build's intermediate stages in a package
of its own.

## Runtimes

Every domain service compiles to a Bun executable and runs it on `alpine` as `nobody`, with no
`node_modules` and no source. The build compiles each of a service's entrypoints into its own
binary. Two images carry more than the server binary:

- The email service's image carries the sweep binary its scheduled machine runs
  ([queues](./queues.md)).
- The replay service's image carries the drain binary its scheduled machine runs, and the provider
  binary that each per-version replay provider app runs
  ([sim-version registry](../game/replay-verification.md#sim-version-registry)).

The web app bundles an SSR server instead of a Bun executable. Its build runs a full install with
dev dependencies, then a production-only install with the hoisted linker, so the SSR bundle resolves
every runtime import from one flat `node_modules`. Its server entry carries no top-level `await`,
because a dynamically imported chunk can import the entry back and Node exits on the unsettled
cycle.
