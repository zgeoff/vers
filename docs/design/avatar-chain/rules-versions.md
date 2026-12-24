# Versions and the rules file

A rules version is everything that can change a result, under one number. Its code is one built file
that never changes, and the device and the server run the same rules from it. Read here how a
version is made and kept, how each side runs it, and how the owner changes a number in the content.
Find the entry and the `RulesFiles` port in the [overview](./README.md).

## Shape

```mermaid
flowchart LR
  P["PR changes a rule"] --> C["CI: build once, play the shared chains"]
  C -->|on main| B["bucket: file and its results"]
  B --> R["row in rules_versions: next number"]
  R -->|named in replies| D["device: RulesFiles port"]
  R --> S["prover: one thread for each file"]
  B --> D
  B --> S
```

## What a version covers

| Part            | Holds                                                                                                       | A new version when      |
| --------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------- |
| Rules file      | Engine, starting stats, encounter rolls, XP, avatar rules, item and craft rolls, map geometry, body schemas | Its bytes change        |
| Content version | Activities and their policies, enemies, loot, recipes and prices                                            | A document is published |
| Key version     | Which root the loot keys derive from, and never the secret                                                  | The root is replaced    |

The plan, delivery, storage and screens sit outside it, so changing them makes no version. A node's
contents aren't covered either: the server turns its secret into a stored seed and roll when it
reveals the node, and they never change after that.

## Contracts

### The rules file

```ts
// @vers/rules-bundle: its index is what CI builds into one file

const answer = rules.applyEntry(input, core, draft); // → RuleAnswer

interface Rules {
  readonly createCore: (mode: AvatarCore['mode']) => AvatarCore;
  // read what any earlier version stored, and give each field it lacks a default
  readonly readCore: (stored: Json) => AvatarCore;
  readonly readRecord: (key: RecordKey, stored: Json) => Json;

  readonly pickEntryRole: (kind: string) => Entry['role'];
  readonly collectFacts: (core: AvatarCore, draft: EntryDraft) => ReadonlyArray<FactKey>;
  readonly collectReads: (
    sources: Sources,
    core: AvatarCore,
    draft: EntryDraft,
  ) => ReadonlyArray<RecordKey>;
  readonly completeDraft: (input: ApplyInput, core: AvatarCore, draft: EntryDraft) => EntryDraft;
  readonly applyEntry: (input: ApplyInput, core: AvatarCore, draft: EntryDraft) => RuleAnswer;
  readonly createStage: (input: StageInput) => Stage;

  // for the server
  // one call covers the drops of one avatar's stage
  readonly openDrops: (input: OpenDropsInput) => ReadonlyArray<ItemRecord>;
  readonly dropOpenStage: (core: AvatarCore, charge: 'as-leaving' | 'nothing') => AvatarCore; // for a rejection
  // rebuilds a settled stage, so a later detector can play it past the point where the player left
  readonly buildStageInput: (
    sources: Sources,
    place: StagePlace,
    body: OpenStageBody,
  ) => StageInput;
}

// the rule's context, with the stage already playing on this device in place of playStage.
// null makes the file play the stage from its start
interface ApplyInput extends Omit<RuleContext, 'playStage'> {
  readonly stage: Stage | null;
}

interface OpenDropsInput {
  readonly content: ContentDocument;
  readonly rollID: string; // the finder's, from the stage's place; an item record doesn't hold it
  readonly sealed: ReadonlyArray<ItemRecord>;
  readonly key: Uint8Array;
}

type EntryDraft = Pick<Entry, 'body' | 'kind'>; // before completeDraft, a start's body holds its run alone
```

