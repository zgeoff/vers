# Checkpoint archive

Read this before you turn on the checkpoint archive or restore an archived activity for an
investigation. The daily production sweep copies
[eligible checkpoint streams](../architecture/game/checkpoint-retention.md#activities-ready-to-archive)
to R2 and keeps each head row in Postgres. The sweep purges archives after 90 days, even if the
activity has been deleted.

## Enable the sweep

The workflow stops before any read while one of the four `CHECKPOINT_ARCHIVE_*` secrets is unset,
and logs a warning with each missing key. Report-only is the default: with every secret set, the
sweep logs what it would archive and purge, and writes and deletes nothing, until the
`CHECKPOINT_ARCHIVE_APPLY` repository variable is `true`. Have the repository owner read a
report-only run and approve the first writing run, because that run moves production rows out of the
database. Don't set the variable before that approval.

The archive has its own bucket and token, and never reuses the Bugsink R2 key, so a leak of either
key reaches only its own bucket. The bucket is `vers-checkpoint-archive`. Its R2 API token is scoped
to that bucket only, with object read and write, and is stored in the `r2-checkpoint-archive` item
in the `vers` 1Password vault. The four `CHECKPOINT_ARCHIVE_*` secrets in the `production`
environment of zgeoff/vers carry the endpoint
(`https://<cloudflare_account_id>.r2.cloudflarestorage.com`), the bucket name and the token's key
pair.

1. Run the workflow once in report mode:

   ```bash
   gh workflow run checkpoint-retention.yml -R zgeoff/vers
   ```

   Expect the `Sweep` step to log a line that starts with `checkpoint sweep (report only):`.

2. Send the report line to the repository owner, and wait for their approval.
3. After the approval, turn on the writes and deletes:

   ```bash
   gh variable set CHECKPOINT_ARCHIVE_APPLY --body true -R zgeoff/vers
   ```

   The next run logs a line that starts with `checkpoint sweep: archived`.

## Restore one activity

When you restore an activity, you reinsert its missing checkpoint rows and clear its archive stamp.
A later sweep in apply mode can archive the activity again.

1. Export the production `DATABASE_URL` and the four `CHECKPOINT_ARCHIVE_*` values into your shell.
2. Run the restore with the activity id:

   ```bash
   bun run checkpoints:archive restore --activity <activity_id>
   ```

   Expect `restored <row_count> row(s) of activity <activity_id>`. The output
   `✗ no archive at checkpoints/<avatar_id>/<activity_id>.jsonl.gz` means the sweep never archived
   the activity or has purged its archive. The output that starts with
   `✗ checkpoint archive — another sweep or restore holds the archive lock` means a sweep's workflow
   run or another restore is still running: wait for it to end, then run the restore again.
