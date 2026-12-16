# Dev database

Develop against your worktree database on Neon `dev`. Use the local Postgres test container for
Postgres-backed tests. For production migrations, see
[rollouts](../architecture/platform/rollouts.md).

## Regenerate the TypeScript schema

1. From your worktree, run `SELECT current_database()` against the Postgres MCP `dev` source. On the
   first call, the server clones `dev_base` if needed and applies pending migrations.
2. Keep the connection URL out of output. Set `DATABASE_URL` to the dev maintenance connection URL
   with the clone name from step 1 as the database path. Without MCP, point `DATABASE_URL` at the
   existing clone and run `bun run --cwd libs/data/db db:migrate`.
3. Run an isolated copy of the workspace's `kysely-codegen` version with TypeScript 5. Run it from
   `libs/data/db` to load the column overrides. Use the same options and formatting as `db:codegen`,
   then review the schema diff.

## Rebuild the template after seed changes

The rebuild disconnects clients from `dev_base`, deletes the template and then seeds a replacement.
If you try to clone during the rebuild, you can get an error or an incomplete copy.

1. Get the owner's approval to replace the template. Pause new clones except for the one you use to
   verify the replacement.
2. Run `bun run pg:dev:refresh-base` from the repo root with 1Password access to the dev maintenance
   connection.
3. If the rebuild fails, keep clones paused, fix the error and rerun the command. If the vault read
   fails and you lack access, ask the owner to restore your access.
4. Check the seed data in a fresh worktree clone before lifting the pause. If Postgres reports that
   the template is busy, wait for the sessions using the template to end before retrying. If you got
   your clone during a failed rebuild, use a fresh clone.

## Remove old worktree databases

When you run the sweep, you permanently drop this machine's clones on Neon `dev` whose Git branches
no longer exist locally.

1. Preserve any data you need before removing the local branch.
2. After removing the worktree and branch, run `bun run pg:dev:sweep` from the repo root. If it
   stops partway, fix the error and rerun it.
