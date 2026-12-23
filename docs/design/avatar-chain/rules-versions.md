# Versions and the rules file

A rules version is everything that can change a result, under one number. Its code is one built file
that never changes, and the device and the server run the same rules from it. The first step closes
a gap in today's version, which misses a change to the weapon, to life per level or to the encounter
roll. It needs nothing else in this folder. The [overview](./README.md) defines the entry and the
`RulesFiles` port.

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

### Closing the gap, on today's model

```ts
// @vers/idle-core/replay: the entry point that the version hashes. The package's main one exports
// none of these
export {
  SIMULATION_TIMESTEP_MS,
  buildSimulationInput,
  createSimulation,
  createSimulationDriver,
  runAttempt,
  runSimulation,
};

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
  // …existing duration, expectedCheckpointCount and stopAtState. The failure action goes, because
  // the checker always aborts
});

// @vers/contract-activity: the level goes, because each version works it out from the XP
// The progress reply's optimisticBuild uses this schema too
const BuildSnapshotSchema = z.object({ xp: z.int() });
```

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
  readonly chains: Readonly<Record<string, ChainResult>>;
  readonly lastStates: Readonly<Record<string, Stated>>; // for the next file to read
}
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

**The app number.** `@vers/rules-bundle` holds `LOWEST_APP_NUMBER`. The author raises it when an
older app can't use the file, because a function of `Rules` changed or it needs more from its host.
A test fails when those functions change and the number doesn't. The release copies it to the row.

**Undoing a bad rule.** The author reverts the rule in source, and keeps the newer `shape` with its
reader. That makes a new file and a new number, by the same five actions. The release never points a
new number at an older file.

**Publishing content or replacing a key** adds a row alone, with the current file. `content:publish`
first runs `bun run content:check <file>`, which the owner can also run by itself:

- It loads the live rules file, and plays the shared chains with the new content in place of their
  own. None may throw, or be refused as `malformed`, `unknown-activity` or `build-differs`. Their
  results aren't compared, because tuning changes them.
- It plays each activity through a start and a close, against each enemy pool, at the lowest and the
  highest difficulty. The stage must end before the activity's longest time.
- It finishes within 10 seconds, and lists every failure at once with its activity, pool, difficulty
  and reason. Any failure stops the publish.
- The release runs the same check on the current content before it makes a new file live.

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

- Changing the weapon's damage, life per level, an encounter roll or XP gives the file another hash.
  A test makes each change in a copy and checks it. Once the file holds the avatar's rules, so do an
  item roll and the map.
- A function that plays a fight or builds its input is exported only by the hashed entry point. The
  XP rules are hashed too, and other code may import them to show a level or add up XP.
- A stage opens, plays, closes and rolls its loot under one version. Anything else done while it is
  open uses that version too.
- A start uses the newest version that is ready on the device, even over an open stage.
- A version number never goes down along a chain.
- A file never reads a shape newer than its own, and `readCore` throws on one. The release refuses a
  file whose `shape` is below any released file's.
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
- In today's checker, every run in one pass shares what is left of the pass's 90 seconds, and each
  gets 30 at most. At the deadline the transaction rolls back and the activity is tried again later,
  as today.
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

- The chains cover a win, a defeat, a stage left before and after a cleared wave, a start over an
  open stage, a close under another version, a level gained, lost progress, a first clear that opens
  a neighbour, and each refusal.
- Beside them, the same places compare one hash of 2,000 item rolls and one of 8,000 map nodes.
- For each version still taking entries, a new file starts from the last state that the old file's
  results recorded, and plays a start and a close.
- They don't prove that a rule is right. The unit tests and the reviewer of the changed results do
  that.

## Build steps

