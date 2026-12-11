# Infra

How the vers-infra Pulumi program in `infra/` is set up and deployed, its own credentials and
commands, and what each of its resource sets keeps out of code. For the order in which the platform
comes up, see [Provisioning](./provisioning.md).

## Resource sets

- `index.ts` — apex and `www` records pointing `versidle.com` at the Fly web app, DNS-only so Fly
  serves TLS, plus the Resend records: the sending set for `transactional.versidle.com` and the
  receiving MX for `qa.versidle.com`, the domain QA test inboxes live on.
- `axiom.ts` — the Axiom resource set: the `vers-*` datasets, the ingest and query API tokens, the
  threshold monitors, the Discord alarms notifier, and the dashboards. For what the monitors and
  instruments watch, see the registries in
  [observability](../architecture/platform/observability.md). Token secret values live in 1Password,
  out of code; stack state holds sensitive outputs encrypted. Any change to a token's arguments
  regenerates its secret, so after a scope edit, update the vault item and the dependent Fly secrets
  within the 48-hour rotation grace window. The provider's own credential is console-managed: a
  token cannot rotate itself without invalidating the session doing the rotating.
- `neon.ts` — the Neon layer: the `vers` project, its `main` and `dev` branches with their compute
  endpoints, and the `mcp_ro` and `mcp_dev` roles. Databases, schemas, and migrations stay with the
  migration pipeline. Each role's in-database grants are SQL applied per the
  [provisioning](./provisioning.md) steps, because the Neon API models role existence and not
  privileges. Role passwords are Neon-generated secret outputs held in encrypted stack state. The
  provider's own API key is console-managed, for the same reason as the Axiom token.
