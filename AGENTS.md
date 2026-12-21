# Agent Guidelines

## Vision

Aim every design, build and review decision at these goals:

- vers is an idle game with the depth of an ARPG: builds, loot and systems you can sink months into.
- vers is multiplayer: you trade with, fight and rank against other players.
- Your character keeps playing while you're away, and that progress counts as much as the progress
  you watch.
- Every player's progress is real, so a trade, a fight or a place on a leaderboard means something.
- The systems combine, so players find builds and strategies nobody designed.

## Required reading

Follow these rules in all work in vers. Find the rules for one kind of work in its skill and its
architecture doc, which this file doesn't repeat. Load the skill for the work before you start it,
and read the architecture doc for the subsystem in full before reasoning from its code.

| Skill                | Load before                                                                                               |
| -------------------- | --------------------------------------------------------------------------------------------------------- |
| `code-style`         | writing, reviewing, or renaming any TypeScript — the shared function-verb taxonomy                        |
| `project-code-style` | the same, beside `code-style` — vers's own code rules, lint baselines, styling and client state           |
| `ci-design`          | adding or changing a workflow, a job, a step or a dependency pin — with `project-ci-design`               |
| `testing`            | designing, writing, or reviewing tests — with `project-testing`                                           |
| `docs-writing`       | writing or editing any committed prose: `docs/`, READMEs, this file, skills — with `project-docs-writing` |
| `game-lifecycle`     | any work in the activity, replay, or idle packages — the assumptions to drop and the state machines       |
| `skill-writing`      | writing or editing a skill                                                                                |
| `cold-read`          | checking a skill you wrote or changed, before its PR                                                      |
| `deslop`             | editing the prose of a skill you wrote or changed, before its PR                                          |

When you write or edit a skill:

1. Load the `skill-writing`, `cold-read` and `deslop` skills from your agent's own install. This
   repo keeps no copy of them.
2. Do every step in the "Check it" section of the `skill-writing` skill. In its last step, fill in
   the `## Checks` section of the PR template.

Start at `docs/architecture/overview.md`, the entry point to the system's docs. Learn a subsystem's
invariants from its doc: grep finds the code but not the rules. Read the doc for the area in full
before substantial work there:

- Activities, the seed chain, verification, replay or reconcile:
  `docs/architecture/game/game-simulation.md`, `docs/architecture/game/replay-verification.md`,
  `docs/architecture/game/seed-chain.md`, `docs/architecture/game/offline-reconcile.md` and
  `docs/architecture/game/glossary.md`.
- World-map generation, reveal or fog of war: `docs/architecture/game/worldmap.md`.
- Item and reward rolls, or content entropy: `docs/architecture/game/item-generation.md` and
  `docs/architecture/game/game-entropy.md`.
- Error handling, metrics, analytics, deploys and the database: the doc that each section below
  points to.

## Repo structure

vers is one Bun workspace. Every package takes the name `@vers/` plus its leaf folder name, except
in two folders: `services/<name>` is `@vers/service-<name>`, and `contracts/<name>` is
`@vers/contract-<name>`. Point a library's or contract's `exports` map at `src/index.ts`: consumers
import its TypeScript source, with no build step.

```text
apps/              deployables: web (with its Playwright suite), umami, bugsink
services/          domain services; each compiles to a Bun binary on alpine
contracts/         one oRPC contract per service, plus contract-base
libs/<domain>/     shared libraries, grouped by domain for browsing only: core, data, design,
                   game, service, testing
testing/           private packages that only test code imports: test utils, mock services, the load
                   harness. `libs/testing/qa-account` stays in libs, because services/activity
                   imports it in production code
infra/             the vers-infra Pulumi program (Cloudflare DNS, GitHub labels and settings, Neon,
                   Axiom) and the Tinybird datasources
scripts/           @vers/scripts: the operational CLIs behind bun run deploy, stack and pg:*
patches/           bun patches for third-party packages
docs/
  architecture/    what is built, by area: game, platform, services
  game-design/     what a player sees, feels and decides
  runbooks/        operator and contributor procedures
deploy.config.ts   the manifest every Fly rollout reads
```

## Packages

Dependencies:

- Every external version lives once, in the root `workspaces.catalog`. In a package, write
  `"catalog:"` for an external dependency and `"workspace:*"` for an internal one.
- Pin exact versions, with no `^` or `~` ranges. `bun add` saves exact versions, so the rule covers
  hand-written edits.
- When you add, change or remove a release-age exclude in `bunfig.toml`, or an override or an audit
  ignore in the root `package.json`, follow the "Dependency exceptions" rule in the `ci-design`
  skill.
