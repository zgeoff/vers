# Versions and the rules file

A rules version is everything that can change a result, under one number. Its code is one built file
that never changes, and the device and the server run the same rules from it. The first step closes
a gap in today's version, which misses three kinds of change, and it needs nothing else in this
folder. The [overview](./README.md) defines the entry and the `RulesFiles` port.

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

### Step one, on today's model

```ts
// @vers/idle-core/replay: the one entry point that the version hashes, and the only export of
// anything that can change a fight
export { buildSimulationInput, createSimulation, createSimulationDriver, runSimulation };

// @vers/contract-replay: the raw inputs of a fight, never what the caller's own code made of them
const ReplaySegmentInputSchema = z.object({
  protocol: z.literal(2),
  simVersion: z.string(),
  content: EncounterContentSchema,
  source: z.object({
    id: z.string(),
    avatarID: z.string(),
    contentVersion: z.string(),
    encounterNode: EncounterNodeSchema,
    buildSnapshot: BuildSnapshotSchema,
    seed: z.string(),
  }),
  failureAction: z.enum(['abort', 'retry']),
  // …existing duration, expectedCheckpointCount and stopAtState
});

// @vers/contract-activity: the level goes, because each version works it out from the XP
const BuildSnapshotSchema = z.object({ xp: z.int() });
```

### The rules file

```ts
// @vers/rules-bundle: its index is what CI builds into one file

const answer = rules.applyEntry(input, core, draft); // → RuleAnswer

interface Rules {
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
  readonly openDrops: (
    content: ContentDocument,
    sealed: ReadonlyArray<ItemRecord>,
    key: Uint8Array,
  ) => ReadonlyArray<ItemRecord>;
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

type EntryDraft = Pick<Entry, 'body' | 'kind'>; // before completeDraft, a start's body holds its run alone
```

