# Versions and the rules file

A rules version is everything that can change a result, under one number. Its code is one built file
that never changes, and the device and the replay service run the same rules from it. Read here how
a version is made and kept, and how each side runs it. To change a number in the content, use
[the workshop](./workshop.md).

## Shape

```mermaid
flowchart LR
  P["PR changes a rule"] --> C["CI: build once, play the shared chains"]
  C -->|on main| B["release: check the live content with the file"]
  B --> G["game service: next number, and the file"]
  G -->|named in replies, then read by hash| D["device: RulesFiles port"]
  G -->|hands it the file| S["replay: one thread for each fight"]
```

Each app carries the newest file, for a completely offline game.

## What a version covers

| Part            | Holds                                                                                          | A new version when      |
| --------------- | ---------------------------------------------------------------------------------------------- | ----------------------- |
| Rules file      | Engine, starting stats, encounter rolls, XP, avatar rules, drop rolls, map geometry and bodies | Its bytes change        |
| Content version | Activities, enemies, drops, counted things, items and crafts                                   | A document is published |

These sit outside it, so changing them makes no version:

- the device's plan, delivery, storage and screens;
- quests and a shop's prices, which no fight reads;
- the loot key's root, because a device never sees what it rolls;
- a node's contents, which are stored when the node is revealed and never change after that.

## Contracts

### The rules file

```ts
// modules/rules: its index is what CI builds into one file

const answer = rules.applyEntry(input, core, draft); // → RuleAnswer

interface Rules {
  readonly createCore: () => AvatarCore;
  // read what was stored. Both throw on another shape
  readonly readCore: (stored: Json) => AvatarCore;
  readonly readRecord: (key: RecordKey, stored: Json) => Json;
  readonly pickLevel: (core: AvatarCore) => number; // from its XP, on this file's own level curve

  readonly pickEntryRole: (kind: string) => Entry['role'];
  readonly collectFacts: (core: AvatarCore, draft: EntryDraft) => ReadonlyArray<FactKey>;
  readonly collectReads: (
    sources: Sources,
    core: AvatarCore,
    draft: EntryDraft,
  ) => ReadonlyArray<RecordKey>;
  readonly completeDraft: (input: ApplyInput, core: AvatarCore, draft: EntryDraft) => EntryDraft;
  readonly applyEntry: (input: ApplyInput, core: AvatarCore, draft: EntryDraft) => RuleAnswer;
  readonly createStage: (input: StageInput, options?: StageOptions) => Stage; // a listener, for the
  // device's hit numbers

  // replay calls it once a closing entry is proved. An offline game calls it on the stated pay
  readonly rollDrops: (input: RollDropsInput) => ReadonlyArray<Drop>;
  // rebuilds a settled stage, so that a tool can play it past the point where the player left
  readonly buildStageInput: (
    sources: Sources,
    place: StagePlace,
    body: OpenStageBody,
  ) => StageInput;
}

// everything that the file exports. A tool needs one more function to play fights of its own
interface RulesFile extends Rules {
  // the encounter that a node or a content pool gives
  readonly buildEncounter: (input: EncounterInput) => EncounterDefinition;
}

// the rule's context, with the stage already playing on this device in place of playStage.
// null makes the file play the stage from its start
interface ApplyInput extends Omit<RuleContext, 'playStage'> {
  readonly stage: Stage | null;
}

interface RollDropsInput extends Pick<StagePay, 'drops' | 'marks'> {
  readonly content: ContentDocument;
  readonly entryID: string; // the closing entry's. Each item's ID starts with it
  readonly place: StagePlace; // so that content can make drops depend on it
  readonly stageKey: Uint8Array;
}

type EntryDraft = Pick<Entry, 'body' | 'kind'>; // before completeDraft, a start's body holds its run alone
```

