# Versions and the rules file

A rules version is everything that can change a result, under one number. Its code is one built file
that never changes, and the device and the replay service run the same rules from it. Read here how
a version is made and kept, and how each side runs it. To change a number in the content, use
[the workshop](./workshop.md).

## Shape

```mermaid
flowchart LR
  P["PR changes a rule"] --> C["CI: build once, play the shared chains"]
  C -->|on main| B["bucket: file and its results"]
  B --> G["game service: next number, and the file"]
  G -->|named in replies, then read by hash| D["device: RulesFiles port"]
  G -->|hands it the file| S["replay: one thread for each fight"]
```

The completely offline game carries one file, the newest, inside the app.

## What a version covers

| Part            | Holds                                                                                          | A new version when      |
| --------------- | ---------------------------------------------------------------------------------------------- | ----------------------- |
| Rules file      | Engine, starting stats, encounter rolls, XP, avatar rules, drop rolls, map geometry and bodies | Its bytes change        |
| Content version | Activities, enemies, drops, counted things, items and crafts                                   | A document is published |

These sit outside it, so changing them makes no version:

- the device's plan, delivery, storage and screens;
- prices and quests, which no fight reads;
- the loot key's root, because a device never sees what it rolls;
- a node's contents, which are stored when the node is revealed and never change after that.

## Contracts

### The rules file

```ts
// simulation/rules: its index is what CI builds into one file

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
  readonly createStage: (input: StageInput) => Stage;
  // Only the workshop calls this method outside tests.
  readonly buildFightSample: (input: FightSampleInput) => FightSample;

  // replay calls it once a closing entry is proved. An offline game calls it on the stated pay
  readonly rollDrops: (input: RollDropsInput) => ReadonlyArray<Drop>;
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

interface RollDropsInput extends Pick<StagePay, 'drops' | 'marks'> {
  readonly content: ContentDocument;
  readonly entryID: string; // the closing entry's. Each item's ID starts with it
  readonly stageKey: Uint8Array;
}

type EntryDraft = Pick<Entry, 'body' | 'kind'>; // before completeDraft, a start's body holds its run alone
```

