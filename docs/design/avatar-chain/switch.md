# Move the live game over

vers has no players to protect, so the move is short. The accounts move once, early on, while the
old game is still there. Later, one release replaces the old game with the new one. Players start
without avatars.

## Copying the accounts

The accounts service's machine runs `copy-accounts` before its server, and the command copies the
accounts from Postgres into a new [`accounts.db`](./accounts.md#one-service). The release that adds
the volume starts that machine once the old one has stopped, so nothing writes to the old tables
during the copy. Sign-in is down from that stop until the new machine is healthy.

1. Copy every row of `users`, unchanged but for `seed`, which nothing reads, and a reset link, which
   ends with the copy. Copy each active two-factor secret with its last used code and time, so that
   code can't be used twice.
2. Check that both counts match on the two sides, and log them.
3. Start the service on the new file. Sign in to an account that has two-factor on.
4. Remove the old database's address from the service's secrets, so that a machine that later loses
   its disk can't copy the old accounts again. Then delete the command.

- Everyone signs in again, because sessions stay behind. So do emailed codes and reset links, which
  last minutes.
- The command reads in one read-only transaction and writes in one. It does nothing when the file
  exists.
- The old bcrypt and argon2id hashes both work, through `Bun.password.verify`.
- When the copy or its check fails, the command leaves no file and the server doesn't start. The
  machine starts the command again. The Postgres tables stay until the old game's database goes.

Move the QA tools, the restore check and the browser tests' accounts to the new file with it,
because they write to the old tables directly.

The game's old services still need Postgres until the switch, and the accounts service no longer
does.

## The switch

Once the first real journey works, one pull request makes the web service serve
[the new game](./web-app.md) and deletes the old one. It needs the owner's yes. The game is down
while it deploys.

1. Publish the first content.
2. Merge. The release starts the game, features, replay and keys services, and the web service
   passes calls on to them.
3. Sign in with a copied account and with a new one. With each, fight, sell a drop, and reload.
4. Delete the old services, their contracts, the old game's code and tests, `store-postgres`, the
   job queue and the migrate job. Move the web service and accounts to
   [the start-up code](./services.md) that the others use, and delete the old service libs.
5. Delete vers's own Postgres database, once the owner has agreed to its exact name. It should be
   `vers`, on the `main` and `dev` branches of the Neon project `vers`. Read it from Neon first.
   Keep the project and its branches, because the analytics and error trackers each keep a database
   there.

A fault after the switch is fixed with another release, and nothing returns to the old game. A page
that was open before the switch stops working until it reloads.

Keep the product events. Their `activityID` is the ID of the entry that opened the stage.

## Wiping saved avatars

Every avatar is disposable. A pull request that changes what stored play means wipes them all, with
no approval and no command to run. Each wipe is a deliberate change of a number, never a side
effect.

```ts
// modules/rules. Raise it in each pull request that changes what stored play means: a core's or a
// record's shape, an entry, a hash, a roll, a table of play or the device's store
const PLAY_FORMAT = 1;
```

The pull request does all of these. A test fails when only `PLAY_FORMAT` goes up:

- Add [a migration](./sqlite.md#constraints) to `game.db` that empties the `play_`, `ledger_` and
  `reports_` tables. It keeps the rules versions, their files and the content, because the next
  version is made from them. `play_avatars` keeps who each avatar is, at level 1 with no XP and no
  history. `ledger_avatars` keeps its economy, and `play_writers` its sign-in numbers.
- Add one to `features.db` that empties every table, because its rows name reports, items and holds
  that are gone.
- Raise [`APP_NUMBER` and `LOWEST_SENDING_APP`](./delivery.md#delivering), so that an old app can't
  send old play.
- Start the description with "Wipes every avatar".

Then:

- The release always adds a rules version, even when the rules file didn't change. Nobody can start
  a fight until that version is there. Test a wipe with the file changed and unchanged.
- [The device's store](./device-store.md#opening-saved-play) drops its play, and tells the player
  once: the game changed, and every avatar starts again.
- A completely offline save goes through the same migrations. The game says beside Download that an
  update can wipe a save.
- To wipe with no change of format, such as to clear a stuck hold, raise all three numbers and add
  the migrations alone.
- Build no reader of an older core, record or entry.

## Decisions

- **The game switches over in one step,** and no contract keeps an old shape.
- **Saved avatars are disposable** until the owner is attached to one. Accounts are kept.
- **Downtime is fine,** so nothing runs side by side.

## Accepted risks

- **An unsent sign-up or a code sent just before the accounts move is lost.** Whoever asked for it
  asks again.
- **The live game is down while the switch deploys.** It ends with the release.