The types that this file passes through are in [the avatar's rules](./avatar-rules.md#contracts),
[the engine](./engine.md) and [the formats](./formats.md#contracts). `Drop` and how `rollDrops`
works are in [the drops design](./drops.md).

### The port that gives a version's functions

```ts
// the device's half declares the port, because it is the caller
// Adapters: read from the game and saved, in device-browser and device-desktop, and read from disk

const rules = await rulesFiles.load(7); // → { kind: 'loaded', rules } or { kind: 'not-here' }

interface RulesFiles {
  // makes a version usable with no connection
  readonly prepare: (
    version: RulesVersion,
  ) => Promise<{ readonly kind: 'not-available' | 'ready' }>;
  readonly load: (versionNumber: number) => Promise<LoadedRules>;
}

type LoadedRules =
  | { readonly kind: 'loaded'; readonly rules: Rules }
  | { readonly kind: 'not-here' };

interface RulesVersion {
  readonly number: number;
  readonly fileHash: string;
  readonly contentVersion: string;
  readonly lowestAppNumber: number; // an older app can't load this file
  readonly goodForMs: number; // how much longer the game service takes new entries under it
}
```

### The tables

```sql
-- game.db holds these. The workshop reads a released file through the game
CREATE TABLE play_rules_versions (
  number            INTEGER PRIMARY KEY, -- counts up by one
  file_hash         TEXT NOT NULL,       -- repeats when only the content changed
  content_version   TEXT NOT NULL,
  lowest_app_number INTEGER NOT NULL,    -- from the file's results
  play_format       INTEGER NOT NULL,    -- it takes play only while the game's own number is this
  created_at_ms     INTEGER NOT NULL,
  replaced_at_ms    INTEGER              -- null for the current one
) STRICT;
CREATE TABLE play_rules_files (hash TEXT PRIMARY KEY, source TEXT NOT NULL) STRICT;
CREATE TABLE play_contents (version TEXT PRIMARY KEY, document TEXT NOT NULL) STRICT;
-- one row: the repo's content at the last release
CREATE TABLE play_released_content (
  id       INTEGER PRIMARY KEY CHECK (id = 1),
  document TEXT NOT NULL
) STRICT;
```

```ts
// libs/game-contract. A release, a publish and a completely offline game all add a version through it, and nothing
// else does

const answer = await game.addVersion({
  checkedAgainst: 7,
  rulesFile: null,
  content: { kind: 'published', document },
});
// → { kind: 'added', number: 8, contentVersion: '12' }

type AddVersion = (input: {
  readonly checkedAgainst: number | null; // the live version its checks used. Null skips the check for 'stale'
  readonly rulesFile: BuiltRulesFile | null; // null keeps the live one
  readonly content: ContentInput | null; // the same. The game gives a new one its number
}) => Promise<
  | { readonly kind: 'added'; readonly number: number; readonly contentVersion: string }
  | { readonly kind: 'chain-differs'; readonly chain: string } // a shared chain, played by replay
  | { readonly kind: 'not-checked' } // the replay service was busy, stopped or silent. Call again
  | { readonly kind: 'stale'; readonly live: number } // another version went live since the checks
  | { readonly kind: 'unchanged'; readonly number: number } // the live version has all three already
>; // the file, the content and PLAY_FORMAT. The content is compared without its contentVersion

// a publish sends the whole content that goes live. A release sends the repo's own, and the game puts
// what changed in it since the last release into the live content
interface ContentInput {
  readonly kind: 'published' | 'released';
  readonly document: ContentDocument;
}

interface BuiltRulesFile {
  readonly hash: string;
  readonly source: string;
  readonly results: FileResults;
}
```

### The shared chains

```ts
// modules/rules/chains, outside the entry point that becomes the file. Inputs are written by
// hand, and results are recorded from them

interface SharedChain {
  readonly name: string; // 'left-after-a-kill'
  readonly version: number; // the rules version to play under, which the results hold
  readonly content: ContentDocument;
  readonly facts: ReadonlyArray<RevealedNode>;
  readonly mapSeed: number;
  readonly avatarID: string;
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

## How a version is made

The author of a change never picks a number, and never edits a released file.

1. In the PR, CI builds the file and plays the shared chains with it. A chain whose recorded result
   or refusal differs fails the check, until the author runs `bun run rules:record` and commits the
   new results.
2. On main, the release builds the file once. It runs
   [the content check](./workshop.md#changing-the-content) with that file on
   [the content that the game will have](#content-in-a-release). A failure stops the release before
   anything is deployed.
3. Once the new services are up, it runs the check again, on what is live now. It stops here when
   the live version has that file, and the repo's content is the one that the last release carried.
4. It hands the file and the repo's content to `addVersion`. The game has the replay service play
   the shared chains with the file, then saves the file, the content and the row together. The
   version is now live.

**An empty game** starts from the rules file and the content in its image. The first start under a
new `PLAY_FORMAT` takes both as a release does. Any other start adds no version, so a restart undoes
neither a release nor a publish.

### Content in a release

Change [the repo's content](../../../modules/play/starting-content.json) in the same pull request as
the rules that need it, such as a new effect and its affix. The release then makes both live as one
version, with no migration.

The game compares the repo's content with the one that the last release carried, and puts only the
difference into the live content:

- A number that only the repo changed goes live.
- A number that someone tuned on the live game stays, even when the repo changed it too.
- An entry that the repo added goes in. The game removes an entry that the repo took out, whatever
  was tuned in it.
- An entry that a publish added to the live game stays, and one that a publish took out stays out.
- A line whose `stat` the repo changed, or an activity's `encounter` whose `kind` it changed, comes
  whole from the repo, because the tuned number belonged to the old one.

Entries match by the first of `id`, `name`, `archetypeID`, `enemy`, `stat` and `kind` that they
have. When an entry in a list has none of them, the whole list counts as one value.

**The app number.** `modules/rules` holds `LOWEST_APP_NUMBER`. The author raises it when an older
app can't use the file, because a function of `Rules` changed or it needs more from its host. A test
fails when those functions change and the number doesn't. The number never stops an older app from
[sending what it played](./delivery.md#taking-a-request).

**An older file** stays playable after a change to what the file exports. The game asks a file only
for the functions of `Rules`, and ignores any other export.

**Undoing a bad rule.** The author reverts the rule in source. That makes a new file and a new
number, by the same steps. When the bad rule raised `PLAY_FORMAT`, the revert raises it again. The
release never points a new number at an older file.

**Publishing content** adds a version with the current file. A publish that gets `stale` prints the
version that went live, and its author pulls the content and publishes again. A release that gets
`stale` starts again from its content check.

## How each side gets the functions

- **On a device,** the adapter [reads the file from the game](./delivery.md#what-the-device-reads)
  by its hash, checks the bytes against it, saves them and imports them. After that it needs no
  connection.
- **In the replay service,** a thread loads the file that came
  [with the fight](./service-calls.md#calls-between-services). The game service reads each file from
  `game.db`.
- **Completely offline,** the device and the game's worker both read the files that `game.db` holds.
  The app adds the newest one at each start.
- **In the simulator and tests,** the adapter reads the file from disk.

## Constraints

**The version:**

- Changing the weapon's damage, life per level, an encounter roll or XP gives the file another hash.
  So does changing a drop's roll or the map. A test makes each change in a copy and checks it.
- A function that plays a fight or builds its input is exported only by the hashed entry point, and
  by the packages that it is built from. The XP rules are hashed too, and other code may import them
  to show a level or add up XP.
- A stage opens, plays, closes and rolls its loot under one version. Every other entry made while it
  is open uses that version too, except a start.
- A start always uses the newest version that is ready on the device. Over an open stage, the close
  uses the old version, and the start after it uses the newest.
- A version number never goes down along a chain.
- A version's days start when another replaces it, so the live version never ends by its own date.
  They last `versionWindowDays`, which is 3.
- After its days are up, a version opens no new stage and takes no other new entry. The steps and
  the close of a stage that opened in time are still taken, proved and paid, and so is
  [a choice of gear or skill](./avatar-build.md) made while it was open. For a held avatar, the days
  [don't run out](./proving.md).
- A version is usable on a device only when its file and its content are both saved there.

**The play format:**

- Raise the `PLAY_FORMAT` integer in `modules/rules` in each PR that changes what a stored core or
  record `shape`, entry, hash or roll means.
- A file reads its own `shape` alone.
- A raised number [wipes every avatar](./switch.md#wiping-saved-avatars), online and on every
  device. Only a version whose `play_format` is the game's own number takes play, so the wipe ends
  every older version at once, and the release always adds one.

**Completely offline:**

- At each start, the app calls `addVersion` with the rules file and the content that it was built
  with. The stand-in for replay answers `match`, because CI has already played the chains.
- Older versions stay beside the new one. After an update, the new build finishes an open fight with
  the file that it started on, and starts the next on the newest.
- A download leaves the rules files out, and a load ignores any it finds, because they are code.

**The file:**

- It is one ES module with no imports, built on one pinned Bun version. Its name is the SHA-256 of
  its bytes.
- It is built once. Nobody rebuilds a released file, because another Bun version gives other bytes.
- It is at most 48,000 bytes after gzip compression.
- It uses the language and built-ins of ES2022, and one thing from its host, `TextEncoder`. A type
  check of the packages in the file, with only the ES2022 library, fails on anything newer.
- It hashes with `@noble/hashes`, never with the host's `crypto`.
- An unknown kind or a malformed body never makes it throw. `pickEntryRole` answers `other`,
  `collectFacts` and `collectReads` answer empty lists, and `completeDraft` returns the draft
  unchanged. `applyEntry` then refuses it as `malformed`.
- Its functions take and give plain data that canonical JSON can hold, except for a stage key's
  bytes, the fact and record readers, and a `Stage` that the same file made.
- `rollDrops` runs in the replay service, or in the game's worker completely offline. The device
  never calls it, because it never has a key.

**Keeping and retiring:**

- A released file, its results and its content are never deleted between wipes, because play under
  an old version can still arrive and must be proved.
- A device keeps the current version's file and the file of any open stage. It drops the rest.
- When a device can't load an old file, everything already saved can still be sent. Only the open
  stage waits, and the player can start another.

## What the shared chains prove

CI builds the rules file twice and requires matching SHA-256 hashes. It checks the same file against
the recording in every runtime below.

| Where                                                   | When                                         |
| ------------------------------------------------------- | -------------------------------------------- |
| Bun and a compiled executable that uses the replay code | Every PR and release                         |
| Chromium, Firefox and WebKit, inside a worker           | Every PR that changes the file or its inputs |
| A bare engine with only `TextEncoder` added             | Every PR that changes the file or its inputs |

- The compiled executable passes the file's SHA-256 and byte-identical UTF-8 source to
  `readReplayRules` and plays every recorded chain through `createChainPlayer`.
- The chains cover a win, a defeat after a kill, a stage left before and after a kill, a fight of
  each kind of encounter, a start over an open stage, a close under another version, a level gained,
  lost progress, a first clear that opens a neighbour, and each refusal.
- In each runtime, compare the hash of 2,000 drops, the hash of 8,000 map nodes, and four encounters
  with how their fights end, with the recording.
- For each version still taking entries, a new file starts from the last state that the old file's
  results recorded, and plays a start and a close. This check fails when a stored shape changed and
  its author forgot to raise `PLAY_FORMAT`. After a wipe, no older version takes entries.
- Before an app runs fights on another JavaScript engine, add that engine to the table. Its fights
  could otherwise replay differently on the server and pay nothing.
- They don't prove that a rule is right. The unit tests and the reviewer of the changed results do
  that.

## Decisions

- **One built file for each version, loaded by both sides.** Keeping an old version alive then costs
  one stored file.
- **The rules must run on any JavaScript engine,** because the game isn't bound to a browser.
- **The new build finishes the open fight with the rules version that started it.**

## Designer's calls and assumptions

- **A replaced version takes new play for 3 days.** The number is one setting. A stage that opened
  in time still plays to its close after that.
- **Content stays outside the file.** Publishing content then needs no build, and a content change
  is still a new version.
- **The port returns functions, not bytes.** An app that can't load downloaded code can then answer
  from versions built into it.
- **`buildStageInput` is in the first file.** A released file never gains a function, and a later
  detector would need to play the first version's fights.
- **The game keeps each file in `game.db`,** so a version and its file are saved together, devices
  read it through the one public address, and offline needs no other source.
- **Assumes** one file gives the same results everywhere. A 73 KB file with fights and XP matched
  across Bun, a compiled binary and the workers of Chromium, Firefox and Playwright's WebKit. If a
  place gives different results, find the operation that causes them, ban it in the lint rule that
  guards the engine's arithmetic, and use another.

## Accepted risks

- **A change with no effect on results still makes a version,** such as a renamed variable. Devices
  download one more small file, and nothing else happens.
- **A version made in the second that a dead disk loses is gone.** Whoever released or published it
  sees that the live number went back, and does it again. A fight played under the lost number
  waits. When another version took that number, that version pays for the fight if it plays the same
  there. Otherwise the fight is held, and an agent is told.

## Builder decides

- How CI gets its bare engine.
- How the build finds the versions that still take entries.
- The names of the CI jobs.

## Out of scope

- How a reply names versions to the device, which is in [delivery](./delivery.md#contracts).
- The service worker that saves [the web app](./web-app.md#updates) itself.
