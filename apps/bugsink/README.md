# app-bugsink

Self-hosted [Bugsink](https://www.bugsink.com) error tracker, deployed on Fly as `vers-bugsink`.
Browser and server exceptions ingest here over the Sentry protocol: each vers app has its own
Bugsink project, and that project's DSN is the only wiring an app carries. Read this file before you
deploy, upgrade or change the `vers-bugsink` app.

This directory holds Fly config plus a thin image (`Dockerfile`) over the pinned stock
`bugsink/bugsink`, adding boto3 and the R2 storage backend below. A merge to `main` touching this
directory redeploys it. To upgrade Bugsink, bump the tag and digest on the `Dockerfile` `FROM` line.
When the build's `pip check` then fails, move the boto3 and botocore pins, in the `Dockerfile` and
`test:adapter`, to a release whose ranges admit Bugsink's own pins. A manual roll is
`fly deploy --config apps/bugsink/fly.toml`. `bugsink_conf.py` imports the stock image's config and
overrides only the file object storage, so the rest of Bugsink's env-driven settings stay
upstream's.

The Python here (`r2_storage.py`) sits outside the Bun test graph, so `@vers/bugsink` carries a
`test:adapter` script that runs its pytest suite (moto-mocked S3) under `uv`. The `python` job of
`pr.yml` runs it on changes to this directory, and the `python` job of `main.yml` runs it on every
main run.

## Storage

Event data lives in a dedicated `bugsink` database in the shared Neon project (`DATABASE_URL`
secret). No app runs a Postgres server of its own, and the machine keeps no volume. Bugsink stores
uploaded files (sourcemap artifact bundles) in the database by default. Here they go to the
Cloudflare R2 bucket `vers-bugsink-files` through `r2_storage.py` instead, which keeps those blobs
and their read traffic off Neon. Existing files move across with
`bugsink-manage migrate_to_current_objectstorage`, run on the machine over `fly ssh console`.

## Secrets

See [Secrets](./secrets.md) for the Fly secrets the app reads and where the R2 credentials live.

## Alerts

New-issue, regression, and unmute alerts post to the alarms Discord channel. Every project carries a
Discord messaging-service config pointing at the channel's incoming webhook (the
`bugsink-discord-webhook` item in the `vers` 1Password vault), and a new project gets the same
webhook added in its settings. No outgoing email is configured, so alerting is webhook-only.
Per-project alert toggles live in each Bugsink project's settings.

Bugsink's Discord messaging service renders a fixed body the app doesn't template, so these alerts
look different from the structured embed the CI path posts to the same channel (see
[Alarms](../../docs/architecture/platform/observability.md#alarms)).

## Housekeeping

The `.github/workflows/bugsink-vacuum.yml` workflow runs `bugsink-manage vacuum_files` monthly (and
on manual dispatch) to drop unused sourcemap `File`/`Chunk` rows before they accumulate in the
shared Neon database. It enqueues a snappea background task, so the run returns immediately.

The workflow wakes the app before it connects. The app suspends its only machine when idle, and
`flyctl ssh console` refuses to connect to an app with no started machine instead of waking one, so
the job first starts every machine that is not `started` and polls `flyctl machines list` until each
one is, giving up after 120s. The `production` environment's `FLY_API_TOKEN` is the deploy token,
which can start machines.

## API tokens

Mint tokens in the Bugsink UI or with `bugsink-manage create_auth_token` over `fly ssh console`. Two
exist: the MCP server's token, stored as `mcp-token` on the `bugsink` item in the `vers` 1Password
vault (read by `.mcp.json` at connect time), and CI's source-map upload token, stored as
`sentry-auth-token` on the `github-actions` item in the `vers-ci` vault, which the vers-infra Pulumi
program pushes to the `SENTRY_AUTH_TOKEN` GitHub secret.
