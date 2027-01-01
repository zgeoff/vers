---
name: project-ci-design
description:
  "vers's test budget and required checks, and each departure from the shared ci-design rules, with
  its reason: a checks-web job beside the shared checks job, an images job in the release
  environment, a release of several jobs, an alert job that is not a release job, and a weekly drift
  job that carries a chex-allow. Covers where a new CI step or job goes, and which jobs a release
  waits for. Load it beside ci-design before you add or change a workflow, a job or a step in vers."
metadata:
  kind: rule-set
---

# vers CI design

## Facts

| Fact            | Where                                                                             |
| --------------- | --------------------------------------------------------------------------------- |
| Test budget     | 2 min                                                                             |
| Required checks | `gh api repos/zgeoff/vers/rules/branches/main`, the `required_status_checks` rule |

## Departures

- Keep a `checks-web` job beside the shared `checks` job, in
  [`checks-web.yml`](../../../.github/workflows/checks-web.yml). `ci-design` has you put every check
  in `checks`. The vers tests need the generated code, the Postgres test container, the Turbo cache
  and the full git history for `bun run content:check-digest`, and the shared `checks` job takes no
  input for any of them. [`pr.yml`](../../../.github/workflows/pr.yml) and
  [`main.yml`](../../../.github/workflows/main.yml) both call it.
- Keep `size` in `pr.yml` with a read-only token, because it builds the pull request's own code. It
  posts no comment, and fails the pull request when the bundle passes a budget in
  `apps/web/package.json`. Only the `pr` job holds a write token.
- Keep `blast` in `pr.yml` as a job of its own, though it needs no special runner. It plays 100
  random runs, and only when the pull request changes the core. As a step of `checks-web` it would
  add a minute to every pull request.
- Run the `images` and `images-check` jobs in the `release` environment, though they are slow tests.
  They read `SENTRY_AUTH_TOKEN`, the source-map upload token, which is a production credential. The
  environment admits `main` alone, so `images-check` fails on a branch instead of reporting a green
  run that built nothing. The `images` job holds no Fly credential. It builds on the runner and
  pushes to `ghcr.io/zgeoff/<app>` with its own `GITHUB_TOKEN`.
- `packages: write` is a job-level grant, so run `images` on a push only, the one event that stores
  images. On the daily and dispatched runs, `images-check` builds the same matrix with the same
  steps, which it takes from `images` through YAML aliases, and holds no write access.
- Store the images in `ghcr.io` instead of passing them between jobs as artifacts, because Fly pulls
  its image from a registry. Make each package public, because Fly cannot pull a private one. Ask
  the owner to make each new package public once, in its settings. The `manifest` job fails until
  then.
- Split the release into the jobs `migrate`, `manifest`, `preflight`, `full-stack-e2e`, `deploy`
  (one leg per app), `engine-versions`, `rules`, `verify` and `infra`, all in `main.yml`. Each runs
  in `release` and waits for every test job. One job cannot hold them. The database must migrate
  once, before any service rolls out. The deploy fans out per app. `engine-versions` needs the
  original replay service's new version running, and `rules` needs the game's.
- Give each release job a concurrency group of its own, and `queue: max` on `migrate`, `deploy`,
  `engine-versions`, `rules` and `infra`, instead of the shared group. A cancelled flyctl rollout
  strands green machines, and Fly then fails every later deploy with "found multiple image
  versions". With these settings, no run cancels a rollout and no waiting run replaces another.
- Run the `full-stack-e2e` gate among the release jobs, with no entry under `slow-tests`. It boots
  the new game's services and the web app from the images that the `manifest` job pinned by digest,
  which exist on a push only. A failed gate stops every job that changes production. Start no
  service of the original game there, and no Postgres.
- Keep `find-workflow-faults.ts` in `scripts`, which `bun test` runs. It checks that the release
  jobs run in `release`, wait for every test job and read no secret that only tests read. chex
  checks none of these, and its needs rule misses vers, which has no job named `release`.
- Keep the `alert` job of `main.yml` out of the release jobs, with a `chex-allow release-shape`. It
  runs only when a job failed or was cancelled, so it cannot carry the push-only `if:` that chex
  asks of a release job. It runs in `release` to read the channel webhook, and the environment
  admits `main` alone, so a run on a branch alerts nobody.
- Keep a `chex-allow release-shape` on the `drift` job of `infra-drift.yml`. In vers, chex lets only
  `main.yml` use the `release` environment, but the weekly run must read production through it,
  because the environment admits `main` alone. The job changes nothing.

## Where a step goes

- Add a package script that needs no database and no generated output beyond what it makes itself,
  such as a lint, to `scripts` in [`.github/ci.yml`](../../../.github/ci.yml). The shared `checks`
  job runs the list on every pull request and every main run, in order, so keep `lint:full` first:
  it generates the code that `deadcode` and `typecheck` read.
- Add any other check of the pull request as a step of `checks-web.yml`, which both workflows run.
- Add a job to `pr.yml` only for work that needs another runner or other permissions, and list the
  job in the `needs` of the `pr` job. Put a check of the deploy, such as an end-to-end suite or an
  image build, in `main.yml` as a slow test, with an entry under `slow-tests` in `ci.yml`. Only the
  `full-stack-e2e` gate has no entry, because it needs the images of a push. Give a new app with a
  Dockerfile a leg in the matrix of the `images` job.
- Give each release job of `main.yml` `environment: release`, the push-only `if:` and every test job
  in its `needs`. Also list `full-stack-e2e` in the `needs` of each job that changes production,
  which is `migrate`, `deploy`, `engine-versions`, `rules` and `infra`. For each release job in a
  job's `needs`, list that job's own release `needs` too. GitHub skips the job behind a failed one,
  and the `if:` counts a skip as a pass. `bun test` in `scripts` fails a release job that lacks the
  environment or one of these needs, or that reads a repository secret that only tests read. chex
  checks the push-only `if:`.
- Run the unit tests with `bun run test --concurrency=4`, one Turbo task per vCPU of the 4-vCPU
  runner. Measure the step again before you change the count or the runner.