[The avatar's rules](./avatar-rules.md#contracts) holds the types that this file passes through.

### The bucket and the table

```sql
-- the bucket holds rules/<sha256>.js and rules/<sha256>.results.json
CREATE TABLE rules_versions (
  number            integer PRIMARY KEY, -- counts up by one
  file_hash         text NOT NULL,       -- may repeat: undoing a change is a new number for an old file
  content_version   text NOT NULL,
  key_version       integer NOT NULL,
  lowest_app_number integer NOT NULL,
  created_at        timestamptz NOT NULL,
  replaced_at       timestamptz          -- null for the current one
);
```

### The server's threads

```ts
// owned by the replay service, then by the game service that takes its place

const run = await rulesThreads.run({ fileHash, call: 'replaySegment', input, deadlineMs: 90_000 });
// → { kind: 'done', output } | { kind: 'stopped', reason: 'crashed' | 'deadline' | 'file-missing' }
```

### The shared chains

```ts
// @vers/avatar-rules: inputs are written by hand, and results are recorded from them

interface SharedChain {
  readonly name: string; // 'left-after-a-step'
  readonly content: ContentDocument;
  readonly facts: ReadonlyArray<RevealedNode>;
  readonly mapSeed: number;
  readonly from: Stated;
  readonly drafts: ReadonlyArray<EntryDraft>;
}

// one for each draft: the fingerprint of the state it left, or why it was refused
type ChainResult = ReadonlyArray<{ readonly result: string } | { readonly refused: RefusalReason }>;
```

## How a version is made

The author of a change never picks a number, and never edits a released file.

1. In the PR, CI builds the file and plays the shared chains with it. A chain whose recorded result
   differs fails the check, until the author runs `bun run rules:record` and commits the new
   results.
2. On main, the release builds the file once. When its hash is the current one, it stops here.
3. It uploads the file and its results to the bucket, under the hash.
4. The server loads the file from the bucket, and plays the shared chains in its own binary.
5. The release adds a row with the next number, and sets `replaced_at` on the row before. The
   version is now live.

Publishing content or replacing a key does step 5 alone, with the current file. To undo a bad rule,
the release adds a row that names the older file.

## How each side gets the functions

- **In a browser,** the adapter fetches the file by its hash, checks the bytes against it, saves
  them and imports them. After that it needs no connection.
- **In an app that can't download code,** the adapter answers from the versions built into that app.
  The app's own build may rewrite the file for its engine, so CI plays each version's shared chains
  on that engine and compares the stored results.
- **On the server,** a thread for each file loads it from a local copy, whose hash is checked. The
  thread ends at the deadline, and the next run starts a new one.
- **In the simulator and tests,** the adapter reads the file from disk.

## Constraints

**The version:**

- Changing the weapon's damage, life per level, an encounter roll, XP, an item roll or the map gives
  the file another hash. A test makes each change in a copy and checks it. Item rolls and the map
  join in step 5, and the rest in step 1.
- Every function that can change a result is exported only by the hashed entry point.
- A stage opens, plays, closes and rolls its loot under one version. Anything else done while it is
  open uses that version too.
- A start uses the newest version that is ready on the device, even over an open stage.
- A version number never goes down along a chain.
- The server takes new entries under a replaced version for `versionWindowDays` after `replaced_at`.
  The value is 3. A step or a close whose stage opened in time is always taken.
- A version is usable on a device only when its file and its content are both saved there.

**The file:**

- It is one ES module with no imports, built on one pinned Bun version. The name is the SHA-256 of
  its bytes.
- It is built once. Nobody rebuilds a released file, because another Bun version gives other bytes.
- It is at most 48 KB compressed.
- It uses the language and built-ins of ES2022, and one thing from its host, `TextEncoder`. A type
  check of the rules packages with only the ES2022 library fails on anything newer.
- It hashes with `@noble/hashes`, never with the host's `crypto`.
- Everything that crosses its edge is `Json`, a `Uint8Array` key, or a `Stage` it made.

**Keeping and retiring:**

- A released file, its results, its content and its key root are never deleted. After its days are
  up, a version takes no new entries, but delivered play is still proved under it.
- A device keeps the current version's file and the file of any open stage. It drops the rest.
- When a device can't load an old file, everything already saved can still be sent. Only the open
  stage waits, and the player can start another.
- A missing file, a crash or a deadline on the server gives no verdict. The server tries again
  later.
- Before the server moves to a new Bun version, CI plays every file that unproved play names, and
  compares the stored results.

## What the shared chains prove

They prove that one file gives one answer, in each of these places:

| Where                                         | When                           |
| --------------------------------------------- | ------------------------------ |
| Bun, and the server's compiled binary         | Every PR; every release        |
| Chromium, Firefox and WebKit, inside a worker | Every PR that changes the file |
| A bare engine with only `TextEncoder` added   | Every PR that changes the file |
| Hermes, the engine React Native uses          | Every PR that changes the file |

- The chains cover a win, a defeat, a stage left before and after a step, a start over an open
  stage, a level gained and lost progress, a first clear that opens a neighbour, and each refusal.
- Beside them, the same places compare one hash of 2,000 item rolls and one of 8,000 map nodes.
- For each version still taking entries, a new file starts from the last state that the old file's
  results recorded, and plays a start and a close.
- They don't prove that a rule is right. The unit tests and the reviewer of the changed results do
  that.

## Build steps

Main works after each step. Steps 1 to 4 change today's model, and step 5 needs
[the avatar's rules](./avatar-rules.md#build-steps).

1. **Close the version gap.**
   - Move `buildSimulationInput` into the hashed entry point, and stop exporting anything there from
     the package's main one.
   - Send a provider the raw inputs, so each version works out its own weapon, life, level and
     encounter.
   - Take the level out of the build snapshot. The server compares XP alone, because its own level
     curve may be newer than the start's.
   - Record the test corpus once more, since its cases state levels that their XP doesn't give.
   - End every older row in `sim_versions` by setting its `retained_until` to now in the PR's
     migration, because the older providers speak the old shape. Today's retention sweep then
     removes their apps.
   - Let the checker finish its queue before the release. Afterwards, reject any activity that still
     names an ended version, because the sweep fails while one waits.
   - Test it by recording a fight, changing the weapon's damage in a copy of the engine, and
     settling the fight through a provider for the old version at its old pay.
2. **Make the rules portable.** Replace `toSorted` and `isWellFormed` in `@vers/item-gen` and
   `@vers/worldmap-core`, and the host's `crypto` in the corpus. Take `console` out of the engine.
   Add the ES2022 type check. Mark `@vers/idle-core` as free of side effects, so `zod` leaves its
   bundle. Run today's corpus, the item rolls and the map nodes in every place in the table above.
3. **Build and store a file** from today's entry point. Its hash becomes the `sim_versions` value,
   in place of the hash of a second build. Provider apps still replay old versions.
4. **Load files in today's checker.** Run each replay in a thread, from the bucket's file. Then
   delete the provider apps, their deploy step and their contract. The replay stays inside today's
   transaction, which ends with today's path.
5. **Build the file from `@vers/rules-bundle`,** with `rules_versions`, and play the shared chains
   in every place in the table. Test accounts are the first to play under it.
6. **Add the `RulesFiles` port,** its contract tests and its adapters for disk and the browser. The
   device design wires them in.

## Decisions

- **One built file for each version, loaded by both sides.** Keeping an old version alive then costs
  one stored file, where today it costs a running app.
- **The rules must run on any JavaScript engine,** because the game isn't bound to a browser. Which
  wrapper a phone or desktop app uses is settled elsewhere.
- **No contract keeps an old shape.** vers counts as having no users, so play under older versions
  may be lost when step 1 ships.
- **The event-by-event engine ships apart from this work,** as a new version after step 5.

## Designer's calls and assumptions

- **Content stays outside the file.** Publishing content then needs no build, and a content change
  is still a new version. Turned down: content inside the file, as in the trial.
- **CI builds a file once and stores it.** Turned down: rebuilding an old version from its commit,
  which gave other bytes under another Bun version.
- **The port returns functions, not bytes.** An app store may refuse downloaded code, and such an
  app can still answer from built-in versions. Turned down: a port that returns the file.
- **`buildStageInput` is in the first file.** A released file never gains a function, and the
  detector will need to replay the first version's fights.
- **Today's checker keeps its transaction.** Moving the replay out needs a lease that only the new
  prover's design holds. Turned down: adding one to code that will be deleted.
- **The thread's code ships in the image as a file.** The compiled binary can't find a thread that
  exists only in the source. Turned down: a second entry point in the binary, which had fewer tests
  in the trial.
- **Assumes** one file gives the same results everywhere. In trials, a 73 KB file with fights and XP
  matched across Bun, the server's binary and the workers of Chromium, Firefox and Playwright's
  WebKit. Step 2 checks item and map rolls there. If a place differs, find the operation, ban it in
  the lint rule that guards the engine's arithmetic, and use another.
- **Assumes** Hermes gives the same results. The engine's 12 test fights, 2,000 item rolls and 8,405
  map nodes matched Bun's in the Hermes 0.13 release, after their syntax was lowered and the two
  missing built-ins were added. No released file, avatar rule or schema has run there, and neither
  has the newer Hermes that current React Native ships. Step 2 checks today's rules on a build of
  that newer engine, and step 5 checks the shared chains. If it differs, no app ships on it until it
  matches, and browsers aren't affected.

## Accepted risks

- **When step 1 ships, play that hasn't been proved is lost.** It reaches anyone playing then. The
  game asks them to reload, and they play again.
- **Starts are refused for the minutes between step 1's migration and its deploy.** Players see the
  reload message, and it clears when the deploy ends.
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
