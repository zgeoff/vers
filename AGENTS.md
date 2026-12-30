# Agent Guidelines

## Vision

Aim every design, build and review decision at these goals:

- vers is an idle game with the depth of an ARPG: builds, loot and systems you can sink months into.
- vers is multiplayer: you trade with, fight and rank against other players.
- Your character keeps playing while you're away, and that progress counts as much as the progress
  you watch.
- Every player's progress is real, so a trade, a fight or a place on a leaderboard means something.
- The systems combine, so players find builds and strategies nobody designed.

Design and change vers as if it had no users. Keep no backwards compatibility for stored formats or
existing game data, in production too. When you change what stored play means in the new core,
follow [Wiping saved avatars](docs/design/avatar-chain/switch.md#wiping-saved-avatars). Keep the
player accounts, which the switch copies. Never write a migration that deletes data from the
production Postgres database unless the owner asks for it.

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

## Avatar chain

Follow the [avatar chain architecture](docs/design/avatar-chain/architecture.md) for the rebuild.
Until the switch, use the legacy rules below for folders listed under `old` in `walls.json`.

| Area                 | Owns                                                   | A mistake                | May import                                |
| -------------------- | ------------------------------------------------------ | ------------------------ | ----------------------------------------- |
| `modules/simulation` | Fights, hits, stats, the avatar, what an item is       | Breaks old play for good | `simulation`, `libs`                      |
| `modules/ownership`  | The ledger: every item, every counted thing, all holds | Can't be undone          | `item`, `libs`                            |
| `modules/play`       | The game's own code: play, pay and reports             | Stops every player's pay | `simulation`, `ledger`, `libs`            |
| `modules/replay`     | Playing a fight again, in a thread that can be ended   | Stops all pay online     | `simulation`, `libs`                      |
| `modules/keys`       | Making a loot key from the root                        | Gives away later drops   | `libs`                                    |
| `modules/device`     | Playing, saving and sending on the device              | Loses unsent play        | `simulation`, `libs`                      |
| `modules/solo`       | Quests, crafting, a shop, and the kit for features     | Is fixed tomorrow        | `ledger`, `item`, `libs`                  |
| `modules/online`     | The market, guilds, ladders                            | Is fixed tomorrow        | The same, and the kit                     |
| `modules/accounts`   | Sign-in, sessions, signing a player's yes              | Is ordinary              | `libs`                                    |
| `libs`               | Names, exact JSON, hashes and rolls, a yes, the report | Reaches everyone         | `libs`                                    |
| `adapters`           | One outside system each                                | Stays inside it          | The module that declares its port, `libs` |
| `services`, `apps`   | Start-up code. The workshop is an app                  | Stops one service        | Everything but each other                 |
| `testing`            | The simulator of `bun verify`, and other test tools    | Lets a fault through     | Everything, and only tests import it      |

Name each package `@vers/<leaf>` and each service `@vers/service-<leaf>`. Keep the old keys and
replay services under their `-old` names until the switch. Read
[services.md](docs/design/avatar-chain/services.md) for settings, startup and shutdown. Read the
environment at the service entry point and pass the parts into the module's start function.

Follow [the walls](docs/design/avatar-chain/walls.md) for imports and dependencies. Keep server code
out of pages. Put tools that start services in `testing/`. Run `bun run walls --write` to regenerate
the lists and `walls.json`. Review the diff. Run `bun run walls` before you push.

### Feature shape

```text
modules/solo/<name>/
  src/index.ts       export create<Name>, its only value, and any types
  src/contract.ts    expose the calls through @vers/<name>/contract
  src/examples.ts    expose examples to tests through @vers/<name>/examples
apps/web/src/features/<name>/     keep the screens here
```

Use the same layout for online features. Keep content in the factory that `src/index.ts` exports.
Start every feature from the service's generated list. Never add a start file to a feature.

For an effect, omit the contract. Export only `create<Name>()` as a value from `src/index.ts`.
Export `examples()` from `src/examples.ts` for tests. Return a fresh value from each call to either
function.

### When something is missing

1. When only your feature needs the behaviour, keep it there.
2. When two features need to interact, put the integration in a third folder named for both, such as
   `guild-and-market`.
3. When the core lacks the behaviour, change the core in a separate pull request. One feature is
   enough reason. The overseer reviews the change and asks the owner about each new event, ledger
   move or item field.
4. Until the core supports the behaviour, leave it out and say so in the feature pull request's
   title. Never fake it.

## Repo structure for legacy packages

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
  design/          what is designed and not built yet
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

Follow these import rules for legacy packages.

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
- When a legacy tool imports a `server-only` package, give the tool its own `server-only` package
  with a `src/bin/` directory, as in `libs/testing/qa-account`. The boundaries check follows imports
  through `@vers/scripts` because the root manifest and `apps/web` depend on it.

## Commands

- Rerun the test files you're working on with `bun test <file>`. Leave `bun run test:related` to the
  pre-push hook. For a new suite, name its files in the parallel run required by `project-testing`.
  Leave folder, package and repo-wide runs to CI because unrelated tests can time out on a small
  host. CI runs `bun run test`, `bun run build` and `bun run e2e` through turbo.
- Run unit and integration tests in every JS and TS package with `bun test`. Run the suites in
  `apps/web/e2e/` and `apps/offline/e2e/` with Playwright. Never add vitest. Start
  `bun run pg:test-container:start` before a postgres-backed suite.
- CI fails a run when any `bun test` test takes longer than 5 s, whatever timeout the test sets. On
  CI each package's `bun test` writes a JUnit report, and `bun run test:check-slow` reads every
  report and lists the slowest tests.
- `bun test` reads `bunfig.toml` from the working directory and never merges it up. A root-invoked
  `bun test <file>` still resolves the jest-extended matchers from the root preload.
- Run `bun run lint` and `bun run typecheck` over the whole repo before a push. `bun run lint` is
  plain oxlint, so it is safe on a small host. `bun run typecheck` generates the code it reads, then
  runs `tsrs --fast` twice: over `tsconfig.json`, then over `tsconfig.web.json` for browser code.
  When you add a package that uses browser types, move it from the first config to the second.
- A global that one package declares reaches every package in the same typecheck pass.
  `bun run lint:full` checks each file under the nearest `tsconfig.json`, so it catches a use of
  another package's global.
- Leave `bun run lint:full` to CI. It runs codegen and typegen first, then the type-aware oxlint
  pass over the whole tree, which can run out of memory on a small host. Without the generated
  output, those imports degrade to `any` and the unsafe rules report hundreds of false violations.
- Run `bun run format` from the repo root. The codemod reads its exclusions from the working
  directory.
- `bun run deadcode` runs knip, which also needs the codegen output. When knip can't see a
  dependency, add a `knip.json` ignore for it in the PR that adds the dependency.
- lefthook fixes the staged files before a commit. Before a push, it checks the formatting, lints
  the files you changed, typechecks the whole repo, runs the docs checks on a changed doc and runs
  the related tests of the files you changed. Fix what it reports. Run the docs checks when a skill
  you load says to. CI runs the rest.
- `apps/bugsink` is Python. Its `test:adapter` script runs `pytest` under `uv`, outside the Bun
  graph.
- The `bun run qa:*` scripts drive manual QA: a QA account, the verification inbox, a debug Chrome,
  and a cold fleet. `docs/runbooks/qa.md` covers them.

## Error handling in legacy packages

- In a procedure handler, throw only its typed `opts.errors.*` constructors or `invariant()`. Add no
  try/catch for logging or reporting to a handler, because the central `onError` interceptor in
  `createService` does that.
- Build every contract `.errors({…})` map with `defineErrors` from `@vers/contract-base`. Give a
  code outside oRPC's canonical set its status in `ERROR_STATUS_MAP`, in the same package. Name such
  a code `NOUN_PROBLEM`.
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
metrics that make it observable.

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

- When a player-facing flow's completion is an acquisition-funnel step, fire a curated Umami web
  analytics event through `sendAnalyticsEvent`. Put no personal data and no user or avatar keys in
  it.
- When a game flow's outcome feeds funnels, retention or progression analysis, fire a curated
  Tinybird product event through `emitProductEvent`.
- Name a product event in snake_case `noun_pastparticiple`, such as `activity_started`. Make its
  properties the IDs of the entities it is about. The server stamps identity from the caller's
  session, so never put user or session keys in a client payload.
- Land a new product event in one PR with its entry in the `@vers/product-analytics` registry types,
  its arm in app-web's ingest schema, and any new column in
  `infra/tinybird/datasources/product_events.datasource`.
- Never await `emitProductEvent`, and never gate a flow on it. Fire it only for something that has
  already happened, such as a service response, a worker broadcast or a completed client transition,
  never for an intent.

## Environment files for legacy packages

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

## Legacy package deployments

`bun run deploy` drives every Fly rollout from `deploy.config.ts`, and `deploy verify` checks that
the apps a run deployed are online and current.

- Database migrations run in their own `migrate` job, once per green push to `main`, and that job is
  never cancelled. They never run per service, because every service shares one database.
- The release jobs of `main.yml` target the `release` GitHub environment, which admits `main` alone,
  and read every production credential from it. Repo-level secrets hold only what tests need.

## Postgres access (MCP)

The `postgres` MCP server exposes a production source and a dev source.

- `execute_sql_prod` and `search_objects_prod` query production read-only. The tool and the role
  both refuse writes.
- `execute_sql_dev` and `search_objects_dev` reach a throwaway database cloned for the current
  worktree on first use: migrated, seeded, and open to reads and writes.
- Never point a test at the dev database. Postgres-backed suites own the local test container.
- After you remove a worktree, `bun run pg:dev:sweep` drops its database.
  `bun run pg:dev:refresh-base` rebuilds the clone template when the seed data changes.