- Give every first-party package that `bun.lock` installs, such as `@zgeoff/std`, a release-age
  exclude, by the "First-party packages" rule in the `ci-design` skill.
- Run `bun x @zgeoff/chex dependency-gates` to check release-age excludes, overrides and audit
  ignores. CI runs it in the PR checks and the weekly dependency-health job.
- TypeScript is version 7, with no `baseUrl` and no path aliases, so write each import relative to
  the importing file.

Boundaries:

- `bun run boundaries` checks each import against the tags in each project's `turbo.json` and the
  rules in the root `turbo.json`. It also flags an import of a package missing from the importer's
  `package.json`.
- Never import a `service` or an `app` from a `lib`, or an `app` from a `service`, even
  transitively.
- Import a project tagged `server-only` only from a `service` or another `server-only` project. The
  check follows dependents transitively, so no package that the root manifest or an app depends on
  may import one.
- `bun run boundaries` reads the filesystem and ignores `.gitignore`, so run it on a clean tree:
  stale `dist/` or `styled-system/` output reads as source.

Repo scripts:

- Put the entrypoints in `scripts/src/bin/`, as thin shells that sequence I/O and exit codes. Root
  `package.json` scripts run them with plain `bun`.
- Put the logic in `scripts/src/<domain>/`, and only domain-free pieces in `scripts/src/utils/`.
  Keep decision logic pure, data in and findings out, with tests beside it.
- Put a tool that imports a `server-only` package in its own `server-only` package with its own
  `src/bin/`, such as `libs/testing/qa-account`. The root manifest and `apps/web` depend on
  `@vers/scripts`, and the boundaries check follows that edge.

## Commands

- Rerun the test files you're working on by naming them with `bun test <file>`. The pre-push hook
  runs the related tests of the files you push, so don't run `bun run test:related` by hand first.
  Leave folders, packages and whole suites to CI, because on a small host they are slow and can time
  out tests your change didn't break. `bun run test`, `bun run build` and `bun run e2e` run through
  turbo, and CI runs them.
- Run every JS and TS package's unit and integration tests on `bun test`, and the Playwright suites
  in `apps/web/e2e/` on Playwright; never add vitest. Start `bun run pg:test-container:start` before
  a postgres-backed suite.
- CI fails a run when any `bun test` test takes longer than 5 s, whatever timeout the test sets. On
  CI each package's `bun test` writes a JUnit report, and `bun run test:check-slow` reads every
  report and lists the slowest tests.
- `bun test` reads `bunfig.toml` from the working directory and never merges it up. A root-invoked
  `bun test <file>` still resolves the jest-extended matchers from the root preload.
- A bare `bun run lint` or `bun run typecheck` refuses outside CI. To check your work before a push,
  lint named files with `bun run lint <file>...`, or typecheck one project with
  `bun run typecheck --filter=@vers/<name>`, or run `bun run typecheck` in one package's folder.
- Leave `bun run lint:full`, the type-aware lint, to CI. It runs codegen and typegen first, because
  without the generated output those imports degrade to `any` and the unsafe rules report hundreds
  of false violations. It can run out of memory on a small host.
- Run `bun run format` from the repo root. The codemod reads its exclusions from the working
  directory.
- `bun run deadcode` runs knip, which also needs the codegen output. When knip can't see a
  dependency, add a `knip.json` ignore for it in the PR that adds the dependency.
- lefthook fixes the staged files before a commit. Before a push, it checks the formatting, lints
  the files you changed, typechecks one project at a time, runs the docs checks on a changed doc and
  runs the related tests of the files you changed. Fix what it reports. Run the docs checks when a
  skill you load says to. CI runs the rest.
- `apps/bugsink` is Python. Its `test:adapter` script runs `pytest` under `uv`, outside the Bun
  graph.
- The `bun run qa:*` scripts drive manual QA: a QA account, the verification inbox, a debug Chrome,
  and a cold fleet. `docs/runbooks/qa.md` covers them.

## Error handling

Before you add or change a failure path, read `docs/architecture/services/error-handling.md` for the
taxonomy, the status rules, trace context and the reporting split.

- In a procedure handler, throw only its typed `opts.errors.*` constructors or `invariant()`. Add no
  try/catch for logging or reporting to a handler, because the central `onError` interceptor in
  `createService` does that.
- Build every contract `.errors({…})` map with `defineErrors` from `@vers/contract-base`. Give a
  code outside oRPC's canonical set an explicit `status`; its `defineErrors` entry is its registry.
  Name such a code `NOUN_PROBLEM`.
- In a client, narrow on `code` through `isDefinedError` or `safe` and act on `data` fields, never
  on `message` strings.
