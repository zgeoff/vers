---
name: project-ci-design
description:
  "vers's test budget and required checks, and the ci-design rule it adds to: vers keeps a
  checks-web job beside the shared checks job. Covers where a new CI step or job goes, and which
  jobs a release waits for. Load it beside ci-design before you add or change a workflow, a job or a
  step in vers."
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
  [`checks-web.yml`](../../../.github/workflows/checks-web.yml). The `ci-design` skill puts every
  check in `checks`. The vers tests need the generated code, the Postgres test container, the Turbo
  cache and the full git history for `bun run content:check-digest`, and the shared `checks` job
  takes no input for any of them. [`pr.yml`](../../../.github/workflows/pr.yml) and
  [`main.yml`](../../../.github/workflows/main.yml) both call it.
- Keep `size` in `pr.yml` with a read-only token. It builds the pull request's own code, so it posts
  no comment, and the `pr` job is the only job that holds a write token. It fails the pull request
  when the bundle passes a budget in `apps/web/package.json`.

## Where a step goes

- Add a package script that needs no database and no generated output beyond what it makes itself,
  such as a lint, to `scripts` in [`.github/ci.yml`](../../../.github/ci.yml). The shared `checks`
  job runs the list on every pull request and every main run, in order, so keep `lint` first: it
  generates the code that `deadcode` and `typecheck` read.
- Add any other check as a step of `checks-web.yml`, which both workflows run.
- Add a job to `pr.yml` only for work that needs another runner or other permissions, and list the
  job in the `needs` of the `pr` job. A check of the deploy, such as an end-to-end suite or an image
  build, goes in `main.yml` as a slow test, with an entry under `slow-tests` in `ci.yml`.
- Give each release job of `main.yml` `environment: release`, the push-only `if:` and every test job
  in its `needs`. Give each job that changes production, which is `migrate`, `deploy` and `infra`,
  `full-stack-e2e` in its `needs` as well. `bun test` in `scripts` fails a release job that lacks
  any of them, or that reads a repository secret that only tests read. It also fails a job that
  reads a secret other than the token of its own run without an `environment`.
- Run the unit tests with `bun run test --concurrency=4`, one Turbo task per vCPU of the 4-vCPU
  runner. Measure the step again before you change the count or the runner.