The types that this file passes through are in [The avatar's rules](./avatar-rules.md#contracts).

### The bucket and the table

```sql
-- the bucket holds rules/<sha256>.js and rules/<sha256>.results.json
CREATE TABLE rules_versions (
  number            integer PRIMARY KEY, -- counts up by one
  file_hash         text NOT NULL,       -- repeats when only the content or the key changed
  content_version   text NOT NULL,
  key_version       integer NOT NULL,
  lowest_app_number integer NOT NULL,    -- from the file's results
  created_at        timestamptz NOT NULL,
  replaced_at       timestamptz          -- null for the current one
);
```

### The server's threads

```ts
// owned by the replay service, then by the game service that takes its place. Today's file exports
// replaySegment, which takes a ReplaySegmentInput and gives today's ReplaySegmentOutput

const run = await rulesThreads.run({ fileHash, call: 'replaySegment', input, deadlineMs: 30_000 });
// → { kind: 'done', output } | { kind: 'stopped', reason: 'crashed' | 'deadline' | 'file-missing' }
```

### The shared chains

```ts
// @vers/rules-bundle/chains, outside the entry point that becomes the file. Inputs are written by
// hand, and results are recorded from them

interface SharedChain {
  readonly name: string; // 'left-after-a-wave'
  readonly version: number; // the rules version to play under, which the results hold
  readonly content: ContentDocument;
  readonly facts: ReadonlyArray<RevealedNode>;
  readonly mapSeed: number;
  readonly avatarID: string; // and the rollID
  readonly from: Stated;
  readonly drafts: ReadonlyArray<EntryDraft>;
}

// one for each draft: the fingerprint of the state it left, or why it was refused
type ChainResult = ReadonlyArray<{ readonly result: string } | { readonly refused: RefusalReason }>;

interface FileResults {
  readonly shape: number; // the core's shape in this file
  readonly lowestAppNumber: number;
  // the inputs too, because the ones in the source change after this file is released
  readonly chains: ReadonlyArray<{ readonly input: SharedChain; readonly result: ChainResult }>;
  readonly lastStates: Readonly<Record<string, Stated>>; // by chain name, for the next file to read
}
```

## Changing a number in the content

The owner tunes the game with three commands. None needs a release or a code change.

1. Run `bun run content:pull`. It writes the live content to `content.json`, which git ignores.
2. Change the number in that file, such as an enemy's life.
3. Run `bun run content:check`. Within 10 seconds, it prints the live content beside the new one:
   the share of fights won, their length, and the XP and drops they pay. When the change breaks
   something, it lists every failure.
4. Run `bun run content:publish`. It runs the check again, gives the content the next version
   number, makes it live and prints the number.
5. Reload the game, wait for the map to refresh, and start a fight yourself. Auto-retry keeps the
   old content for every fight that it starts.
6. Compare the version in the game's status line, such as "Content 8", with the number that the
   publish printed. If you started before the map had refreshed, the line shows the older number.
   Stop that fight and start another.

To undo a publish, run `bun run content:pull 7` to get the content of version 7, then publish that.
The commands read the database's address from 1Password.

**The check:**

- It plays each activity through a start and a close, against each enemy pool, at the lowest and the
  highest difficulty. The avatar's level is the difficulty, and both contents use the same 20 seeds.
- A failure is a start or a close that the rules refuse, a crash, or a fight that ends at the
  longest time or the event limit. The check then skips the other seeds for that pool and
  difficulty.
- A largest possible fight whose opening or closing entry would be over 32 KiB is a failure too.
- Content with no activities passes with nothing played. When only the new content has activities,
  the check prints its side alone.
- It names the activity, pool, difficulty and reason of each failure. Any failure stops the publish.

## How a version is made

The author of a change never picks a number, and never edits a released file.

1. In the PR, CI builds the file and plays the shared chains with it. A chain whose recorded result
   or refusal differs fails the check, until the author runs `bun run rules:record` and commits the
   new results.
2. On main, the release builds the file once. When its hash is the current one, it stops here.
3. It uploads the file and its results to the bucket, under the hash.
4. The server loads the file from the bucket, and plays the shared chains in its own binary.
5. The release runs the content check on the live content with the new file, and then adds a row.
   The version is now live.

**The app number.** `@vers/rules-bundle` holds `LOWEST_APP_NUMBER`. The author raises it when an
older app can't use the file, because a function of `Rules` changed or it needs more from its host.
A test fails when those functions change and the number doesn't. The release copies it to the row.

**Undoing a bad rule.** The author reverts the rule in source, and keeps the newer `shape` with its
reader. That makes a new file and a new number, by the same five actions. The release never points a
new number at an older file.

**Publishing content or replacing a key** adds a row alone, with the current file.

**Adding a row.** A release, a publish and a key replacement can't overwrite each other:

- Each one reads the live row before its checks. In one transaction, it then sets `replaced_at` on
  that row and inserts the next number. When that row is no longer live, it writes nothing.
- A release that loses says so in its log, and starts again from its fourth action.
- A publish that loses prints the version that went live, and the owner runs it again.
- A pulled file names the content version that was live when it was pulled, even when it holds an
  older one's content. When another publish has replaced that live version, the publish refuses the
  file, and the owner pulls again.

## How each side gets the functions

- **In a browser,** the adapter fetches the file by its hash, checks the bytes against it, saves
  them and imports them. After that it needs no connection.
- **In an app that can't download code,** the adapter answers from the versions built into that app.
  The app's own build may rewrite the file for its engine, so CI plays the chains stored with each
  version's file on that engine and compares the results.
- **On the server,** a thread for each file loads it from a local copy, whose hash is checked. The
  thread ends at the deadline, and the next run starts a new one.
- **In the simulator and tests,** the adapter reads the file from disk.

## Constraints

**The version:**

- Changing the weapon's damage, life per level, an encounter roll or XP gives the file another hash.
  A test makes each change in a copy and checks it. Once the file holds the avatar's rules, the same
  goes for an item roll and the map.
- A function that plays a fight or builds its input is exported only by the hashed entry point. The
  XP rules are hashed too, and other code may import them to show a level or add up XP.
- A stage opens, plays, closes and rolls its loot under one version. Every other entry made while it
  is open uses that version too, except a start.
- A start always uses the newest version that is ready on the device. Over an open stage, the close
  uses the old version and the start after it the newest.
- A version number never goes down along a chain.
- A file never reads a shape newer than its own, and `readCore` throws on one. The release refuses a
  file whose `shape` is below any released file's.
- A version's days start when another replaces it, so the live version never ends by its own date.
  They last `versionWindowDays`, which is 3.
- After its days are up, a version opens no new stage and takes no other new entry. The steps and
  the close of a stage that opened in time are still taken, proved and paid. For an avatar that a
  person is checking, the days [don't run out](./proving.md#constraints).
- A version is usable on a device only when its file and its content are both saved there.
- Until the device design wires in the `RulesFiles` port, a device can't load an older file. It
  stops an open fight from another version, as
  [the version gap's design](./version-gap.md#constraints) says.

**The file:**

- It is one ES module with no imports, built on one pinned Bun version. The name is the SHA-256 of
  its bytes.
- It is built once. Nobody rebuilds a released file, because another Bun version gives other bytes.
- It is at most 48 KB compressed.
- It uses the language and built-ins of ES2022, and one thing from its host, `TextEncoder`. A type
  check of the rules packages with only the ES2022 library fails on anything newer.
- It hashes with `@noble/hashes`, never with the host's `crypto`.
- An unknown kind or a malformed body never makes it throw. `pickEntryRole` answers `other`,
  `collectFacts` and `collectReads` answer empty lists, and `completeDraft` returns the draft
  unchanged. `applyEntry` then refuses it as `malformed`.
- Its functions take and give plain data that canonical JSON can hold, except for the loot key's
  bytes, the fact and record readers, and a `Stage` that the same file made.

**Keeping and retiring:**

- A released file, its results, its content and its key root are never deleted, because play under
  an old version can still arrive and must be proved.
- In today's checker, every run in one pass shares what is left of the pass's 90 seconds, and each
  gets 30 at most. At the deadline the transaction rolls back and the activity is tried again later,
  as today.
- A device keeps the current version's file and the file of any open stage. It drops the rest.
- When a device can't load an old file, everything already saved can still be sent. Only the open
  stage waits, and the player can start another.
- A missing file, a crash or a deadline on the server gives no verdict. The server tries again
  later.
- Before the server moves to a new Bun version, CI plays the chains stored with each file that still
  takes entries, or that an open stage or unproved play names. It compares the stored results.

## What the shared chains prove

They prove that one file gives one answer, in each of these places:

| Where                                         | When                           |
| --------------------------------------------- | ------------------------------ |
| Bun, and the server's compiled binary         | Every PR; every release        |
| Chromium, Firefox and WebKit, inside a worker | Every PR that changes the file |
| A bare engine with only `TextEncoder` added   | Every PR that changes the file |
| Hermes, the engine React Native uses          | Every PR that changes the file |

- The chains cover a win, a defeat, a stage left before and after a cleared wave, a start over an
  open stage, a close under another version, a level gained, lost progress, a first clear that opens
  a neighbour, and each refusal.
- Beside them, the same places compare one hash of 2,000 item rolls and one of 8,000 map nodes.
- For each version still taking entries, a new file starts from the last state that the old file's
  results recorded, and plays a start and a close.
- They don't prove that a rule is right. The unit tests and the reviewer of the changed results do
  that.

## Build steps

Main works after each step. The first five change today's model, and the sixth needs every step of
[the avatar's rules](./avatar-rules.md#build-steps).

1. **Publish content without a release.** This needs only the fix that keeps the live version from
   ending by its date. Today's code refuses content newer than a constant that each release copies,
   and rolls items from a table with a line for each content version.
   - Use the one draw order for every content version, and delete that table.
   - Remove the highest-version limit from the publish, the release's checks, the start check and
     the deploy.
   - Delete the content digest check, which asks for a new content version when code changes. A test
     of recorded item rolls and node contents takes its place.
   - Add `content:pull` and `content:check`. Make `content:publish` number the version, and refuse a
     stale file in the transaction that moves today's pointer. Until step 6, the check plays today's
     fight, which has no entries to measure, and stops each one at 30 minutes of play.
   - Show the running fight's content version in the status line that says what is saved, from the
     fight's first moment. Take it from the fight's own activity, never from the map or the live
     version.
   - Test that a publish with no release admits a fight under the new content and settles it with a
     drop. Test that a fight started from the old map shows the old number.
2. **Close the version gap,** by [its own design](./version-gap.md). It needs the owner's go-ahead
   when it merges.
3. **Make the rules portable.** Replace `toSorted` and `isWellFormed` in `@vers/item-gen` and
   `@vers/worldmap-core`, and the host's `crypto` in the corpus. Take `console` out of the engine.
   Add the ES2022 type check. Mark `@vers/idle-core` as free of side effects, so `zod` leaves its
   bundle. Run today's corpus, the item rolls and the map nodes in every place in the table above,
   and `@vers/chain`'s fixture of entries once that package exists.
4. **Build and store a file** from today's entry point. Its hash becomes the `sim_versions` value,
   in place of the hash of a second build. Provider apps still replay old versions.
5. **Load files in today's checker.** Run each replay in a thread, from the bucket's file. Then
   delete the provider apps, their deploy step and their contract. The replay stays inside today's
   transaction until today's path is deleted.
6. **Ship the avatar's rules.** Build the file from `@vers/rules-bundle`, add `rules_versions`, and
   play the shared chains in every place in the table. The content check now plays the rules file,
   and a publish moves today's content pointer in the same transaction as the row. The owner
   publishes the first content with activities. Nothing plays under it until
   [the game switches over](./README.md#switching-the-game-over).
7. **Add the `RulesFiles` port,** its contract tests and its adapters for disk and the browser. The
   device design wires them in.

## Decisions

- **One built file for each version, loaded by both sides.** Keeping an old version alive then costs
  one stored file, where today it costs a running app.
- **The rules must run on any JavaScript engine,** because the game isn't bound to a browser. Which
  wrapper a phone or desktop app uses is settled elsewhere.
- **No contract keeps an old shape,** because vers counts as having no users.
- **[The event-by-event engine](./engine.md) goes in before the game switches over,** so no real
  play is ever stored under today's engine.

## Designer's calls and assumptions

- **Content stays outside the file.** Publishing content then needs no build, and a content change
  is still a new version. Turned down: content inside the file, as in the trial.
- **CI builds a file once and stores it.** Turned down: rebuilding an old version from its commit,
  which gave other bytes under another Bun version.
- **The port returns functions, not bytes.** An app store may refuse downloaded code, and such an
  app can still answer from built-in versions. Turned down: a port that returns the file.
- **An undo is a new build.** An older file can't read state that a newer one wrote. Turned down: a
  new number for the older file, which would need every shape to stay readable backwards.
- **The shared chains live with the bundle.** They play fights, and `@vers/avatar-rules` can't
  import the engine. Turned down: a runner in `@vers/scripts`, away from what it tests.
- **`buildStageInput` is in the first file.** A released file never gains a function, and the
  detector will need to replay the first version's fights.
- **Today's checker keeps its transaction.** Moving the replay out needs a lease that only the new
  prover's design holds. Turned down: adding one to code that will be deleted.
- **The thread's code ships in the image as a file.** The compiled binary can't find a thread that
  exists only in the source. Turned down: a second entry point in the binary, which had fewer tests
  in the trial.
- **Assumes** one file gives the same results everywhere. In trials, a 73 KB file with fights and XP
  matched across Bun, the server's binary and the workers of Chromium, Firefox and Playwright's
  WebKit. Check item and map rolls there in "Make the rules portable". If a place differs, find the
  operation, ban it in the lint rule that guards the engine's arithmetic, and use another.
- **Assumes** Hermes gives the same results. The engine's 12 test fights, 2,000 item rolls and 8,405
  map nodes matched Bun's in the Hermes 0.13 release, after their syntax was lowered and the two
  missing built-ins were added. No released file, avatar rule or schema has run there, and neither
  has the newer Hermes that current React Native ships. Check today's rules on a build of that newer
  engine in "Make the rules portable", and the shared chains in "Ship the avatar's rules". If it
  differs, no app ships on it until it matches, and browsers aren't affected.

## Accepted risks

- **A change with no effect on results still makes a version,** such as a renamed variable. Devices
  download one more small file, and nothing else happens.

## Builder decides

- The bucket's provider and address, and how CI gets its Hermes and bare engines.
- How the build finds the versions that still take entries.
- The number of threads that may run at once, and where the server keeps its copies.
- The names of the CI jobs.

## Out of scope

- How a reply names versions to the device, and how a device warns that its days are running out.
- The service worker that saves the web app itself.
- Moving play from an app that is too old to load a new file.

## Open questions

- **The owner: how many days does play under a replaced version still count?** Until then
  `versionWindowDays` is 3, as today. An app that waits for a store's review needs more.
- **The owner: does content live in files or in the database?** Until then it stays in the database,
  and a content version means the same in both.