- The Sentry SDK is the only path to the error backend, and LogTape is a log sink only. Never wire a
  log transport to the error backend. Never call `captureException` in code that the central hooks
  already cover: the service interceptor, the query caches and the root error boundary.
- In app-web, return `submission.reply()` from form validation, and throw `redirect()` or a
  `Response` for navigation and access control. Let a fault throw and land on a route
  `errorComponent`.
- Retry policy is central in `buildQueryClient`. Override `retry` on one query only for a reason the
  default policy cannot express.

## Metrics

When your work adds a pipeline, queue, worker or failure path, land it with the OpenTelemetry
metrics that make it observable. Read `docs/architecture/platform/observability.md` before you add
an instrument.

- Define an instrument in its owning package through the global metrics API (`metrics.getMeter` from
  `@opentelemetry/api`). Never construct, receive or stop a meter provider in domain code, because
  the service scaffold owns that lifecycle.
- Name a metric `vers.<domain>.<measure>`. Write attributes in snake_case with closed value sets,
  never unbounded values such as per-entity IDs.
- Record a rare, meaningful event as a counter at the site that decides it, in a `record-*.ts`
  module. Report state that lives in the database through observable gauges: one batch callback per
  package and one snapshot query per collection. Catch and log their failures, and never throw them.
- An instrument's `description` and `unit` in its definition are its registry, so add no doc row for
  a new instrument.

## Analytics

Before you add or reshape an analytics event, read `docs/architecture/analytics.md` for both
streams, the event registry and the privacy stance.

- When a player-facing flow's completion is an acquisition-funnel step, fire a curated Umami web
  analytics event through `sendAnalyticsEvent`. Put no personal data and no user or avatar keys in
  it.
- When a game flow's outcome feeds funnels, retention or progression analysis, fire a curated
  Tinybird product event through `emitProductEvent`.
- Name a product event in snake_case `noun_pastparticiple`, such as `activity_started`. Make its
  properties the IDs of the entities it is about. The server stamps identity from the caller's
  session, so never put user or session keys in a client payload.
- Land a new product event in one PR with its entry in the `@vers/product-analytics` registry types,
  its arm in app-web's ingest schema, any new column in
  `infra/tinybird/datasources/product_events.datasource`, and its row in the registry table in
  `docs/architecture/analytics.md`.
- Never await `emitProductEvent`, and never gate a flow on it. Fire it only for something that has
  already happened, such as a service response, a worker broadcast or a completed client transition,
  never for an intent.

## Env files

A service's env contract is the `envShape` it passes to `createService`, merged with the shared
`baseEnvSchema` and validated against `process.env` at boot.

- When a project needs a local `.env`, commit a `.env.example` with its keys. `bun run env:pull`
  pulls the real values from 1Password. Never commit a `.env` file.
- Commit each service's key lists as `env-contract.generated.json`, and regenerate it with
  `bun run env:contract`, because CI fails on a stale one. CI also fails on a required key missing
  from the service's dev env files, the compose stacks, or the app's Fly env and secrets.
- List in `secrets-manifest.json`, by name, each 1Password vault, item and field that `.mcp.json`,
  the workflows and `infra/` read. Never list a value. `bun run secrets:check` runs in CI and fails
  on an `op://` reference the manifest lacks, and on a listed field that nothing reads. It also
  fails on any `op://` that is not exactly `op://<vault>/<item>/<field>`, each segment of letters,
  digits, `_`, `.` and `-`, so a name with a space and a field under a section both fail.

## Deploys

`bun run deploy` drives every Fly rollout from `deploy.config.ts`, and `deploy verify` checks that
the apps a run deployed are online and current. Read `docs/architecture/platform/deployment.md`
before you change a rollout or a secret, and `docs/architecture/platform/container-builds.md` before
you change a container build.

- Database migrations run in their own `migrate` job, once per green push to `main`, and that job is
  never cancelled. They never run per service, because every service shares one database.
- The release jobs of `main.yml` target the `release` GitHub environment, which admits `main` alone,
  and read every production credential from it. Repo-level secrets hold only what tests need.

## Postgres access (MCP)

The `postgres` MCP server exposes a production source and a dev source. Read
`docs/architecture/platform/database.md` before you connect to or provision the database.

- `execute_sql_prod` and `search_objects_prod` query production read-only. The tool and the role
  both refuse writes.
- `execute_sql_dev` and `search_objects_dev` reach a throwaway database cloned for the current
  worktree on first use: migrated, seeded, and open to reads and writes.
- Never point a test at the dev database. Postgres-backed suites own the local test container.
- After you remove a worktree, `bun run pg:dev:sweep` drops its database.
  `bun run pg:dev:refresh-base` rebuilds the clone template when the seed data changes.
