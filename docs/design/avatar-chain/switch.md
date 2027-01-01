# Wipe saved avatars

Every avatar is disposable. A wipe clears each one's progress, items and history, and keeps its
name. Accounts stay as they are in [`accounts.db`](./accounts.md#one-service).

## Wiping saved avatars

A pull request that changes what stored play means wipes every avatar, with no approval and no
command to run. Each wipe is a deliberate change of a number, never a side effect.

```ts
// modules/rules. Raise it in each pull request that changes what stored play means: a core's or a
// record's shape, an entry, a hash, a roll, a table of play or the device's store
const PLAY_FORMAT = 1;
```

The pull request does all of these. A test fails when only `PLAY_FORMAT` goes up:

- Add [a migration](./sqlite.md#constraints) to `game.db` that empties the `play_`, `ledger_` and
  `reports_` tables. It keeps the rules versions, their files and the content, because the next
  version is made from them. `play_avatars` keeps who each avatar is, at level 1 with no XP and no
  history. `ledger_avatars` keeps its economy, and `play_writers` its sign-in numbers. When the new
  rules need more in the content, have the migration add it to the newest content. Make
  `buildUpgradedContent` in `@vers/play/tables` add the same, because the release checks the live
  content through it before the deploy. Its test runs the migration and compares the two.
- Add one to `features.db` that empties every table, because its rows name reports, items and holds
  that are gone. Keep `feature_removals`, which counts the
  [features that left the code](./features.md#remove-a-feature). The release starts the game before
  the features service, so that no feature copies an old report after its own wipe.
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
