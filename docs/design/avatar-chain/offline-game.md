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
  `self-found` when making one. Only the offline app loads a save. No service takes one.
- One tap requests a portable copy. Keep permanent progress and every reward from fights completed
  by that tap. If the game can't confirm delivery or payment, offer a retry and give no file. Only
  the copy drops the unfinished activity. No time away accrues in transit.
- Step 9 uses [the shared takeover](./change-device.md#build-steps) for Load. Switching devices
  online stays in step 13.
- Keep the previous save and its device play together for recovery. Apply already released wipes to
  a copy. Once preservation starts, add no new wipe.
- Follow the [wipe rule](./switch.md#wiping-saved-avatars) on both sides. Only the owner sets
  `KEEPS_AVATARS`. Publishing the real screens changes nothing about that choice.

## Contracts

Use the existing calls. [The device](./device.md#playing) sends play to the game's worker.
[The offline page](./sqlite.md#the-offline-save) owns the file picker and the save.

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
  worker and [both local workers](./services.md#completely-offline). At each start the game calls
  `addVersion` with the built-in version. All play and solo calls stay local.
- Hold [the `vers-offline-save` lock](./sqlite.md#constraints) from before touching the save or
  starting the workers until the tab closes. A second tab shows why it waits. When it gets the lock,
  read the [committed choice](#an-offline-update) again before starting anything.
- On every start ask for lasting storage with `navigator.storage.persist()`. On `may-be-deleted`,
  warn on the first screen and in settings, beside the download. Remove that warning when the
  browser agrees. While `KEEPS_AVATARS` is false, show a separate warning from the first public
  build that an update can wipe the save.

### The online game in flight mode

- Follow [the device's page rules](./device.md#constraints). Ask the server first. Use its page if
  it answers before 5 seconds. At the deadline, use the saved page if available. Ignore a later
  response for that navigation. Mount once.
- Bind each tab to its page's build for its lifetime, including workers and files first requested
  later. Save only public files. Keep the last complete set until the next is whole. Keep each older
  set while a tab uses it. Cache no account data or API replies.
- A tab on another build shows `other-tab-plays` until the first closes. Only inside
  [`runAsWriter`](./device.md#the-ports) may it migrate or write the store. A suspended writer keeps
  the lock. On acquisition, read the current format and account again before play.
- Defer the waiting page's read connection until the writer finishes opening the store. Close old
  readers on `versionchange`. If opening is blocked, explain which other tabs to close and let the
  pending open continue when they do.
- Ask for lasting storage at the first start. Say “ready offline” only with the complete set, an
  avatar and its rules file and content saved. Open for the last signed-in account. After a finished
  sign-out or cleared storage, require a connection to sign in again.
- Check the service worker's removal setting on the next successful online update check, including
  after an offline start. Unregister and prevent registration while disabled. Leave device play
  alone. A disconnected browser keeps its worker until it can learn of the change.
- On wake let [the same loop](./device.md#watched-away-or-closed) catch up within the account's
  time. Play on revealed nodes. Show that loot waits and why the shop needs a connection. On
  reconnect, [send the saved links](./delivery.md#delivering) and read rewards and goods again when
  `settledID` moves.

### An offline update

From the first publication, keep the committed build beside `CurrentSave` in IndexedDB. The service
worker can change without changing which build opens the save.

1. Save each build separately. Record the first complete build as current. Record a successor's
   identity and file list before fetching its files. Once all are present, mark it waiting, then
   notify the page. Keep both sets. On restart, check an interrupted download against its list. Mark
   a complete set waiting and ignore a partial one.
2. Under the save lock, read the current build and any waiting or failed update on every start,
   including after another tab closes. Boot the committed build even if the tab first fetched a
   different page. With no waiting update, play as usual.
3. For a waiting update, call [`finishForUpdate`](./rules-versions.md#constraints) on the old device
   before its first catch-up can start a fight. On a running page, do this as soon as the update
   arrives. Block starts before letting the loop run. It sends outstanding links, finishes the open
   stage by the clock and settles everything. Taps to start get `update-needed`. Keep the plan. A
   restart repeats this step until the switch commits or the attempt is marked failed. If saving
   stops or settlement stalls, let the player put off the update. Record the failure as in step 5.
   Abort [the old run](./device.md#constraints) to cancel its start block. Restart with the same
   store, even in memory. Ignore a late `finished` from the stopped run.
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
- On `sent`, delivery is certain. Payment may still be due. The game worker coordinates
  [both workers](./services.md#completely-offline) through their existing link. Before either
  `read()`, send the account ID from `save.db` and a fresh download ID over the workers' private
  link. Bind both IDs to that attempt's reads. The features worker checkpoints and returns its copy
  with those IDs. Only on a match does the game worker copy `game.db` and `save.db`, including every
  close stored by then.
- From step 9, the kit and `modules/play` each record both IDs in their own tables in the copies.
  Replace any previous download ID. Leave the live files, the device store and the header alone.
  Never send the loot root to the features worker.
- Work only on the copy. With the exporting build's rules and saved root, let
  [ordinary settlement](./proving.md#constraints) pay every stored close still due. Settle every
  other stored entry too. Start no fight. Before making the copy idle, check that each avatar's
  `settled_entry_id` has reached its copied `tip_entry_id`. A close and its rewards commit together.
- In the copy, `modules/play` uses [`owners.runAll`](./services.md#owners) to make every avatar idle
  in one transaction. Keep settled entries and their IDs, XP, goods, reports, quest progress, node
  starts and time already charged. Clear the open stage in the settled core and its open entry
  pointer. Drop its steps. Set the last link to the last retained entry, with its time, and correct
  the link and unpaid byte counts. Never rewrite a hashed entry.
- For an omitted stage, keep the avatar and last retained entry ID in the game's own tables. After
  replaying that entry, clear the stage before the next entry. No close, partial payment or report
  follows from the omission. Keep each such mark once across further downloads and conversions, as
  long as its entry survives. Mark nothing for an idle avatar.
- Stop repeats, advancing the plan number when it changes. Preserve the player's choice after a
  defeat. Checkpoint the finished copy before computing
  [the file lengths and hashes](./sqlite.md#the-offline-save). Keep the same gzip format from the
  first plain page. Only `ready` gives the page a file.
- Start a deadline on the tap, before any queue or write. On expiry at any point, `no-answer`, a
  failed copy or unconfirmed settlement, return `refused`. Tell the player the backup failed and
  offer Retry. Give no file, discard the attempt's copies and ignore late replies to that attempt.
  Leave the source save, play loop and normal delivery retries alone. Retry starts a fresh download
  with its own time and copies.

### Checking a download

- Before any migration, even a wipe, each worker's `inspect` checks its own staged files. Check each
  [file ID and version](./sqlite.md#constraints), `quick_check`, foreign keys and the tables,
  columns and indexes for that migration number. Generate expected schemas from the shared
  migrations. Reject a set of versions no supported release wrote.
- The game worker checks for one save account and its 32-byte root. `modules/play` checks the writer
  and avatars belong to that account. The kit checks its feature rows refer to avatars from that
  save. Exchange only the identifiers needed for these checks over the workers' existing link.
  Require matching account IDs across all three files and matching download IDs across the game and
  features files. Even an empty features file must match. Finish these checks before either worker
  reports the staged set ready to migrate. In the staged version's schema, check every avatar for an
  open stage, repeat or unpaid entry. Refuse any of these as `damaged` before even a wipe can run.
- A newer file gets `newer`. A mismatch or broken input gets `damaged`. Only after all three pass
  may the workers run migrations. Check the resulting schemas, ownership and idle state before
  committing. A wipe may remove the old download marks.

### Loading the copy

- Check [the archive](./sqlite.md#constraints) before staging and
  [all three files](#checking-a-download) before migration. Never run code from a save.
- If space runs out, [Load](./sqlite.md#the-offline-save) returns `no-room`. If a migration fails on
  a valid older file with enough space, Load returns `{ kind: 'refused', why: 'migration-failed' }`.
  Tell the player the upgrade failed and both saves are unchanged. Discard only the staged copy.
  Keep playing the current save without a reload or takeover.
- Once the staged copy passes every check, stop writes to the destination. Commit a fresh
  `playDatabase` with the new folder. On reload, [sign in](./change-device.md#constraints) with a
  fresh device ID and no saved histories. Call `createSignInNumber`, then `takeDevice` with that
  number and an empty list of histories. After `taken`, each new history follows its last retained
  entry.
- Save the device ID and number durably against the new folder before sending `takeDevice`, even
  while unsent play lives in memory. A crash before sign-in completes retries the same pair and
  empty history list. Check for a completed sign-in first. Keep that receipt with the folder even on
  memory builds. After sign-in reopen normally.
- No avatar is selected. List the avatars and use [`chooseAvatar`](./avatars.md#constraints) on the
  player's choice. [Open it](./delivery.md#opening-an-avatar) idle. Start from now only on a new
  tap. Time spent moving the file earns nothing, even after another reopen.

### Replacing the save

- For both a download and an update, checkpoint before reading bytes. Read `features.db` before
  `game.db` so a quest can never record a payment missing from the ledger.
- For a load or migration, write the three files in an unused folder. Run
  [the shared migrations and checks](./sqlite.md#constraints) there. Only after every file passes
  `quick_check` commit `CurrentSave` and the [recovery pair](#recovering-the-previous-save) in one
  strict IndexedDB write.
- If the page closes before that write commits, reopen the old save. After it commits, open only the
  new one, even if cleanup stopped.
- On a refused start, explain the reason and offer any recovery bytes. Never create an empty save
  over one that failed to open.

### Recovering the previous save

- Under the lock, stop new play and let pending writes finish. Before step 16, send the play held in
  memory before switching. If delivery stalls, retry with the original save still active. Keep its
  sign-in with the folder so the game can resume from its last stored link. The
  [early crash limit](./README.md#the-build-order) still applies.
- Once writers stop, keep the old folder with its device identity, histories, plan, steps and any
  durable unsent links. Load leaves the old store in place. Before a migration commits, copy the
  stopped store under a new name. Pair that untouched snapshot with `before` and the old build. Only
  the successor opens and converts the original `playDatabase` after commit.
- Record which store and build go with `before` beside the folder switch. Without a folder switch,
  retain the existing recovery pair. A failed copy or switch leaves the current and previous pairs
  alone. Remove only unreferenced copies after commit.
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
  [open the matching store](./device-store.md#opening-saved-play) before play. Its old format marks
  unfinished work. Apply the matching reset once, then any later conversions. Keep one notice until
  dismissed, including with a new or memory store.
- While saves are disposable, build no reader of old play shapes. Once preservation starts,
  [check every release](./sqlite.md#constraints). A conversion keeps the surviving plan. Online
  changes must separately [prove that unsent play survives](./device-store.md#tests).

## Build steps

Write each test first. The numbers and dependencies are from
[#1921](https://github.com/zgeoff/vers/issues/1921). Keep the live game untouched. Add no app to
`deploy.config.ts` before step 24 and no route in the live game before step 25.

Run the browser cases in Chromium, Firefox and WebKit. For each offline reopen, stop the test origin
behind a proxy that logs attempts and drops connections. Keep it down for the page and every worker,
including workers started later. Check that no request reaches the server.

With **step 9**, run [SQLite's cases](./sqlite.md#tests),
[the takeover test](./change-device.md#build-steps) and
[the portable save tests](#portable-save-tests) on the plain page. Use two local builds to test
upgrades.

1. **Step 11, after 10.** Before publishing, run [the update tests](#update-tests) with the first
   build and a local successor. Publish step 9's plain page with step 10's placeholders, the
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

3. **Step 26, after 11, 17 and 22.** Put step 22's solo screens in the offline app through
   `@vers/web/screens`. Connect the save controls and updates. Use step 16's IndexedDB adapter for
   unsent play in the first offline build published after step 16 and every later build. If step 11
   used memory, open its save from the game's last stored link. Repeat the update and portable save
   tests with the published builds and run [the device cases](./device.md#tests).

### Update tests

- In step 26, update from the actual step 11 build and from the last published build at the same
  origin. Check the avatar, goods and quest progress against the applicable migrations. Include an
  update without a wipe. For a memory store, count only play that reached the game before closing.
- Start a repeating fight. From step 16, include an unsent link in IndexedDB, using two local
  IndexedDB builds if the last published build used memory. Save the successor and close while the
  old build finishes the fight. Reopen offline. Kill the page again after `finished` but before
  commit. Each restart sees the old pair. Count one old-rules close and no intervening start. Stop
  cleanup after commit. A waiting tab takes the lock, opens the new pair and continues the plan once
  under the new rules.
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
  device play stay intact. Repeat from just after that wipe. All later progress survives.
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
  before commit. Both old pairs stay intact. Kill it after commit, during sign-in and during
  cleanup. Check the imported pair, then recover the destination offline. Check its original
  history, next step and one settlement. Interrupt recovery on each side of the switch too. Exhaust
  space while copying the store. Neither existing pair changes.
- Kill the page after takeover commits and before sign-in is saved. Reopen offline. Check one change
  of history per avatar, the same device ID and sign-in number, and no extra takeover on the next
  reopen.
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
  [the same fight](./formats.md#formats). Only the copy loses the stage in progress.
- **Settle a copy with the exporting build.** Its rules can pay completed fights without waiting for
  the running fight or asking the next build to carry old code.
- **Keep the build choice private to the offline app.** Tying it to the save commit keeps the right
  build available across a crash without changing the header or the `CurrentSave` fields.

## Builder decides

- Internal names, how the service worker finds a build's files, and the wording of warnings.
