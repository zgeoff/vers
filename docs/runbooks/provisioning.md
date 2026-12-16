# Rebuild production

Rebuild vers after losing its Neon project or Fly fleet. Reuse any surviving resources and restore
from backup when you have production data to recover. Keep the existing key roots with the data they
serve. See [Rollouts](../architecture/platform/rollouts.md) for release behavior and recovery after
cutover.

1. Confirm the target Neon project, Fly org and Pulumi stack with the owner. Get approval before
   replacing resources or opening the rebuilt fleet to traffic. Have the owner unlock 1Password or
   grant missing provider access. Use the existing state backend and the credentials in the
   [infra prerequisites](./infra.md#prerequisites). If a resource still exists at the provider but
   is missing from Pulumi state, reconcile the resource into the stack before applying.

2. If the Neon project is missing, use Pulumi's `--target` to select the Neon resources in
   `infra/neon.ts`. Pulumi evaluates the whole program even with targets. For this run, set any
   unresolved GitHub secret inputs in the local environment file to nonempty placeholders, including
   `DATABASE_URL`, `FLY_API_TOKEN` and `NEON_BACKUP_API_KEY`. Set the required
   `vers-infra:serviceAuthJWKS` stack config. Keep the placeholders local because they would break a
   release if written to GitHub. Apply only if the preview shows changes limited to those Neon
   resources. Resume a failed apply against the same stack after checking which resources it
   created.

3. Restore or create the `vers` database on Neon `main`. If `dev` branched before the database
   existed, create `vers` there too. Use the fields in `infra/.env.example` to store the direct
   production connection URL and create the project-scoped backup API key. Preflight queries the
   content and engine registries before the workflow can migrate. If either registry is missing, run
   `bun run db:migrate:production` before the first release with the direct `DATABASE_URL`,
   `NEON_API_KEY` and `NEON_PROJECT_ID`. For the backup name, set `GITHUB_SHA` to the checkout
   commit, `GITHUB_RUN_ID` to a unique bootstrap label and `GITHUB_RUN_ATTEMPT` to the attempt
   number. The command backs up the database before migrating. If the command fails, check what
   persisted before retrying. To roll back, follow [Database restore](./database-restore.md). On a
   blank database, migrations publish content. Deploy replay in step 9 to register the engine that
   preflight checks.

4. Create missing Fly apps from `deploy.config.ts` and allocate public addresses for the public
   apps. Cutover allocates private Flycast addresses when the private apps exist. Create the Fly org
   deploy token and save it in the vault field referenced in `infra/.env.example`. If app creation
   or address allocation fails, check Fly for the result before retrying.

5. Recover both root sets from the `key-roots` item in the `vers` vault before staging
   `ROLL_KEY_ROOTS` and `SCOPE_SECRET_ROOTS`. If you lose a root or change its value under an
   existing version, you can break replay or change derived secrets for existing data. Generate
   initial roots only after confirming that neither root set exists and no data depends on them. If
   the vault read fails, resolve access or recover the roots before proceeding. Keep each issuer's
   signing key paired with its public key in the shared JWKS. Stage the required secrets using the
   apps' environment contracts and Fly config. If staging stops partway through, finish with the
   same keys.

6. Restore Bugsink and Umami with their own Neon databases before you point the web build at them.
   If you lost those databases, start both apps manually before the first release. For an empty
   Bugsink database, use the first-boot admin secret and unset it after login. Restrict access to a
   fresh Umami instance until you change the default admin password it exposes. Recreate missing
   Bugsink projects and update the apps' DSNs and the web build's `VITE_SENTRY_DSN`. Update the
   Umami website ID in the `Main` image build if it changed.

7. Have the owner merge any required Pulumi program changes, such as the web Sentry DSN. Replace the
   local placeholders with real inputs and preview the full stack from the updated `main`. Get the
   owner's approval for any deletion, replacement or change that points public DNS at the rebuilt
   app. Apply and record that revision as described in the
   [infra runbook](./infra.md#answer-a-held-apply). Attach any missing Fly certificates for the
   public hostnames. Stage the Axiom ingest settings after the datasets and token exist.

8. Before starting the release, set the GitHub `release` environment variables `VITE_SENTRY_DSN`,
   `SERVICE_AUTH_JWKS` and `NEON_PROJECT_ID`. Set its secrets `DATABASE_URL`, `FLY_API_TOKEN`,
   `SENTRY_AUTH_TOKEN`, `DISCORD_WEBHOOK_URL` and `OP_SERVICE_ACCOUNT_TOKEN`. Pulumi sets
   `NEON_API_KEY` in `release` and directs its other environment inputs to `production`. Keep the
   test dotenv secrets at repository scope.

9. Once the apps, secrets and migrated database are ready, push to `main` to start the release. If
   preflight fails on engine coverage, get the owner's approval to deploy replay from that run's
   image. You will change the replay fleet before the full-stack tests pass. From the same revision,
   run `bun run deploy cutover --app vers-service-replay` with Fly access, `DATABASE_URL`,
   `SERVICE_AUTH_JWKS` and the `IMAGE_REFS` JSON pinned by that run's manifest job. If the job
   output is unavailable, use Docker Buildx and `bun run deploy images` from that revision with the
   owner's approval because the tags can point to different digests. If cutover creates the provider
   app but fails to allocate its private Flycast address, allocate the address before retrying. Once
   `bun run deploy preflight` passes, rerun the failed jobs in `Main`. If the rollout stops partway
   through, use the failed job and
   [cutover recovery](../architecture/platform/rollouts.md#cutover-and-rollback) to resume.

10. Restore agent database access after migration. As the database owner on `main`, grant `mcp_ro`
    usage on `public` and select on its existing and future tables. Set its default transactions to
    read-only. On `dev`, grant `mcp_dev` the `CREATEDB` role attribute. Store the direct,
    TLS-verified DSNs in the `vers` vault under `neon-mcp-ro` and `neon-mcp-dev`. Update the vault
    DSN if you reset either role's password. The template refresh drops `dev_base` and disconnects
    its clients. Confirm that the dev DSN points to `dev` before running
    `bun run pg:dev:refresh-base`. If the refresh fails partway through, fix the cause and run it
    again.