- `github.ts` — the zgeoff/vers repo configuration: the label set, retained until its removal and
  kept on GitHub when the resource goes, the `main protection` branch ruleset, the `production`
  environment, the Actions variables, and the Actions secrets. Variables are repo- and
  environment-scoped. The service-auth public key value comes from encrypted stack config, and the
  rest sit in code. Secret values resolve from the `vers-ci` vault as environment variables at run
  time. The `NEON_API_KEY` Actions secret that the migrate job's backup reads from the `release`
  environment is a key scoped to the `vers` Neon project, read from the `neon-vers-prod-backup` item
  as `NEON_BACKUP_API_KEY`. The program pushes that secret to `release`. It still declares the other
  secrets of the release jobs in a `production` environment, until the move to `release` lands. The
  backup key is not the org key the program itself runs with ([prerequisites](#prerequisites)).
  GitHub never returns a secret's value, so the vault stays the source of truth and the program
  pushes from it. Manage these in the console, where they don't count as drift: milestones and
  project boards, which hold planning state; the provider's own PAT, for the same reason as the
  Axiom token; and the service-account tokens that the resolution itself authenticates with, such as
  `OP_SERVICE_ACCOUNT_TOKEN` in the `release` environment for the apply and the weekly drift check.
  No repository secret holds that token.
- `sdks/axiom/`, `sdks/neon/` — committed TypeScript SDKs generated from the bridged Terraform
  providers. `pulumi package add terraform-provider axiomhq/axiom 1.6.2` and
  `pulumi package add terraform-provider kislerdm/neon 0.13.0` regenerate them, and `Pulumi.yaml`
  pins both versions.

## Prerequisites

- `op` authenticated (service account: `OP_SERVICE_ACCOUNT_TOKEN` in the environment).
- `versidle.com` added to Cloudflare, with the registrar's nameservers pointed at the pair
  Cloudflare assigns. DNS records attach to a zone, so this comes first.
- An Axiom API token (the `iac-token` field on the `vers-ci` vault's `axiom` item) with org-level
  create/read/update/delete on monitors, notifiers, dashboards, datasets, and API tokens, plus query
  permission on all datasets — Axiom rejects monitor writes unless the token can query every dataset
  the monitor's APL references.
- A GitHub fine-grained PAT (the `github-token` field on the `vers-ci` vault's `vers-infra` item)
  scoped to the zgeoff/vers repository with read/write on Administration, Environments, Issues,
  Secrets, Variables, and Webhooks.
- A Neon org API key (the `api-key` field on the `vers-ci` vault's `neon` item, read as
  `NEON_API_KEY`) that manages projects, branches, endpoints, and roles in the `vers` org.

## One-time setup

Run these from `infra/`. Create the state bucket, `vers-pulumi-state`, the value of
`R2_STATE_BUCKET`:

```sh
op run --env-file=.env -- sh -c 'curl -fsS -X POST \
  "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/r2/buckets" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H "Content-Type: application/json" \
  --data "{\"name\":\"$R2_STATE_BUCKET\"}"'
```

Point Pulumi at the R2 backend and record the zone id (Cloudflare dashboard → versidle.com →
Overview → Zone ID):

```sh
op run --env-file=.env -- sh -c 'pulumi login \
  "s3://$R2_STATE_BUCKET?endpoint=$CLOUDFLARE_ACCOUNT_ID.r2.cloudflarestorage.com&region=auto&s3ForcePathStyle=true"'
op run --env-file=.env -- pulumi config set vers-infra:zoneId <zone-id> --stack prod
```

The Cloudflare token needs `Zone → DNS → Edit` (versidle.com) and
`Account → Workers R2 Storage → Edit`; the R2 S3 keys authenticate the state backend.

## Deploy

The `infra` job of the `Main` workflow applies each merge to `main` that changes the program. Each
run first runs a drift check: a preview of the last applied commit, which a deployment of the
`infra-prod` environment records. The run's guard holds a plan that deletes or replaces a resource,
or that follows a failed drift check. For the job, the guard and drift, see
[Infra deploys](../architecture/platform/infra-deploys.md).

### Preview a change before you merge

CI never previews a pull request's change, because the preview would run the branch's code with
every production credential. The local preview runs it with those credentials too, so review the
branch's commits and any dependency it changes before you run it. Then preview it from the branch,
in `infra/`:

```sh
op run --env-file=.env.example -- bun ../scripts/src/bin/pulumi-stack.ts preview --refresh --diff
```

The wrapper points Pulumi at the R2 state backend and the `prod` stack, as CI does, so the preview
needs no local `.env` and no `pulumi login`. Expect only the changes the pull request means to make,
and summarize them in the pull request's description. When the plan deletes or replaces a resource,
the guard holds the apply after the merge, and you answer the hold as the next section says.

### Answer a held apply

A held run applies nothing and ends green. Discord shows `[infra] prod apply held for a person`, and
the run's summary lists each reason under `Apply plan (prod)`.

1. From `infra/` in a clean checkout of `main`, show each change in full:

   ```sh
   bun run preview -- --refresh --diff
   ```

   Expect: a change on each resource that the reasons name.

2. When you keep a drifted resource's console change, merge a pull request that adds the change to
   the program. Expect: that merge's run holds too, because its drift check still finds the drift.
3. Make sure no run holds the stack, then apply from the same checkout:

   ```sh
   gh run list --workflow main.yml --status in_progress
   bun run up -- --refresh
   ```

   Expect: no run in the list, which could apply or preview at the same time. When the list shows a
   run, wait for it to end. The apply reverts each console change that the program lacks, and
   whatever the guard found about deletes, replaces and drift. Expect: the preview that `up` prints
   matches step 1, and a later `bun run preview -- --refresh --expect-no-changes` shows no change.

4. Record the apply, so the next run previews against the commit that the stack now matches:

   ```sh
   GITHUB_TOKEN=$(gh auth token) GITHUB_REPOSITORY=zgeoff/vers GITHUB_API_URL=https://api.github.com \
     GITHUB_SHA=$(git rev-parse HEAD) bun run ci:infra-record-applied
   ```

   Expect: `recorded that the prod stack of infra/ matches` and the commit. Without the record, the
   next run's drift check finds the changes you applied and holds its plan.

To drop a held change instead, merge a pull request that reverts it. The revert's run previews
against the last applied commit, which never held the change, so its plan shows nothing to revert.

### Recover a failed apply

A failed run posts `[CI] critical — main pipeline failed`, with `infra` among the failed jobs. Read
the error under `Apply (prod)` in the run's summary, then act on its cause:

| Cause                                        | Action                                                                        |
| -------------------------------------------- | ----------------------------------------------------------------------------- |
| a provider's 5xx answer or a network timeout | re-run the failed `infra` job of the run                                      |
| an error in the program                      | merge a fix in a pull request; apply its plan as steps 3 and 4 above, if held |
| `the stack is currently locked`              | [clear the stale lock](#clear-a-stale-lock)                                   |

A failed apply records nothing, so the stack stays out of step with the commit it tried to apply.
The fix's plan includes the failed change, and the guard holds it only when that change deletes or
replaces a resource.

### Clear a stale lock

An apply that hit the job's 30-minute timeout leaves Pulumi's lock on the state, and every later run
fails with `the stack is currently locked`.

1. List the runs in progress:

   ```sh
   gh run list --workflow main.yml --status in_progress
   ```

   Expect: no runs. When the list shows a run, wait for it to end.

2. From `infra/`, clear the lock:

   ```sh
   op run --env-file=.env -- pulumi cancel --stack prod --yes
   ```

   Expect: exit 0.

3. Re-run the failed `infra` job of the run, or apply as steps 3 and 4 of the held apply show.

## TLS for the hostnames

Once the records exist, let Fly serve TLS for the hostnames:

```sh
fly certs add versidle.com -a vers-app-web
fly certs add www.versidle.com -a vers-app-web
```
