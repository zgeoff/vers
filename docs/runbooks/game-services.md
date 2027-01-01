# Set up the game's services

Create the four Fly apps that run the game, with their volumes, keys and secrets. Do this once for
each Fly org. To replace one key later, follow
[the accounts design](../design/avatar-chain/accounts.md#the-keys).

| App                        | Runs                | Volume          |
| -------------------------- | ------------------- | --------------- |
| `vers-service-game`        | `services/game`     | `game_data`     |
| `vers-service-features`    | `services/features` | `features_data` |
| `vers-service-game-keys`   | `services/keys`     | none            |
| `vers-service-game-replay` | `services/replay`   | none            |

Never touch `vers-service-keys` and `vers-service-replay`, which run the original game.

You need `fly`, `op`, `gh`, `jq` and OpenSSL, signed in to the vers Fly org, the `vers` vault in
1Password and `zgeoff/vers` on GitHub. Run every step in one bash shell, because later steps use the
folder that step 2 makes. No step prints a secret.

1. Create the apps, and a volume for each app that keeps a file:

   ```bash
   for app in game features game-keys game-replay; do
     fly apps create "vers-service-$app" --org <fly_org>
   done
   fly volumes create game_data --app vers-service-game --region syd --size 1 --yes
   fly volumes create features_data --app vers-service-features --region syd --size 1 --yes
   ```

   Never allocate an address yourself. The release gives each app a private one before its first
   deploy.

2. Make a key pair for each signer, the root that every item roll comes from, and the list of public
   keys:

   ```bash
   umask 077 && keys=$(mktemp -d) && cd "$keys"
   for name in players yeses game features web release operator; do
     openssl genpkey -algorithm ed25519 -out "$name.pem"
     openssl pkey -in "$name.pem" -pubout -out "$name.pub"
   done
   openssl rand -hex 32 | tr -d '\n' > loot-root
   jq -n --rawfile players players.pub --rawfile yeses yeses.pub \
     --rawfile game game.pub --rawfile features features.pub --rawfile web web.pub \
     --rawfile release release.pub --rawfile operator operator.pub \
     '{players: [$players], yeses: [$yeses], services: {game: [$game], features: [$features],
       web: [$web], release: [$release], operator: [$operator]}}' > public-keys.json
   ```

   Expect 16 files in the folder.

3. Save the operator's key, which agents publish content with, and the root. A lost root can't be
   made again, and the game would then roll other items for the play that it has yet to check:

   ```bash
   op document create operator.pem --vault vers --title game-operator-key
   op document create loot-root --vault vers --title game-loot-root
   ```

4. Stage the keys. A staged secret takes effect at the app's next deploy:

   ```bash
   stage() { fly secrets set --stage --app "$1" "$2=-" < "$3"; }
   for app in game features game-keys game-replay; do
     stage "vers-service-$app" PUBLIC_KEYS public-keys.json
   done
   stage vers-service-game SIGNING_KEY game.pem
   stage vers-service-features SIGNING_KEY features.pem
   stage vers-service-game-keys LOOT_ROOT loot-root
   stage vers-app-web SIGNING_KEY web.pem
   ```

   Stage the three keys of the accounts service while no `Main` run is in progress. The service
   refuses to start with only some of them, so a deploy between two of these commands would stop
   sign-in:

   ```bash
   stage vers-service-accounts PUBLIC_KEYS public-keys.json
   stage vers-service-accounts PLAYER_TOKEN_SIGNING_KEY players.pem
   stage vers-service-accounts YES_SIGNING_KEY yeses.pem
   ```

   In `fly secrets list`, expect the same digest of `PUBLIC_KEYS` on all five apps.

5. Copy the error tracker's and the telemetry's settings from the accounts service. The replay
   service gets neither, because it runs rules files and must hold no secret:

   ```bash
   settings=$(fly secrets list --app vers-service-accounts --json \
     | jq -r '.[] | (.name // .Name) | select(test("^(OTEL_|SENTRY_DSN$)"))')
   for name in $settings; do
     fly ssh console --app vers-service-accounts -C "printenv $name" 2>/dev/null \
       | tr -d '\r\n' > "setting-$name"
     for app in game features game-keys; do
       stage "vers-service-$app" "$name" "setting-$name"
     done
   done
   wc -c setting-*
   ```

   Expect `SENTRY_DSN`, `OTEL_EXPORTER_OTLP_ENDPOINT` and at least one `OTEL_` header setting, and
   no file of 0 bytes.

6. Stage the settings of each file's copies. Each bucket's key pair and endpoint are in the
   1Password item `r2-vers-game-copies` or `r2-vers-features-copies`, in the `vers` vault. Read the
   labels of the item's fields with `op item get r2-vers-game-copies --vault vers`:

   ```bash
   copies() {
     op item get "r2-vers-$1-copies" --vault vers --reveal --fields "label=$2" | tr -d '\n'
   }
   for service in game features; do
     copies "$service" '<access_key_id_label>' > id
     copies "$service" '<secret_access_key_label>' > secret
     printf 's3://vers-%s-copies/%s.db?endpoint=%s&region=auto' \
       "$service" "$service" "$(copies "$service" '<endpoint_label>')" > url
     stage "vers-service-$service" LITESTREAM_ACCESS_KEY_ID id
     stage "vers-service-$service" LITESTREAM_SECRET_ACCESS_KEY secret
     stage "vers-service-$service" COPIES_URL url
     grep -c 'endpoint=https://[0-9a-z]*\.r2\.cloudflarestorage\.com&' url
   done
   ```

   Expect `1` for each service. On `0`, the endpoint isn't a plain `https` address: correct it, and
   stage `COPIES_URL` again.

7. Give the release its key:
   `gh secret set RELEASE_SIGNING_KEY --env release --repo zgeoff/vers < release.pem`.

8. Check that every app has its secrets, then delete the keys:

   ```bash
   for app in game features game-keys game-replay accounts; do
     fly secrets list --app "vers-service-$app"
   done
   cd / && rm -rf "$keys"
   ```

   Expect each required key of the app's `env-contract.generated.json` that its `fly.toml` doesn't
   set.

The next push to `main` deploys each app that `deploy.config.ts` lists, one machine each.

## Reach the running game

The game has no public address. To pull or publish content on it, or to look at its held avatars,
open its port on your machine in one shell, then run the other commands in a second shell:

```bash
fly proxy 18080:3000 --app vers-service-game
export WORKSHOP_GAME_URL=http://localhost:18080
export WORKSHOP_OPERATOR_KEY="$(op document get game-operator-key --vault vers)"
bun workshop content pull
bun holds list
```

## When the game reports a held avatar

The error backend opens an issue for each held avatar, with its rules version and what differs.

1. Run `bun holds list`. Expect: the avatar, with each difference.
2. Find the bug, fix it and release the fix.
3. Run `bun holds retry --avatar <avatar_id>`, or `bun holds retry --rules-version <version>` for
   every avatar on it. Expect: the IDs of the avatars that the game checks again.
4. Run `bun holds list` a minute later. The list leaves an avatar out while the game checks it, and
   shows it again when it still differs. Expect: the avatar is gone. When the check can't run, the
   error backend opens an issue after the fifth try, and the game goes on trying.
5. Look at the `vers.play.oldest_age` metric. Expect: it falls once the play is paid. While the
   replay service is busy, the game waits and opens no issue, so an avatar can be off the list and
   still unpaid.

When the bug is in a released rules file or in what the device saved, a retry can't help. Follow
[the design](../design/avatar-chain/proving.md#constraints) instead.

## What it costs

A shared CPU with 256 MB costs about 2.19 US dollars a month in
[Fly's cheapest regions](https://docs.fly.io/about/pricing), and more in Sydney. A volume costs 0.15
dollars a month for each GB. The four apps cost about 9 dollars a month at those prices.
