# Move the live game over

Move the existing web app to the new core in one owner-approved release. Copy the accounts. Players
start without avatars. Keep the production database untouched.

## Retiring a path

Run the replacement's [player flow](./web-app.md#build-steps) and carry the existing tests forward.
Check imports, generated lists, running clients, deployment jobs and recovery procedures. Remove a
path only when no caller or rollback needs it. Record why each remaining legacy path is still
needed.

Keep releases and CI for deployed paths until the owner authorizes a freeze or the switch. Add no
app to `deploy.config.ts` before the trial in step 24. Keep live gameplay unchanged. Review the
integrated app with the owner before step 25.

## Rehearse before changing traffic

Steps 22 and 23 can finish in either order. After steps 22 and 23, check the
[return summary](./web-app.md#returning-after-time-away) by repeating the restore drill. On isolated
copies, interrupt the switch after copying accounts but before accepting writes. Reopen the old game
and verify sign-in, saved play and the old browser data. Keep that recovery path available until the
new game accepts writes.

The [ordinary deploy command](../../../scripts/src/bin/deploy.ts) calls `runRollback` after a failed
probe when it has a previous release. Require a separate owner-approved cutover procedure for 25.
Disable automatic return to legacy in that procedure before routing any traffic. Keep probes on. The
release operator controls a write gate covering requests and background jobs. Keep it closed through
startup and read-only probes. If the release path cannot enforce the rollback restriction and the
write gate, stop before cutover.

Before enabling writes, durably record the cutover in a gate shared by routing, the switch and
[ordinary releases](../../../.github/workflows/main.yml). Require every deploy, retry and rollback
to check it before changing images or traffic, even if queued before the freeze. Once marked, block
any automatic return to legacy, including a recorded previous image. Keep legacy writers disabled.
Enforce the gate outside the deploying checkout so even an older job cannot bypass it. Before
opening writes, drain all in-flight rollouts or prevent their outstanding operations from changing
images, routing or writers. Stop if the gate cannot be read or any such operation could still land.
Specify the mechanism in the release design before 25.

In isolation, fail a probe with the gate closed. Verify that no new writer ran and rehearse the
approved return to legacy. Repeat after opening the gate and committing a test write. Verify that
the release stops and both stores remain intact. Resume an ordinary deploy queued before the freeze
and retry it from a revision that predates the gate with a failing probe and a legacy previous
image. Also pause an authorized rollout before the freeze. Prove it must finish before writes open
or that its delayed changes fail after they open. Check that image rollback and traffic routing both
leave the old game closed. If you cannot confirm that no write committed, proceed as though one did.

## The switch

After steps 15, 17, 19, 20, 22, 23 and 24, run [the blast](./verify.md#the-blast) on the final
commit. Require 9,000 passing runs and the owner's explicit approval to merge the switch pull
request.

1. Before the merge, the owner publishes the first content with activities, which today's game
   ignores.
2. After the owner approves the freeze, the release operator stops all legacy writers before taking
   the snapshot. Block old tabs at the server, including account recovery and QA routes. Drain
   background jobs. [Copy each account](#copying-todays-accounts) into `accounts.db`, just before
   the accounts service first starts on that file. Keep incoming writes blocked until the copy and
   startup checks pass.
3. Start the five services. If a check fails before the first new write, stop and ask the owner
   before reopening the old game. On success, route the web service to `game`, `features` and
   `accounts` and have the operator open the gate. Check the map, start panel, fight, result,
   rewards list, avatar, avatar list, shop, sign-in and sign-out on the new core. The rewards list
   reads [`readRewards`](./delivery.md#what-the-device-reads). Remove the speed control for QA.
4. Move the load harness, QA commands and browser tests to the new calls. Apply
   [the retirement check](#retiring-a-path) to remaining old services, contracts, idle code,
   Postgres clients, deploy steps and
   [boundary checks](./walls.md#what-replaces-the-old-boundary-rules).
5. Leave browser data untouched until the owner-approved switch accepts writes. Only then remove the
   legacy game's browser database. If an old tab blocks removal, wait for it to close. Preserve
   offline saves.
6. Keep the product events. Their `activityID` is the ID of the entry that opened the stage.

Never roll back automatically. After the first new write, the old database lacks that change. Stop
any proposed rollback and take it to the owner. Preserve both stores. Any change to what players can
lose requires approval.

After release, sign in with an owner-controlled copied account and a new owner-controlled account.
Fight, sell and reload with each. Check that no caller uses a retired path. Fix failures with
another release. Removing infrastructure, including replay apps and jobs, requires separate owner
approval.

## Copying today's accounts

A command in the accounts service's image copies the accounts once, during the switch, just before
the service first starts on its file.

| Today, in Postgres                | In [`accounts.db`](./accounts.md#the-tables)              |
| --------------------------------- | --------------------------------------------------------- |
| `users.id`                        | `id`, unchanged                                           |
| `users.email`, `username`, `name` | The same                                                  |
| `users.password_hash`             | The same. `Bun.password.verify` reads argon2id and bcrypt |
| `users.created_at`                | `created_at_ms`                                           |
| `verifications` of type `2fa`     | `two_factor_secret`                                       |

- Copy every account. Preserve the exact email and username and reject collisions under the
  destination lookup rules. Before copying, verify normalization against the live lookup code. Stop
  for review on malformed credentials, partial replay state or an identifier that changes when
  written to and read back from SQLite. Compare each copied field by account ID, including creation
  time in milliseconds since the Unix epoch. Rehearse null hashes and
  [bcrypt upgrade on successful login](../../../services/user/src/handlers/verify-password.test.ts).
- Copy only active `2fa` rows with a matching account and the
  [supported settings](../../../services/verification/src/handlers/create-verification.ts),
  including decimal digits and no expiry. Preserve the last verified time and hash the last verified
  code for the replay check. Refuse orphaned, duplicate or unsupported active records. Never
  silently disable two-factor authentication.
- Sessions, reset tokens, unfinished codes and `users.seed` stay behind. So do avatars, because the
  new game starts with none. Everyone signs in once. Old reset links expire at the switch. Players
  can request a new link.
- The command reads the old database in one read-only transaction, and writes the new file in one.
  It refuses a file that has an account.
- It writes nothing when an email or a username clashes, or when an authenticator isn't SHA-256 with
  6 digits and 30 seconds. It then prints the account's ID, and never the row.
- Compare both sides within the frozen snapshot. If post-commit verification fails, set aside the
  file that failed verification and repeat on a fresh empty destination before accepting writes.
- The old database's address is a secret of that run alone. The pull request after the switch
  deletes the command and the secret.

## Wiping saved avatars

Every avatar is disposable until the owner says that they're attached to one. A pull request that
changes what stored play means wipes them all, with no approval and no command to run. Each one is a
deliberate change of a number, never a side effect.

```ts
// simulation/rules. Raise it in each pull request that changes what stored play means: a core's or a
// record's shape, an entry, a hash, a roll, a table of play or the device's store
const PLAY_FORMAT = 1;
// the owner alone sets it to true, once they are attached to an avatar. It then stays true
const KEEPS_AVATARS = false;
```

The pull request does all of these. A test fails when only `PLAY_FORMAT` goes up:

- Add [a migration](./sqlite.md#constraints) to `game.db` that empties the `play_`, `ledger_` and
  `reports_` tables. It keeps the rules versions, their files and the content, because the next
  version is made from them, and an older version takes no play once the number is raised.
  `play_avatars` keeps who each avatar is, at level 1 with no XP and no history. `ledger_avatars`
  keeps its economy. `play_writers` keeps its sign-in numbers.
- Add one to `features.db` that empties every table, because its rows name reports, items and holds
  that are gone.
- Raise [`APP_NUMBER` and `LOWEST_SENDING_APP`](./delivery.md#delivering), so an old app can't send
  old play.
- Start the description with "Wipes every avatar".

Then:

- The release always adds a rules version, even when the rules file didn't change. Nobody can start
  a fight until that version is there. Test a wipe with the file changed and unchanged.
- The app [removes the play from the device's store](./device-store.md#constraints), and tells the
  player once: the game changed, and every avatar starts again.
- To wipe with no change of format, such as to clear a stuck hold, raise all three numbers and add
  the migrations alone.
- A completely offline save goes through the same migrations. While `KEEPS_AVATARS` is false, say on
  the page of the offline game, from its first public version on, that a save can be wiped.

**When `KEEPS_AVATARS` is true, no wipe can merge.** CI runs every migration that a pull request
adds on a file with one avatar's play, goods and reports in it, and fails when any of them is gone.
A raised `PLAY_FORMAT` then needs migrations that convert every stored shape. Write this check with
the first wipe, and test it with the value set to true.
[`walls.json`](./walls.md#clear-a-core-change) sends a change of the value to the owner.
[The SQLite design](./sqlite.md#constraints) says what then guards an offline save. While
`KEEPS_AVATARS` is false, build no reader of an older core, record or entry.

## Decisions

- **The game switches over in one step,** and no contract keeps an old shape.
- **Saved avatars are disposable** until the owner is attached to one.

## Accepted risks

- **A tab from before the switch takes the missing service for a lost connection,** and plays on
  unpaid until it reloads. It reaches the owner alone, who sees the old screens.
- **The live game is down while the switch deploys.** Everyone notices, and it ends with the
  release.
