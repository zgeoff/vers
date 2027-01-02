# Rebuild production

Rebuild vers after losing its Fly apps or the trackers' databases. Reuse any surviving resources,
and restore from a copy when you have production data to recover. Keep the existing loot root with
the data it serves.

1. Confirm the target Fly org, Neon project and Pulumi stack with the owner. Get approval before
   replacing resources or opening the rebuilt apps to traffic. Have the owner unlock 1Password or
   grant missing provider access. Use the existing state backend and the credentials in the
   [infra prerequisites](./infra.md#prerequisites). If a resource still exists at the provider but
   is missing from Pulumi state, reconcile the resource into the stack before applying.

2. Create the Fly org deploy token, and save it in the vault field named in `infra/.env.example`.
   Then create each of these Fly apps that is missing:

   ```bash
   for app in vers-service-accounts vers-app-web vers-umami vers-bugsink; do
     fly apps create "$app" --org <fly_org>
   done
   fly volumes create accounts_data --app vers-service-accounts --region syd --size 1 --yes
   ```

   Allocate public addresses for the web app, Umami and Bugsink alone. The release gives each
   private app its address.

3. Follow [Set up the game's services](./game-services.md) to create the four apps that run the
   game, with their volumes, keys and secrets. Recover `game-loot-root` from the `vers` vault
   instead of making a new one. If you change the root, the game rolls other items for the play that
   it has yet to check. When no accounts machine runs, skip the step that copies settings from it.
   In that runbook's last step, expect the settings that you stage below and in step 5 to be
   missing.

   That runbook also stages the keys that the accounts service and the web app sign with. Stage the
   rest of their secrets yourself. For the accounts service, set each required key of its
   [`env-contract.generated.json`](../../services/accounts/env-contract.generated.json) that its
   `fly.toml` doesn't set. For the web app, set `SESSION_SECRET` to a new random value of at least
   32 characters, and the settings you need from [its env schema](../../apps/web/src/server/env.ts).
   Find the keys of the accounts service's bucket in
   [Give a service its copies](./server-files.md#give-a-service-its-copies). A service that starts
   with an empty volume fetches the newest copy of its file by itself.

4. Restore Bugsink and Umami with their own Neon databases before you point the web build at them.
   If you lost those databases, start both apps by hand before the first release. For an empty
   Bugsink database, use the first-boot admin secret and unset it after login. Restrict access to a
   fresh Umami instance until you change the default admin password it exposes. Recreate missing
   Bugsink projects and update the apps' DSNs and the web build's `VITE_SENTRY_DSN`. Update the
   Umami website ID in the `Main` image build if it changed.

5. Merge any required Pulumi program changes, such as the web Sentry DSN.
   [Preview each one](./infra.md#preview-a-change-before-you-merge) first, because a merge applies
   at once. CI applies nothing while the program matches the last recorded apply, so a lost resource
   needs an apply by hand. Preview the full stack from the updated `main`. Get the owner's approval
   for any deletion, replacement or change that points public DNS at the rebuilt app. Apply and
   record that revision as described in [Apply by hand](./infra.md#apply-by-hand). Attach any
   missing Fly certificates for the public hostnames. Once the datasets and token exist, stage
   `SENTRY_DSN` and the `OTEL_` settings on the web app and on every service except replay.

6. Before you start the release, check that the GitHub `release` environment has the variable
   `VITE_SENTRY_DSN` and the secrets `FLY_API_TOKEN`, `SENTRY_AUTH_TOKEN`, `DISCORD_WEBHOOK_URL`,
   `OP_SERVICE_ACCOUNT_TOKEN` and `RELEASE_SIGNING_KEY`.

7. Push to `main` to start the release. Expect every job of the `Main` run to pass. Then
   [run a QA pass](./qa.md#run-a-pass) against the site.
