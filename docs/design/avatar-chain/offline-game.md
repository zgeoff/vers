# Play without a connection

After one visit to its own address, the offline game plays and pays in the browser. An update lets
the old build finish the fight. A download leaves that fight running here. The copy opens idle in
another browser. The online game can open without a connection too, but its loot waits for the
server to check the fight.

## Shape

```mermaid
flowchart LR
  O[Offline address] --> A[Complete offline build]
  A --> W[Game and solo features workers]
  W --> S[(Offline save)]
  S -->|download and load| B[Another browser]
  T[Online address] --> P[Saved page]
  P --> D[(Device store)]
  D -->|device reconnects| G[Game service]
  G -->|checked and paid| P
```

## Decisions

- Keep [completely offline avatars](./avatars.md#constraints) in their own save. Offer only
  `self-found` when making one. Load saves only in the offline app. Services never accept save
  files.
- Request a portable copy with one tap. Keep permanent progress and every reward from fights
  completed by that tap. If delivery or payment can't be confirmed, offer Retry and return no file.
  Drop the unfinished activity only in the copy. Count no time away in transit.
- Use [the shared takeover](./change-device.md#build-steps) for Load in step 9. Add online device
  switching in step 13.
- Keep the previous save and its device play together for recovery. Apply already released wipes to
  a copy. Once preservation starts, add no new wipe.
- Follow the [wipe rule](./switch.md#wiping-saved-avatars) on both sides. Only the owner sets
  `KEEPS_AVATARS`.

## Contracts

Use the existing calls. Send play through [the device](./device.md#playing) to the game worker.
Handle the file picker and save in [the offline page](./sqlite.md#the-offline-save).

```text
openOfflineSave(…)          → opened with OfflineSave, or refused with a reason and any download
save.download()             → ready with an idle copy, or refused with no file
save.load(chosenFile)       → loaded, then reload the page, or refused with the reason
device.finishForUpdate()    → finished once every entry has settled and no stage is open
```

## Constraints

### The first visit

- The owner supplies the offline address and publication choice for step 11. Until then, test
  locally. Keep the same origin across updates so the browser finds the save.
- Build the offline page with its scripts, styles, workers, SQLite WebAssembly, assets and
  [one rules file and its content](./rules-versions.md#how-each-side-gets-the-functions). Include
  files that only a later screen loads. The service worker saves the whole set before the page shows
  that the game can reopen offline.
- Keep the [five adapters and one value](./walls.md#play-both-versions). Start the shared fight
  worker and [both local workers](./services.md#completely-offline). On each start, call
  `addVersion` with the built-in version. Keep all play and solo calls local.
- Acquire [the `vers-offline-save` lock](./sqlite.md#constraints) before opening the save or
  starting workers. Hold it until the tab closes. In a second tab, explain why it is waiting. Once
  that tab acquires the lock, reread the [committed build](#an-offline-update) before starting.
- On every start ask for lasting storage with `navigator.storage.persist()`. On `may-be-deleted`,
  warn on the first screen and in settings, beside the download. Remove that warning when the
  browser agrees. While `KEEPS_AVATARS` is false, show a separate warning from the first public
  build that an update can wipe the save.

### The online game in flight mode

In step 17 mount one isolated Activity route on the step 24 trial. Step 24 includes the real sign-in
from 21. Sign in online, select an avatar, run the shared fight view and save through step 16's
IndexedDB adapter. Cache the public shell. On a disconnected reopen, read the saved account and
selected avatar through the device without invoking live loaders. Show pending rewards and reconnect
to the trial for settlement. Leave the other screens to 22. Keep the trial route out of production.

- Follow [the device's page rules](./device.md#constraints). Ask the server first. Use its page if
  it answers before 5 seconds. At the deadline, use the saved page if available. Ignore a later
  response for that navigation. Mount once.
- Bind each tab to its page's build for its lifetime, including workers and files first requested
  later. Save only public files. Keep the last complete set until the next is whole. Keep each older
  set while a tab uses it. Cache no account data or API replies.
- In a tab on another build, show `other-tab-plays` until the writer closes. Migrate or write the
  store only inside [`runAsWriter`](./device.md#the-ports). Keep the lock while the writer is
  suspended. After acquiring it, reread the current format and account before play.
- Defer the waiting page's read connection until the writer finishes opening the store. Close old
  readers on `versionchange`. If opening is blocked, explain which other tabs to close and let the
  pending open continue when they do.
- Ask for lasting storage at the first start. Say “ready offline” only with the complete set, an
  avatar and its rules file and content saved. Open for the last signed-in account. After a finished
  sign-out or cleared storage, require a connection to sign in again.
- Check the service worker's removal setting on the next successful online update check, including
  after an offline start. While disabled, unregister the worker, prevent registration and preserve
  device play. Apply the setting to a disconnected browser on its next successful online check.
- On wake let [the same loop](./device.md#watched-away-or-closed) catch up within the account's
  time. Play on revealed nodes. Show that loot waits and why the shop needs a connection. On
  reconnect, [send the saved links](./delivery.md#delivering) and read rewards and goods again when
  `settledID` moves.

### An offline update

From the first publication, store the committed build beside `CurrentSave` in IndexedDB. Use that
record to select the build that opens the save, even after a service worker change.

1. Save each build separately. Record the first complete build as current. Record a successor's
   identity and file list before fetching its files. Once all are present, mark it waiting, then
   notify the page. Keep both sets. On restart, check an interrupted download against its list. Mark
   a complete set waiting and ignore a partial one.
2. Under the save lock, read the current build and any waiting or failed update on every start,
   including after another tab closes. Boot the committed build even if the tab first fetched a
   different page. With no waiting update, play as usual.
3. For a waiting update, call [`finishForUpdate`](./rules-versions.md#constraints) on the old device
   before its first catch-up can start a fight. On a running page, do this as soon as the update
   arrives. Block starts before running the loop. Send outstanding links, finish the open stage by
   the clock and settle all entries. Return `update-needed` on a start tap. Keep the plan. A restart
   repeats this step until the switch commits or the attempt is marked failed. If saving stops or
   settlement stalls, let the player put off the update. Record the failure as in step 5. Abort
   [the old run](./device.md#constraints) to cancel its start block. Restart with the same store,
   even in memory. Ignore a late `finished` from the stopped run.
4. After `finished`, stop the old writers. Use the new workers to inspect the files without starting
   play. [Prepare a copy](#replacing-the-save) if a file or the play format must change. Otherwise
   keep the same folder. The successor keeps `playDatabase`. Serialize the switch with Download,
   Load and recovery.
5. In one strict transaction write `CurrentSave`, select the successor, clear its waiting mark and
   remember that the old game finished and the new one hasn't started. On failure to prepare or
   commit, keep the original pair. Record that build as failed before resuming the old game. Show
   the reason and offer any available download. Mark that same build waiting again only on an
   explicit retry. If recording the failure fails, stop and explain the storage error.
6. After commit only the new build opens the save. Before play,
   [update the device store](#old-saves) and wait for `addVersion` to answer `added` or `unchanged`.
   If either fails, keep the new pair, explain the failure and offer any available download. If
   space ran out, ask the player to free some. Retry on reopening. Clear the record of a finished
   handoff before enabling writes from play. Resume the plan and play the remaining time away.
7. If startup keeps failing, still check for a corrected build on reconnect. While the handoff
   record remains, the same save is already settled. A complete repair build for the committed
   schema and format can repeat steps 4 to 6 without running the broken game. Keep the committed
   folder and its `playDatabase` together. Never open migrated files with the earlier release.

### A portable download

- Say beside Download that the copy opens idle and leaves out the unfinished activity. Call
  [`sendAll`](./device.md#constraints) on the tap. It covers all avatars through the time of the
  tap. Keep playing. Never call `finishForUpdate`, leave a stage or wait for it to end.
- On `sent`, delivery is certain. Payment may still be due. To make the copy, coordinate
  [both workers](./services.md#completely-offline) from the game worker over their private link.
  Before either `read()`, send the account ID from `save.db` and a fresh download ID. Bind both IDs
  to that attempt's reads. In the features worker, checkpoint and return the copy with both IDs.
  Once both match, copy `game.db` and `save.db` in the game worker, including every close stored by
  then.
- From step 9, the kit and `modules/play` each record both IDs in their own tables in the copies.
  Replace any previous download ID. Leave the live files, the device store and the header alone.
  Never send the loot root to the features worker.
- Work only on the copy. Run [ordinary settlement](./proving.md#constraints) with the exporting
  build's rules and saved root. Settle every stored entry without starting a fight. Before making
  the copy idle, check that every avatar's `settled_entry_id` has reached its copied `tip_entry_id`.
  Commit each close's settlement and its rewards together.
- In the copy, use [`owners.runAll`](./services.md#owners) from `modules/play` to make every avatar
  idle in one transaction. Keep settled entries and their IDs, XP, goods, reports, quest progress,
  node starts and time already charged. Clear the open stage in the settled core and its open entry
  pointer. Drop the stage's steps. Set the last link and its time from the last retained entry.
  Correct the link and unpaid byte counts. Never rewrite a hashed entry.
- In the transaction that makes the avatars idle, clear `device_id` in the copy's `play_writers` row
  so that [Load's takeover](./change-device.md#build-steps) can attach a fresh device. Keep both
  sign-in numbers.
- For an omitted stage, keep the avatar and last retained entry ID in the game's own tables. After
  replaying that entry, clear the stage before the next entry. No close, partial payment or report
  follows from the omission. Keep each such mark once across further downloads and conversions, as
  long as its entry survives. Mark nothing for an idle avatar.
- Stop repeats, advancing the plan number when it changes. Preserve the player's choice after a
  defeat. Checkpoint the finished copy before computing
  [the file lengths and hashes](./sqlite.md#the-offline-save). Keep the same gzip format from the
  first shared build. Only `ready` gives the page a file.
- Start a deadline on the tap, before any queue or write. On expiry at any point, `no-answer`, a
  failed copy or unconfirmed settlement, return `refused`. Tell the player the backup failed and
  offer Retry. Give no file, discard the attempt's copies and ignore late replies to that attempt.
  Leave the source save, play loop and normal delivery retries alone. Retry starts a fresh download
  with its own time and copies.

### Checking a download

- In each worker's `inspect`, validate its staged files before migration or a wipe. Check each
  [file ID and version](./sqlite.md#constraints), run `quick_check`, and check the foreign keys and
  the tables, columns and indexes for that migration number. Generate expected schemas from the
  shared migrations. Reject version combinations that no supported release wrote.
- The game worker checks for one save account and its 32-byte root. `modules/play` checks the writer
  and avatars belong to that account. The kit checks its feature rows refer to avatars from that
  save. Exchange only the identifiers needed for these checks over the workers' existing link.
  Require matching account IDs across all three files and matching download IDs across the game and
  features files. Even an empty features file must match. Finish these checks before either worker
  reports the staged set ready to migrate. In the staged version's schema, check every avatar for an
  open stage, repeat or unpaid entry. Refuse any of these as `damaged` before even a wipe can run.
- Return `newer` for a newer file and `damaged` for a mismatch or broken input. Migrate only after
  all three files pass. Check the resulting schemas, ownership and idle state before committing. A
  wipe may remove the old download marks.

### Loading the copy

- Check [the archive](./sqlite.md#constraints) before staging and
  [all three files](#checking-a-download) before migration. Never run code from a save.
- If space runs out, return `no-room` from [Load](./sqlite.md#the-offline-save). If a migration
  fails on a valid older file with enough space, return
  `{ kind: 'refused', why: 'migration-failed' }`. Tell the player that the upgrade failed and both
  saves are unchanged. Discard only the staged copy. Keep playing the current save without a reload
  or takeover.
- Once the staged copy passes every check, stop writes to the destination. Commit a fresh
  `playDatabase` with the new folder. On reload, [sign in](./change-device.md#constraints) with a
  fresh device ID and no saved histories. Call `createSignInNumber`, then `takeDevice` with that
  number and an empty list of histories. After `taken`, each new history follows its last retained
  entry.
- Save the device ID and number durably against the new folder before sending `takeDevice`, even
  while unsent play lives in memory. A crash before sign-in completes retries the same pair and
  empty history list. Check for a completed sign-in first. Keep that receipt with the folder even on
  memory builds. After sign-in reopen normally.
- Start the imported store without a selected avatar. List the avatars and call
  [`chooseAvatar`](./avatars.md#constraints) on the player's choice.
  [Open it](./delivery.md#opening-an-avatar) idle. Start from the current time only on a new tap.
  Count no time in transit, including after another reopen.

### Replacing the save

- For both a download and an update, checkpoint before reading bytes. Read `features.db` before
  `game.db` so a quest can never record a payment missing from the ledger.
- For a load or migration, write the three files in an unused folder. Run
  [the shared migrations and checks](./sqlite.md#constraints) there. Only after every file passes
  `quick_check` commit `CurrentSave` and the [recovery pair](#recovering-the-previous-save) in one
  strict IndexedDB write.
- If the page closes before commit, reopen the old save. After commit, open only the new save, even
  if cleanup stopped.
- On a refused start, explain the reason and offer any recovery bytes. Never create an empty save
  over one that failed to open.

### Recovering the previous save

- Under the lock, stop new play and let pending writes finish. Before step 16, send the play held in
  memory before switching. If delivery stalls, retry with the original save still active. Keep its
  sign-in with the folder so the game can resume from its last stored link. The
  [early crash limit](./README.md#the-build-order) still applies.
- Once writers stop, keep the old folder with its device identity, histories, plan, steps and any
  durable unsent links. On Load, keep its store in place. Before committing a migration, copy the
  stopped store under a new name. Pair that untouched snapshot with `before` and the old build.
  After commit, open and convert the original `playDatabase` only in the successor.
- When switching folders, record the store and build that go with `before`. Without a folder switch,
  retain the existing recovery pair. If copying or switching fails, keep both existing pairs. Remove
  only unreferenced copies after commit.
- Offer the previous save even when opening the current one fails. Recover under the lock by
  switching the complete pairs in one strict write. Reopen with the matching build and device
  identity. Keep that build available. Defer the update that led to recovery until retry. Resume the
  recovered game in place. Never treat it as a portable import.

### Old saves

- Apply the shared migrations in order to a copy. If a player skips a release, run only the
  [historical wipes](./switch.md#wiping-saved-avatars) already due for that save. Keep the
  downloaded original or the previous local pair intact. Explain that the skipped release reset
  every avatar and where the original remains.
- Record any reset with the folder switch. On restart
  [open the matching store](./device-store.md#opening-saved-play) before play. Use its old format to
  identify work still due. Apply the matching reset once, then any later conversions. Keep one
  notice until dismissed, including with a new or memory store.
- While saves are disposable, build no reader of old play shapes. Once preservation starts,
  [check every release](./sqlite.md#constraints). A conversion keeps the surviving plan. Online
  changes must separately [prove that unsent play survives](./device-store.md#tests).

## Build steps

Write each test first. Follow the step order in [#1921](https://github.com/zgeoff/vers/issues/1921).
Keep the live game untouched. Wait until step 24 to add an app to `deploy.config.ts` and until step
25 to add a live-game route.

Run the browser cases in Chromium, Firefox and WebKit. For each offline reopen, stop the test origin
behind a proxy that logs attempts and drops connections. Keep it down for the page and every worker,
including workers started later. Check that no request reaches the server.

With **step 9**, run [SQLite's cases](./sqlite.md#tests),
[the takeover test](./change-device.md#build-steps) and
[the portable save tests](#portable-save-tests) on
[the shared fight, rewards and shop screens](./web-app.md#build-steps) through `@vers/web/screens`.
Keep account imports out. In Chromium, Firefox and WebKit, test downloading and loading a save and
upgrading across two local builds. Follow [the row comparison](./walls.md#play-both-versions) in
each browser. Give both runs identical IDs, keys, choices and times, with the day limit disabled.
Keep the separate Chromium coverage check. Publish at the owner's offline address in step 11. In
step 26, test upgrades and the complete solo screens on published builds.

1. **Step 11, after 10.** Before publishing, run [the update tests](#update-tests) with the first
   build and a local successor. Publish step 9's shared views with step 10's placeholders, the
   warnings, [save controls](#loading-the-copy) and [update checks](#an-offline-update). Run
   [the offline target](./verify.md#the-commands). Visit the published address once in a fresh
   profile. Wait for the whole build, close the browser, cut the network and reopen. Create a
   self-found avatar, fight, collect the settled reward and sell the drop. Reopen again. Check the
   gold and that the sold item is gone. Kill the page during delivery. Until step 16, count only
   links that reached the game. Closing can lose the
   [last unsent moment](./README.md#the-build-order). Download and load in another browser. Check
   step 9's [takeover](./change-device.md#build-steps) and an idle avatar with the sale intact.

2. **Step 17, after 16 and 24.** Add [the device's step 4](./device.md#build-steps) to the trial
   beside the live game. In Playwright, hold the navigation response past 5 seconds. Release it
   after the saved page opens. Count one mount and one writer.
   - Interrupt a build download. Load a worker and a lazy asset in the old tab. Finish the download
     and open the second tab. Suspend and wake the first. The second explains the wait. It cannot
     open a reader, migrate or write until the first closes. Leave an old reader open during the
     switch. Check it closes on `versionchange`. Delay that close to test the blocked message and
     one successful open after release.
   - Sign out and clear storage in separate runs. Neither reopens the avatar offline. Enable removal
     while a third profile is offline. Verify removal on its next online check and keep unsent
     links.
   - On the owner's iPhone and Android phone, sign in, reach “ready offline”, close and reopen in
     flight mode. Start a fight and lock the screen. Check elapsed play and waiting loot on wake.
     Reconnect and reload. In Playwright, also drop the reply after the server stores the links and
     retry them. In every run check one reward, one XP grant and the expected goods per close.

3. **Step 26, after 11, 17 and 22.** Publish the remaining shared solo screens. Use step 16's
   IndexedDB adapter for unsent play in the first offline build published after step 16 and every
   later build. If step 11 used memory, open its save from the game's last stored link. Repeat the
   step 9 portable save and update tests on the published builds with all shared solo screens. Run
   [the device cases](./device.md#tests).

### Update tests

- In step 26, update from the actual step 11 build and from the last published build at the same
  origin. Check the avatar, goods and quest progress against the applicable migrations. Include an
  update without a wipe. For a memory store, count only play that reached the game before closing.
- Start a repeating fight. From step 16, include an unsent link in IndexedDB, using two local
  IndexedDB builds if the last published build used memory. Save the successor and close while the
  old build finishes the fight. Reopen offline. Kill the page again after `finished` but before
  commit. On each restart, check that the game opens the old pair. Count one old-rules close and no
  intervening start. Stop cleanup after commit. In a waiting tab, acquire the lock, open the new
  pair and check that the plan resumes once under the new rules.
- Stop the download one file short, then just after the last file but before marking it waiting.
  Restart offline each time. Only the complete build blocks the next fight.
- Fail preparation and the strict commit separately. Restart. The original plays without another
  attempt until retry. After a successful commit, fail the device write and `addVersion` separately.
  Play waits for recovery. Also lose the reply after `addVersion` commits. Reopen offline and check
  `unchanged`, one version change and one continuation.
- Stop a close from saving, then separately stall settlement. Defer without closing. Clear the fault
  and start another fight. Check one writer, no `update-needed`, one payment and no switch on a late
  reply. Reopen the original pair offline. Make `addVersion` fail across two offline restarts after
  commit. Reconnect for a corrected build. Check it opens the same pair of databases, pays nothing
  twice and resumes the plan once.
- Jump directly from a pre-wipe release to a preserving build, both in place and by Load. Check that
  only the historical wipe runs, one notice survives a crash and the original files and matching
  device play stay intact. Repeat from just after that wipe and check that all later progress
  survives.
- Interrupt [a wipe and a conversion](./switch.md#wiping-saved-avatars). Check one durable notice
  and reset avatars for a wipe, and the migrated link and plan for a conversion. After a wipe,
  dismiss the notice and reopen. It stays dismissed. In both cases check the current store name
  stays fixed. Recover `before` offline and verify its separate store still has the original format
  and plan.

### Portable save tests

- Swap a file between saves, then swap `features.db` between two downloads of the same save.
  Recompute archive hashes. Try an empty features file from the wrong save, wrong avatar ownership
  and a missing table under a known schema number. With matching IDs, try an open stage, a repeat
  and unpaid play separately. Repeat across a pending wipe. Check `damaged`, no migration, no
  takeover and no change to either original.
- Load over a populated save. From step 16, include an unsent link in the destination. Kill the page
  before commit and check that both existing pairs stay intact. Kill it after commit, during sign-in
  and during cleanup. Check the imported pair, then recover the destination offline. Check its
  original history, next step and one settlement. Interrupt recovery on each side of the switch.
  Exhaust space while copying the store and check that both existing pairs stay intact.
- Kill the page after takeover commits and before sign-in is saved. Reopen offline. Check one change
  of history per avatar and reuse of the same device ID and sign-in number. Reopen again and check
  that no takeover runs.
- Download with several avatars, a close awaiting settlement and the next fight open after a wave.
  Keep the source clock still. Get one file before the fight ends. Advance the source, close and
  reopen. Compare steps, plan and payments with the same play without a download. From step 10,
  compare quest progress too.
- Advance the clock in transit. Load offline in another browser on the same build, then in a fresh
  profile with only the successor installed. Check a fresh device ID and histories, the retained
  entry IDs, starts, XP and goods. Count the completed reward once. Open the migrated settled core
  without replaying the archive. It is idle. The unfinished fight has no steps, close or reward. No
  avatar repeats or starts on selection or reopen. Sell a drop and start on a tap under the
  installed rules.
- In a separate test, rebuild the copied history using trusted release fixtures for each pinned
  version, never code from the save. Apply the idle marks in order and compare with the saved core.
  Export twice while idle, then during a later fight. Check the marks after migration.
- Repeat with a settled previous-build file across a conversion and across a deliberate wipe. Expect
  preserved goods and a working sale for the conversion, reset avatars and one notice for the wipe.
- Request a download as a fight ends, before the device has saved its close. Repeat during catch-up
  and with another avatar's close unsent. Check every reward due through the tap in the file.
- Hang a close write before delivery. Run past the deadline, then release it. Separately drop
  delivery before receipt and drop its reply after storage. In another run, substitute an earlier
  attempt's feature reply. Fail settlement on the copy before payment, then separately lose the
  worker reply after payment commits. In each run expect `refused`, a visible retry and zero files,
  even after a late reply. Compare continuing source play with a run without Download.
- Retry after each fault. Expect one file. Reopen the source and load the copy in another browser.
  For each completed close in each save check one XP grant, one ledger batch with the expected goods
  and one report. Reopen both again and check the counts haven't changed.
- Load a valid older file over a different, idle save. Make a migration throw after an earlier
  migration commits in staging. Check `refused` with `migration-failed` and the upgrade message.
  Compare the chosen file and all three current files byte for byte with their originals. Check
  unchanged `CurrentSave`, device play and histories. Check that the page didn't reload or call
  `takeDevice`. Reopen the current save, then retry the same file with the fault removed. It loads.
- Separately corrupt a file, use a newer schema and exhaust space during migration. Expect
  `damaged`, `newer` and `no-room` respectively. None replaces the current save.

## Designer's calls and assumptions

- **Keep the start in the history.** Removing it would undo the counted start and could repeat
  [the same fight](./formats.md#formats). Drop the open stage only in the copy.
- **Settle a copy with the exporting build.** Use its rules to pay for completed fights while the
  current fight runs. The next build only needs its own rules.
- **Keep the build choice in the offline app.** Commit the build choice with the save so a restart
  after a crash can reopen the right pair. Keep the existing header and `CurrentSave` fields.

## Builder decides

- Internal names, how the service worker finds a build's files, and the wording of warnings.