The types that this file passes through are in [the avatar's rules](./avatar-rules.md#contracts),
[the engine](./engine.md) and [the formats](./formats.md#contracts). `Drop` and how `rollDrops`
works are in [the drops design](./drops.md). For publication checks, `buildFightSample` accepts
difficulty 1 or 100.

### The port that gives a version's functions

```ts
// the device's half declares the port, because it is the caller
// Adapters: read from the game and imported in a browser, built into an app, read from disk, and a fake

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

### The bucket and the table

```sql
-- game.db holds these. The bucket holds rules/<sha256>.js and rules/<sha256>.results.json, which only
-- the release writes, and only the workshop reads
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
```

```ts
// modules/play. A release, a publish and the offline app all add a version through it, and nothing
// else does

const answer = await game.addVersion({ checkedAgainst: 7, rulesFile: null, content });
// → { kind: 'added', number: 8, contentVersion: '12' }

type AddVersion = (input: {
  readonly checkedAgainst: number | null; // the live version its checks used. Null skips the check for 'stale'
  readonly rulesFile: BuiltRulesFile | null; // null keeps the live one
  readonly content: ContentDocument | null; // the same. The game gives a new one its number
}) => Promise<
  | { readonly kind: 'added'; readonly number: number; readonly contentVersion: string }
  | { readonly kind: 'chain-differs'; readonly chain: string } // a shared chain, played by replay
  | { readonly kind: 'not-checked' } // the replay service was busy, stopped or silent. Call again
  | { readonly kind: 'stale'; readonly live: number } // another version went live since the checks
  | { readonly kind: 'unchanged'; readonly number: number } // the live version has all three already
>; // the file, the content and PLAY_FORMAT. The content is compared without its contentVersion

interface BuiltRulesFile {
  readonly hash: string;
  readonly source: string;
  readonly results: FileResults;
}
```

### The shared chains

```ts
// simulation/rules/chains, outside the entry point that becomes the file. Inputs are written by
// hand, and results are recorded from them

interface SharedChain {
  readonly name: string; // 'left-after-a-wave'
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
2. On main, the release builds the file once. When its hash and `PLAY_FORMAT` are those of the live
   version, it stops here.
3. It uploads the file and its results to the bucket, under the hash.
4. It runs [the content check](./workshop.md#changing-a-number-in-the-content) on the live content
   with the new file. A failure stops the release before anything is deployed.
5. Once the new services are up, it hands the file to `addVersion`. The game has the replay service
   play the shared chains with it, then saves the file and the row together. The version is now
   live.

**The app number.** `simulation/rules` holds `LOWEST_APP_NUMBER`. The author raises it when an older
app can't use the file, because a function of `Rules` changed or it needs more from its host. A test
fails when those functions change and the number doesn't. The number never stops an older app from
[sending what it played](./delivery.md#taking-a-request).

**Undoing a bad rule.** The author reverts the rule in source. That makes a new file and a new
number, by the same steps. When the bad rule raised `PLAY_FORMAT`, the revert raises it again. The
release never points a new number at an older file.

**Publishing content** adds a version with the current file. A publish that gets `stale` prints the
version that went live, and the owner pulls the content and publishes again. A release that gets
`stale` starts again from its content check.

## How each side gets the functions

- **In a browser,** the adapter [reads the file from the game](./delivery.md#what-the-device-reads)
  by its hash, checks the bytes against it, saves them and imports them. After that it needs no
  connection.
- **In an app that can't download code,** the adapter answers from the versions built into that app.
  The app's own build may rewrite the file for its engine, so CI plays the chains stored with each
  version's file on that engine and compares the results.
- **In the replay service,** a thread loads the file that came
  [with the fight](./service-calls.md#calls-between-services). The game service reads each file from
  `game.db`.
- **In the offline game,** the page and the game's worker both import the one file that the app was
  built with.
- **In the simulator and tests,** the adapter reads the file from disk.

## Constraints

**The version:**

- Changing the weapon's damage, life per level, an encounter roll or XP gives the file another hash.
  So does changing a drop's roll or the map. A test makes each change in a copy and checks it.
- A function that plays a fight or builds its input is exported only by the hashed entry point, and
  by `simulation/rules/workshop`, which a lint rule lets the workshop alone import. The XP rules are
  hashed too, and other code may import them to show a level or add up XP.
- A stage opens, plays, closes and rolls its loot under one version. Every other entry made while it
  is open uses that version too, except a start.
- A start always uses the newest version that is ready on the device. Over an open stage, the close
  uses the old version, and the start after it uses the newest.
- A version number never goes down along a chain.
- A version's days start when another replaces it, so the live version never ends by its own date.
  They last `versionWindowDays`, which is 3.
- After its days are up, a version opens no new stage and takes no other new entry. The steps and
  the close of a stage that opened in time are still taken, proved and paid. For a held avatar, the
  days [don't run out](./proving.md).
- A version is usable on a device only when its file and its content are both saved there.

**The play format:**

- `simulation/rules` holds `PLAY_FORMAT`, a whole number, and
  [`KEEPS_AVATARS`](./switch.md#wiping-saved-avatars), which refuses a wipe once it is on. Raise
  `PLAY_FORMAT` in each PR that changes what stored play means: a core's or a record's `shape`, an
  entry, a hash or a roll.
- A file reads its own `shape` alone.
- **While `KEEPS_AVATARS` is false,** a raised number
  [wipes every avatar](./switch.md#wiping-saved-avatars), online and in an offline save. Only a
  version whose `play_format` is the game's own number takes play, so the wipe ends every older
  version at once, and the release always adds one.
- **With `KEEPS_AVATARS` true,** add no wipe. [Convert old saves](./offline-game.md#old-saves).
  Block a raise until a separate [online migration proves delivery](./device-store.md#tests).

**The offline game:**

- At each start, call `addVersion` with the newest rules file and content. Bundle only those. The
  replay adapter answers `match` because CI has already replayed the chains.
- Settle [a portable copy](./offline-game.md#a-portable-download) under the exporting rules and omit
  the unfinished activity. Open the copy idle on the next build using only that build's rules file.
- For [an update](./offline-game.md#an-offline-update), call `finishForUpdate` on the old build
  before starting a fight, including after a restart. Finish the open fight and settle every entry.
  Play the remaining time away on the new build.

**The file:**

- It is one ES module with no imports, built on one pinned Bun version. Its name is the SHA-256 of
  its bytes.
- It is built once. Nobody rebuilds a released file, because another Bun version gives other bytes.
- It is at most 48,000 bytes after gzip compression.
- It uses the language and built-ins of ES2022, and one thing from its host, `TextEncoder`. A type
  check of `modules/simulation` with only the ES2022 library fails on anything newer.
- It hashes with `@noble/hashes`, never with the host's `crypto`.
- An unknown kind or a malformed body never makes it throw. `pickEntryRole` answers `other`,
  `collectFacts` and `collectReads` answer empty lists, and `completeDraft` returns the draft
  unchanged. `applyEntry` then refuses it as `malformed`.
- Its functions take and give plain data that canonical JSON can hold, except for a stage key's
  bytes, the fact and record readers, and a `Stage` that the same file made.
- `rollDrops` runs in the replay service, or in the game's worker offline. The device's online half
  never calls it, because it never has a key.

**Keeping and retiring:**

- A released file, its results and its content are never deleted between wipes, because play under
  an old version can still arrive and must be proved.
- A device keeps the current version's file and the file of any open stage. It drops the rest.
- When a device can't load an old file, everything already saved can still be sent. Only the open
  stage waits, and the player can start another.
- Before the replay service moves to a new Bun version, CI plays the chains stored with each file
  that still takes entries, or that an open stage or unproved play names. It compares the results
  with the stored ones.

## What the shared chains prove

For [step 6 of the rebuild](https://github.com/zgeoff/vers/issues/1921), build the rules file twice
from the final commit and require matching SHA-256 hashes. Check the same file against the recording
in every runtime below.

| Where                                                       | When                                         |
| ----------------------------------------------------------- | -------------------------------------------- |
| Bun and a compiled executable that uses the replay module   | Every PR and release                         |
| Chromium, Firefox and WebKit, inside a worker               | Every PR that changes the file or its inputs |
| A bare engine with only `TextEncoder` added                 | Every PR that changes the file or its inputs |
| Hermes 0.13.0 and the Hermes version pinned by React Native | Every PR that changes the file or its inputs |

- The compiled executable passes the file's SHA-256 and byte-identical UTF-8 source to
  `readReplayRules` and plays the 19 recorded chains through `createChainPlayer`.
- The chains cover a win, a defeat after a kill in a wave that wasn't cleared, a stage left before
  and after a cleared wave, a start over an open stage, a close under another version, a level
  gained, lost progress, a first clear that opens a neighbour, and each refusal.
- In each runtime, compare the hash of 2,000 drops, the hash of 8,000 map nodes and the full
  workshop sample results with the recording.
- For each version still taking entries, a new file starts from the last state that the old file's
  results recorded, and plays a start and a close. This check fails when a stored shape changed and
  its author forgot to raise `PLAY_FORMAT`. After a wipe, no older version takes entries.
- They don't prove that a rule is right. The unit tests and the reviewer of the changed results do
  that.

## Build steps

1. **Keep `modules/simulation` portable** from its first package: the ES2022 type check, the lint
   rules and the places in the table above. Today's `@vers/item-gen` and `@vers/worldmap-core` use
   `toSorted` and `isWellFormed`, which ES2022 lacks, so replace both as you move them in.
2. **Build the file** from `simulation/rules`, after
   [the avatar's rules](./avatar-rules.md#build-steps), and play the shared chains in every place.
   Add `rollDrops`, `bun run rules:record`, `LOWEST_APP_NUMBER` at 1 with its test, and the port
   with its contract tests, its disk adapter and its fake.
3. **Hand the file to the replay service,** with [proving's first step](./proving.md#build-steps).
   From rebuild step 8 onward, have CI start the compiled replay service at its sole normal entry
   point on every PR and release. Send the step 6 file and all 19 recorded chains to the normal
   [`playChains` handler](./service-calls.md#calls-between-services). Require the step 6 results.
   When a chain result changes, require `playChains` to return `differs` with the chain name and
   `addVersion` to return `chain-differs`. When replay answers `busy` or `stopped`, or a lost reply
   gives the caller `unknown`, require `addVersion` to return `not-checked` and the game service to
   retry.

   Add `addVersion` and its tables. Until step 5, the game service has one version. The service adds
   it from its own image at each start, with a `checkedAgainst` of null, as the offline app does.
   After `not-checked`, it tries again with [the settler's waits](./services.md#constraints). Until
   a version is there, `news.versions` is empty, and a delivery waits with `version-not-known-yet`.

4. **Add the browser's adapter,** and the offline game's built-in file.
5. **Store each release:** the bucket, the release's call and the days of a replaced version. Test
   that play under the old version is paid after a release. The owner makes the bucket and its
   secret.

## Decisions

- **One built file for each version, loaded by both sides.** Keeping an old version alive then costs
  one stored file.
- **The rules must run on any JavaScript engine,** because the game isn't bound to a browser.
- **No file or contract reads an old shape** until the owner says that saved avatars matter.
- **The offline game keeps the newest rules version alone.**

## Designer's calls and assumptions

- **Play under a replaced version counts for 3 days,** as today. An app that waits for a store's
  review needs more days, and the number is one setting.
- **Content stays outside the file.** Publishing content then needs no build, and a content change
  is still a new version.
- **The port returns functions, not bytes.** An app store may refuse downloaded code, and such an
  app can still answer from built-in versions.
- **`buildStageInput` is in the first file.** A released file never gains a function, and the
  detector will need to play the first version's fights.
- **The game keeps each file in `game.db`,** so a version and its file are saved together, devices
  read it through the one public address, and offline needs no other source.
- **An offline update waits for the open stage.** Without that, the new file would have to play a
  stage that it can't read, or the player would lose the fight.
- **Assumes** one file gives the same results everywhere. A 73 KB file with fights and XP matched
  across Bun, a compiled binary and the workers of Chromium, Firefox and Playwright's WebKit. Step 2
  checks drops and map nodes there too. If a place gives different results, find the operation that
  causes them, ban it in the lint rule that guards the engine's arithmetic, and use another.
- **Assumes** both Hermes runtimes match Bun after lowering the syntax and supplying the missing
  built-ins. Run the [runtime checks](../../runbooks/rules-file.md) on the final commit and require
  matching results before shipping an app on Hermes.

## Accepted risks

- **A change with no effect on results still makes a version,** such as a renamed variable. Devices
  download one more small file, and nothing else happens.
- **A version made in the second that a dead disk loses is gone.** Whoever released or published it
  sees that the live number went back, and does it again. A fight played under the lost number
  waits, or is held if another version took that number, and an agent is told.

## Builder decides

- The bucket's provider and address, and how CI gets its Hermes and bare engines.
- How the build finds the versions that still take entries.
- The names of the CI jobs.

## Out of scope

- How a reply names versions to the device, and how a device warns that its days are running out.
- How the offline app holds back an update, and the service worker that saves the web app itself.
- Moving play from an app that is too old to load a new file.
