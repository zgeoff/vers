# Infra

Preview Pulumi changes locally before merging. If GitHub Actions holds an apply, check the plan
summary. If an apply or drift check fails, check the failed step's output. Check for other stack
operations before you run a local preview or apply.

After the required jobs for a push to `main` have passed or been skipped,
[Main](../../.github/workflows/main.yml) checks for infrastructure changes since the last recorded
apply. If no apply is on record, the workflow plans against the commit before the push. It applies
only after a clean baseline preview and guard approval.
[`infra-drift`](../../.github/workflows/infra-drift.yml) checks `main` weekly or on manual dispatch.
Both jobs use the `release` environment.

## Prerequisites

Install Bun, Pulumi and the workspace dependencies. Use `gh` to record a manual apply. Use 1Password
to resolve the references in `infra/.env.example`. If you lack access, have the owner authenticate.
Use an Axiom provider credential with permission to manage datasets, tokens, monitors, notifiers,
and dashboards and to query the datasets used by monitors.

## Preview a change before you merge

1. Review the branch's code and dependency changes before previewing because the preview runs branch
   code with production credentials.
2. [Check for other stack operations](#check-for-other-stack-operations). From `infra/`, preview the
   branch.

   ```sh
   op run --env-file=.env.example -- bun ../scripts/src/bin/pulumi-stack.ts preview --refresh --diff
   ```

3. Compare the diff with the intended change. Resolve unexpected changes before asking the owner to
   merge. If the change rotates an Axiom token, confirm before merging that the owner can update the
   1Password field and roll out any dependent Fly secret before the old token expires.

## Check for other stack operations

1. Check active and queued runs of `main.yml` and `infra-drift.yml` on `main`. Wait for any run that
   can reach the stack to finish. Local commands run outside the GitHub Actions queue, so a local
   preview can read a stack before an apply finishes.
2. Check for other manual operations. Coordinate with the owner to avoid running manual writes
   during merges, workflow dispatches, reruns, or the scheduled drift check.

## Answer a held apply

Even if the run is green, look under `Apply plan (prod)` in the `Deploy infra` summary to see why
GitHub Actions held the apply. For a drift failure, check the failed step's output for resource
changes or preview errors.

1. Decide with the owner which state to keep. To keep a console change, put it in the program and
   have the owner merge it first. To drop a held code change, have the owner merge a revert.
2. Start from a clean checkout of the latest `main`.
   [Check for other stack operations](#check-for-other-stack-operations) and run the local preview
   from `infra/`. Compare the live diff with the intended state even if GitHub Actions held the
   apply again after the merge.
3. Get the owner's approval for the diff because an apply can erase console changes or delete
   resources and their data. From `infra/`, run the interactive update. Confirm only if the update's
   preview matches the approved diff.

   ```sh
   op run --env-file=.env.example -- sh -c '
     export PULUMI_BACKEND_URL="s3://${R2_STATE_BUCKET}?endpoint=${CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com&region=auto&s3ForcePathStyle=true"
     exec pulumi up --stack prod --refresh --diff
   '
   ```

4. After the update succeeds, [record the manual apply](#record-a-manual-apply).

## Record a manual apply

1. If a later apply superseded the commit you applied, leave the newer record in place because the
   next run uses that record as the baseline. Otherwise,
   [check for other stack operations](#check-for-other-stack-operations) and run the local preview
   from the applied commit with `--expect-no-changes`.
2. If the preview passes, record the commit from the repo root. Use a GitHub login with permission
   to write deployments.

   ```sh
   GITHUB_TOKEN=$(gh auth token) GITHUB_REPOSITORY=zgeoff/vers GITHUB_API_URL=https://api.github.com \
     GITHUB_SHA=$(git rev-parse HEAD) bun run ci:infra-record-applied
   ```

3. Check that GitHub shows a successful `infra-prod` deployment for that commit. If recording fails
   and GitHub shows no successful deployment, start at step 1 before retrying.

## Recover a failed apply

1. Check the `Deploy infra` step logs to see whether the preview, apply, recording, or final drift
   check failed. Look for a successful `infra-prod` deployment for the run's commit because the
   final drift check can fail after the workflow records a successful apply.
2. If the stack is locked, follow [the stale lock procedure](#clear-a-stale-lock) first. If the
   apply stopped partway through,
   [check for other stack operations](#check-for-other-stack-operations) and preview the latest
   `main`. If Pulumi reports a pending operation, check whether the provider completed it before
   retrying.
3. For a transient failure, rerun the failed job if its commit is still current and the remaining
   diff is expected. For a program error, have the owner merge a fix and
   [resolve any held apply](#answer-a-held-apply). If the apply succeeded and only the record is
   missing, [verify and record the commit](#record-a-manual-apply). If the final preview found
   drift, [decide which state to keep](#answer-a-held-apply).

## Clear a stale lock

1. [Check for other stack operations](#check-for-other-stack-operations). Confirm that the operation
   that acquired the lock has ended.
2. Canceling a live update can leave production partly changed. Get the owner's approval to clear
   the lock. From `infra/`, cancel the abandoned update.

   ```sh
   op run --env-file=.env.example -- bun ../scripts/src/bin/pulumi-stack.ts cancel --yes
   ```

3. Return to [Recover a failed apply](#recover-a-failed-apply). Check the live diff before retrying
   because clearing the lock leaves any changes the interrupted update made in place.