Main works after each step. The first four change today's model, and the fifth needs every step of
[the avatar's rules](./avatar-rules.md#build-steps).

1. **Close the version gap.** This ships to production and closes play there, so it needs the
   owner's go-ahead when it merges.
   - Move the functions listed [above](#closing-the-gap-on-todays-model) into the hashed entry
     point.
   - Send a provider the raw inputs, so each version works out its own weapon, life, level and
     encounter.
   - Take the level out of the build snapshot, and compare XP alone. The server's own level curve
     may be newer than the start's.
   - Record the test corpus once more, with each case's level kept and its XP set to the lowest for
     that level.
   - Refuse a continuation under an ended version with `SIM_VERSION_EXPIRED`, before anything in its
     request is stored. The device handles it as it does for a start.
   - In the migration, set `retained_until` to now on every row of `sim_versions`, and reject every
     activity that is active or has unproved checkpoints, parked and quarantined ones included. Move
     each chain's verified anchor to the last checkpoint those activities had proved, then its
     appended anchor onto that, and clear its replay flag. This is what a rejection does today, in
     SQL, because the status table allows no move out of `quarantined`.
   - Test the migration on one activity in each status, with and without proved checkpoints. A new
     start on the same node must be admitted and settle.
   - Test the gap by recording a fight in a copy of the engine with another weapon. A provider
     process runs that copy, and the service runs the unchanged engine. The two engines must give
     the fight different XP, and it must settle at the copy's.
2. **Make the rules portable.** Replace `toSorted` and `isWellFormed` in `@vers/item-gen` and
   `@vers/worldmap-core`, and the host's `crypto` in the corpus. Take `console` out of the engine.
   Add the ES2022 type check. Mark `@vers/idle-core` as free of side effects, so `zod` leaves its
   bundle. Run today's corpus, the item rolls and the map nodes in every place in the table above.
3. **Build and store a file** from today's entry point. Its hash becomes the `sim_versions` value,
   in place of the hash of a second build. Provider apps still replay old versions.
4. **Load files in today's checker.** Run each replay in a thread, from the bucket's file. Then
   delete the provider apps, their deploy step and their contract. The replay stays inside today's
   transaction, which ends with today's path.
5. **Ship the avatar's rules.** Build the file from `@vers/rules-bundle`, add `rules_versions` and
   `content:check`, and play the shared chains in every place in the table. The owner publishes the
   first content with activities, which today's path takes as an ordinary content version. Test
   accounts are the first to play under it.
6. **Add the `RulesFiles` port,** its contract tests and its adapters for disk and the browser. The
   device design wires them in.

## Decisions

- **One built file for each version, loaded by both sides.** Keeping an old version alive then costs
  one stored file, where today it costs a running app.
- **The rules must run on any JavaScript engine,** because the game isn't bound to a browser. Which
  wrapper a phone or desktop app uses is settled elsewhere.
- **No contract keeps an old shape.** vers counts as having no users, so closing the version gap may
  end the play before it. That release is only ever fixed forward, and never rolled back past.
- **The event-by-event engine ships apart from this work,** as a new version once the avatar's rules
  have shipped.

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
  WebKit. Making the rules portable checks item and map rolls there. If a place differs, find the
  operation, ban it in the lint rule that guards the engine's arithmetic, and use another.
- **Assumes** Hermes gives the same results. The engine's 12 test fights, 2,000 item rolls and 8,405
  map nodes matched Bun's in the Hermes 0.13 release, after their syntax was lowered and the two
  missing built-ins were added. No released file, avatar rule or schema has run there, and neither
  has the newer Hermes that current React Native ships. Making the rules portable checks today's
  rules on a build of that newer engine, and shipping the avatar's rules checks the shared chains.
  If it differs, no app ships on it until it matches, and browsers aren't affected.

## Accepted risks

- **When the version gap closes, play that hasn't been proved is lost.** It reaches anyone playing
  then. The game asks them to reload, and they play again.
- **Starts are refused for the minutes between that migration and its deploy.** Players see the
  reload message, and it clears when the deploy ends.
- **The old service can make a continuation in those minutes.** It reaches a player whose last fight
  had already landed. Their activity is parked, and the daily sweep fails and names its version. A
  second run of the migration's statements for that version puts it right.
- **A change with no effect on results still makes a version,** such as a renamed variable. Devices
  download one more small file, and nothing else happens.

## Builder decides

- The bucket's provider and address, and how CI gets its Hermes and bare engines.
- How the build finds the versions that still take entries.
- The number of threads that may run at once, and where the server keeps its copies.
- The names of the CI jobs.
- How the gap's test gives its provider process another copy of the engine.

## Out of scope

- How a reply names versions to the device, and how a device warns that its days are running out.
- The service worker that saves the web app itself.
- Moving play from an app that is too old to load a new file.

## Open questions

- **The owner: how many days does play under a replaced version still count?** Until then
  `versionWindowDays` is 3, as today. An app that waits for a store's review needs more.
- **The owner: does content live in files or in the database?** Until then it stays in the database,
  and a content version means the same in both.
