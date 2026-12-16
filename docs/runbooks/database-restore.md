# Database restore

Restore the production Neon branch `main` when a forward fix cannot recover damaged data or schema.
You will roll back every database on the branch, including the game, error tracker and analytics
databases. A restore erases every write after the restore point, including settled XP, minted items,
first clears, revealed chains and new accounts. Players must sign in again after the restore. The
browser discards queued work when an activity response marks the session as superseded. Set the
restore point at most fifteen minutes before the first bad write. Aim to have players back within
one hour of the decision. Get the owner's approval for the restore point and the writes you will
erase. Before you restore production from the restore branch, revoke sessions and pass the drill on
it.

## Stop releases and choose the source

1. After a failed migration, read the failure report in `Migrate database`. If it reports that no
   migrations persisted, fix the migration and leave the database in place.
2. You will delay pending fixes by disabling releases. Get the owner's approval to disable the
   `Main` workflow and pause merges. Disable `main.yml`. Wait for every active or queued run to
   finish because those runs can reapply a migration after you restore.
3. If a migration caused the damage, find the backup branch in the `Database backup` notice for the
   run that applied the migration. Confirm the branch still exists. If the backup has expired, or if
   a running release or a write outside a migration caused the damage, choose a UTC timestamp within
   Neon's available history, just before the first bad write.
4. [Prepare a restore branch](#prepare-a-restore-branch). If the drill reports a schema error,
   compare `kysely_migration` on the restore branch and in production to find the migrations the
   restore would remove. Prepare the revert PR before retrying the drill.

## Prepare a restore branch

1. Create a branch in the production Neon project with read-write compute and no expiry. Pass the
   backup branch or UTC restore timestamp as `--parent` to `neonctl branches create`. Verify the
   branch ID and read-write endpoint in Neon.
2. You will delete all sessions and step-up state on the branch you connect to. Verify that you are
   connected to `vers` on the restore branch as `neondb_owner`. Run the transaction in `psql` with
   `ON_ERROR_STOP` enabled.

   ```sql
   BEGIN;
   DELETE FROM pending_transactions;
   DO $$ BEGIN
     IF to_regclass('public.step_up_grants') IS NOT NULL THEN
       DELETE FROM step_up_grants;
     END IF;
   END $$;
   DELETE FROM sessions;
   COMMIT;
   ```

   If the connection drops before you see `COMMIT`, reconnect to the restore branch and rerun the
   transaction. After you restore production from this branch, old sessions cannot authenticate
   requests. See [request identity](../architecture/platform/request-identity.md).

3. Find the common `GIT_SHA` on the replay service machines. If the machines disagree, resolve the
   interrupted rollout before choosing an engine for the drill. See
   [cutover and rollback](../architecture/platform/rollouts.md#cutover-and-rollback).
4. Run `bun run db:restore-drill` from the replay fleet's revision. Set `RESTORE_DRILL_ENGINE_HASH`
   from `bun run --silent deploy engine-hash` at that revision. Point `RESTORE_DRILL_DATABASE_URL`
   at the restore branch with `sslmode=verify-full` and omit `channel_binding`. If the drill cannot
   read a table or column removed by the restore, use the compatible drill from the revert PR and
   keep the fleet's engine hash. Continue only after the drill passes.

## Restore production and restart releases

1. Compare `kysely_migration` on the restore branch and in production. Open or update the revert PR
   for migrations you need to keep out and for code that depends on them. Keep the PR unmerged while
   you restore. Tell the owner which writes the restore will erase and which features will fail
   until the revert deploys. Check the branch tree with the owner before cutover. If `main` is a
   root, Neon makes the restore source its parent. Neon moves existing children to the preserved
   branch. Agree how to reconcile the tree with Pulumi, which expects `dev` under `main`. See
   [Neon's restore rules](https://neon.com/docs/postgres/backup-restore/branch-restore#how-a-restore-affects-root-branches).
2. If the source of the damage can still write, have the owner stop it before you restore. Live
   services can write while `Main` is disabled. You will interrupt database connections and erase
   every production write after the restore point. With the owner's approval, restore `main` from
   the head of the restore branch. Use `--preserve-under-name` with a unique name for the
   pre-restore state.

   ```bash
   neonctl branches restore main <restore_branch> \
     --project-id <production_project_id> --preserve-under-name <pre_restore_branch>
   ```

   If the command fails or loses its connection, check in Neon whether the restore took effect and
   whether Neon preserved the old branch before retrying. Before resuming releases, verify the
   branch tree and confirm that production and the restore source have the same migrations.

3. Check that the running replay engine has an active, unexpired row in production. A missing row
   can prevent players from starting activities. Before release preflight, confirm that the newest
   active engine covers the restored published content.

   If the row is missing, expired or pruned, get the owner's approval to reconcile the provider and
   registry. Confirm that all replay machines run the same revision and image. From that revision,
   run `bun run deploy cutover --app vers-service-replay` with Fly access, the production
   `DATABASE_URL` and `SERVICE_AUTH_JWKS`. Cutover can renew an expired or pruned row if its image
   or content version differs from the fleet's, or if the provider needs repair. Recheck the row and
   content coverage. If either check fails, keep releases paused and tell the owner what you found.
   See [simulation versions](../architecture/game/simulation-versions.md).

4. Confirm that the release commit excludes every migration that must stay out, because the next
   release can apply pending migrations. Enable `Main`, then have the owner merge the revert PR. If
   no revert is needed, rerun all jobs of the push run for the current `main` commit. The release
   uses the [rollout gates](../architecture/platform/rollouts.md#release-plan).
5. Check that the release passed and that players can sign in and start an activity. If a rollout
   stopped partway, use the
   [rollout recovery steps](../architecture/platform/rollouts.md#cutover-and-rollback). Ask the
   owner to send or approve the player notice with the restore time in UTC, the progress lost and
   the need to sign in again.
6. Keep the preserved branch for retrieving lost rows. Keep the restore source while it has
   children. Before deleting either branch, confirm that it has no children, is safe to remove and
   holds no data you still need.

## Rehearse on a disposable branch

1. Choose a point within the available Neon history. Follow
   [Prepare a restore branch](#prepare-a-restore-branch).
2. Record the drill report and how long it took from creating the branch to passing the checks.
3. You will lose the state you checked when you delete the branch. Delete the disposable drill
   branch by name.
