# One chain for everything an avatar does

Players keep playing with no connection for up to a day, so the player's device plays the game.
Loot, trades and ladders mean something only when nobody can make their results up, so the server
checks everything that the device played before it pays.

Each avatar has one chain of entries: a stage opened, a stage closed, and later a gear change, a
craft or a sale. The device adds every entry, and works out what it does with a shared set of rules.
The server runs the same rules over the same entries, in the same order. The designs in this folder
build that chain and move the game onto it.

## Words

- An **activity run** is one attempt at an activity. It is made of **stages**, and today's fight is
  a run with one stage.
- A stage closes at a **checkpoint**, and pays only then. While it is open, it records **steps**,
  one at each cleared wave and one at its end.
- An **entry** is one link in the avatar's chain. A **fact** is something only the server can state,
  such as a revealed node.
- The **core** is the small part of the avatar's state that is always loaded. A **record** is one
  row of the rest, such as an item.

Today's code and the docs in `docs/architecture/game/` say "activity" for a run and "checkpoint" for
a step.

## Shape

```mermaid
flowchart LR
  T["tap or plan"] --> D["device half"]
  D -->|asks for a version| P["RulesFiles port"]
  P --> F["rules file: avatar rules, engine, rolls, map"]
  D -->|entries and steps| S["server: store"]
  S --> V["server: prover"]
  V -->|loads the same file| F
  V --> R["settled state and pay"]
```

## The designs

| Doc                                                | What it settles                                                                       |
| -------------------------------------------------- | ------------------------------------------------------------------------------------- |
| [The avatar's rules](./avatar-rules.md)            | The avatar's state, what a rule may read and change, and the first two kinds of entry |
| [Versions and the rules file](./rules-versions.md) | What a version covers, how it is built and kept, and how each side runs it            |
| [The exact formats](./formats.md)                  | How every hash, written ID and roll is made                                           |
| [Send play to the server](./delivery.md)           | What the device sends, what the server checks and stores, and who may write           |
| [Prove play and pay for it](./proving.md)          | How play is replayed, paid and held                                                   |
| [The device's half](./device.md)                   | How the device plays, sends and opens with no connection                              |
| [Play a fight event by event](./engine.md)         | How the engine plays a stage: its clock, the order of events and how a fight ends     |
| [Skills and effects](./engine-effects.md)          | What a fighter is, and where a new skill, effect or stat plugs in                     |
| [What the device saves](./device-store.md)         | The device's storage port, and every row it holds                                     |
| [The workshop](./workshop.md)                      | How the owner and agents try content, explain a fight and publish                     |
| [Break the new core](./verify.md)                  | How agents and random runs attack the new core, and how a fault becomes a test        |

Build them in this order:

1. "Publish content without a release" from the versions design, which starts
   [the workshop](./workshop.md), and then "Make the rules portable". `@vers/chain`, from the rules
   design, needs neither and can start at once.
2. Every other step of the rules design.
3. "Build the avatar's rules into a file" and "Add the `RulesFiles` port", from the versions design.
4. "Try the risky parts" from the delivery design.
5. [Delivery's](./delivery.md#build-steps) second step, then [proving's](./proving.md#build-steps)
   first, then [the device's](./device.md#build-steps) first. A whole fight now plays in the
   simulator, and an agent attacks it through [`bun verify`](./verify.md).
6. The device's second step, on a page that players can't open.
7. [Switch the game over](#switching-the-game-over). **From here, the owner plays the new core for
   real.**
8. The rest, on the live game:
   1. [The agent that plays after each release](./verify.md#after-each-release), then proving's
      second step.
   2. Delivery's third and fourth steps, then the device's third.
   3. The device's fourth step, which opens the game with no connection.
   4. [The engine's](./engine.md#build-steps) third step. Its first two wait for nothing, and can
      run beside any part above.

From part 5 on, an agent that didn't build a part [attacks it](./verify.md#before-each-merge) before
it merges.

**When the build shows that a design is wrong,** the builder corrects the doc in the same pull
request. They may change tables, the lock order and internal names, and say so there. They ask
before changing a call, a reply or what a player can lose.

## Switching the game over

One pull request moves the game to the chain and deletes what it replaces, so the two never run side
by side. It needs only what makes the game playable, because the owner is the one player and avatars
can be wiped. Merge it once [the blast](./verify.md#the-blast) has passed its bar.

1. Point the web app at `@vers/play-client` and the `game` service. These work on the chain: the
   map, the start panel with auto-retry, the fight, its result, the rewards list, the avatar screen,
   the roster, sign-in and sign-out. The rewards list reads `readGrants`. After a run ends with no
   connection, the list says that rewards wait for a connection, and tries again when the connection
   returns. The result says when a fight ran too long. Remove the speed control for QA.
2. Delete the activity and replay services, their contracts, the old worker and outbox, the
   checkpoint archive, both daily retention sweeps and the old deploy steps. Keep
   `createSimulation`, which `createStage` runs on until the engine's third step. In the simulator,
   delete only the world that runs the old services. Keep its interface and scenarios until the
   device's third step has moved them, and keep the chaos steps and the shrinking. Move the load
   harness, the restore drill, the QA commands, the call that makes a QA account and the browser
   tests to the new calls. `qa:reset` ends each avatar's history, so a tab that is still open tells
   the player that its unsent play was lost. The workshop now plays the avatar's rules. The release
   and each publish start adding rows to `rules_versions`.
3. Write one migration, and add [the wipe](#wiping-saved-avatars) to the `migrate` job. No number is
   stored yet, so this release wipes every avatar. Accounts stay. The game is down from the
   migration until the release adds the first row to `rules_versions`.
   - **Drop** `activities`, `activity_chains`, `activity_checkpoints`, `avatar_grants`,
     `avatar_items`, `sim_versions` and `content_current`. Drop `sim_budget_ms`, `sim_metered_at`
     and `failure_action` from `avatars`, and widen `avatars.xp` to `bigint`.
   - **Keep** `avatars`, `active_avatars`, `content_versions`, `releases`, `users`, `sessions`,
     `verifications`, `pending_transactions`, `consumed_transaction_tokens` and `step_up_grants`.
     `rules_versions` and [the `game` tables](./delivery.md#the-tables) are there already, and
     empty.
   - The first row of `rules_versions` takes the newest row of `content_versions`. That is the live
     content, because every publish adds one.
   - Let the role that publishes add to `rules_versions`, and let the read-only role read the `game`
     tables. Today it reads `public` alone.
4. Have the new app delete the old game's database in the browser. A tab from before the switch
   takes the missing service for a lost connection, and plays on unpaid until it reloads. That's
   accepted, because vers has no players yet.
5. Keep the product events. Their `activityID` is the ID of the entry that opened the stage.

Before the merge, the owner publishes the first content with activities, which today's game ignores.
Adding Fly apps and their secrets waits for the owner's go-ahead.

These are worse than today until [part 8](#the-designs) puts them right:

- Signing out has to wait for a connection.
- After a takeover, the old device says that unsent play was lost, and not how much.
- Nothing warns the player a day before unsent play runs out.

These can't wait until after the switch, because the live game would lose play or hide a fault
without them: carrying on after a reload, taking over from another device, holding an avatar whose
play differs, and the wipe below.

## Wiping saved avatars

Until the owner says that they're attached to a character, every avatar is disposable. A release
that changes a stored format wipes them all, with no approval and no command to run. Nothing
converts old play. Accounts stay.

```ts
// @vers/contract-game

// raise it in each PR that changes what stored play means: a shape, an entry, a hash, a roll, a table or
// the device's store
const PLAY_FORMAT = 1;
```

- The release's `migrate` job compares it with the number in
  [the `format` table](./delivery.md#the-tables). When the code's is higher, it empties every other
  `game` table but `writers`, sets every avatar to level 1 with no XP and stores the number, in one
  transaction. A lower number fails the release.
- Each row of [`rules_versions`](./rules-versions.md#the-bucket-and-the-table) holds the
  `PLAY_FORMAT` that it was made under, and takes play only while that is the stored number. A wipe
  therefore ends every older version at once. The release then always adds a row, also when the
  rules file didn't change, so exactly one version takes starts. Nobody can start a fight until that
  row is added. Test a wipe with the file changed and unchanged.
- The `game` service answers `SERVICE_UNAVAILABLE` to every call while the stored number isn't its
  own. The old service then can't write into the new tables.
- Raise `APP_NUMBER` with it, so an old app can't send old play. A test fails when only
  `PLAY_FORMAT` goes up.
- The new app [removes the play from the device's store](./device-store.md#constraints), and tells
  the player once: the game changed, and every avatar starts again.
- To wipe with no change of format, such as to clear a stuck hold, raise both numbers alone.
- Start the PR's description with "Wipes every avatar".

**When the owner says that avatars matter,** make a raised `PLAY_FORMAT` fail the release unless the
PR converts every stored shape. Until then, build none of these:

- readers of older cores, records and entries;
- a saved copy of each released device store, which every later app opens;
- a way to settle a hold that no retry can clear.

## Contracts

### The entry's envelope

```ts
// @vers/chain owns the envelope, its hashing and Json. It knows no kind of entry.

const entry = buildEntry({ ...draft, previousID: tipEntryID, stated });
// → { id: '9f2c…', kind: 'close-stage', role: 'closes', version: 7, result: '41ab…', … }

// the same package makes every other hash of an entry, for the device and the prover alike
hashFact(fact); // → 'd3c3…'; a draft's facts go in already hashed, as { id, hash }
hashStated(stated);
hashStageState(state);
buildStep({ openEntryID, previousID, atMs, result }); // → the step with its id
isEntryIntact(entry); // → whether its id and result match what it holds
stringifyCanonical(value);

type Json =
  | null
  | boolean
  | number
  | string
  | ReadonlyArray<Json>
  | { readonly [key: string]: Json };

interface Entry {
  readonly id: string; // see the exact formats, which cover every hash below
  readonly avatarID: string;
  readonly historyID: string; // the server makes a new one on a takeover or a reset
  // the entry before. A new history follows the last entry that the server kept, and an avatar's
  // first entry has its own historyID here
  readonly previousID: string;
  readonly version: number; // the rules version it was played under
  readonly kind: string;
  readonly role: 'closes' | 'opens' | 'other'; // of a stage
  readonly body: Json; // the player's choice
  readonly facts: ReadonlyArray<{ readonly id: string; readonly hash: string }>; // each one the rule read
  readonly playedMs: number; // simulated time this entry claims
  readonly result: string; // hash of stated: the state this entry leaves
  readonly stated: Stated;
  readonly deviceAtMs: number; // evidence only
}

// the state after this entry, for the player's next device and for a person who compares results
interface Stated {
  readonly core: Json;
  readonly puts: ReadonlyArray<{ readonly key: Json; readonly value: Json | null }>; // null removes it
}

// a step hangs from its stage's opening entry, outside the chain
interface Step {
  readonly id: string;
  readonly openEntryID: string;
  readonly previousID: string; // the opening entry, or the step before
  readonly atMs: number; // simulated time since the stage opened
  readonly result: string; // hash of the stage's state at this step
}
```

### The stage that the engine plays

```ts
// @vers/avatar-rules owns these types, because its rules are the caller. @vers/idle-core implements them.
// The engine's own createStage can also report each hit, which the engine's design covers.
// A name that ends in Milli counts thousandths of a point, so 220 life is 220,000.

const stage = createStage(input);
stage.advance(60_000); // → [{ atMs: 21_250, result: 'c07e…' }, …], the steps since the last call
stage.readOutcome(); // → { end: 'won', atMs: 55_000, total: { xp: 170, drops: 14 }, … }

interface Stage {
  // plays on to a time counted from the stage's start; an earlier time than the last does nothing
  readonly advance: (untilMs: number) => ReadonlyArray<Pick<Step, 'atMs' | 'result'>>;
  readonly readOutcome: () => StageOutcome;
  // for the screen alone. No rule reads it and no hash covers it
  readonly readSnapshot: () => StageSnapshot;
}

interface StageInput {
  readonly build: Build;
  readonly encounter: EncounterDefinition;
  readonly seed: string;
  readonly condition: StageCondition;
  readonly maximumMs: number; // the stage ends here as a defeat
}

interface Build {
  readonly level: number;
  readonly maxLifeMilli: number;
  readonly weapon: {
    readonly minDamageMilli: number;
    readonly maxDamageMilli: number;
    readonly speedPerMille: number;
  };
}

interface StageCondition {
  readonly lifeMilli: number; // from 1 to the build's maxLifeMilli
}

interface StageOutcome {
  readonly end: 'defeated' | 'running' | 'won';
  readonly cause: 'death' | 'event-limit' | 'time-limit' | null; // of a defeat
  readonly atMs: number; // when it ended, or the time it was asked to play to
  readonly total: StageTally;
  readonly atLastWave: StageTally; // as it stood when the last wave was cleared; zeros before that
}

interface StageTally {
  readonly xp: number; // from kills alone; the rules add the rest
  readonly drops: number; // one for each enemy of a cleared wave, numbered from 0 across the stage
}
```

`StageSnapshot` is in [the engine's design](./engine.md#contracts).

A stage records a step at each cleared wave and one at its end. A win has both at the same `atMs`,
the wave's first, with `running` as its `end`. The last step's `end` is `won`.

### The port that gives a version's functions

```ts
// @vers/play-client owns the port, because it is the caller. The versions design creates that package with
// the port alone. RulesVersion is in @vers/avatar-rules, so that the contract can use it too
// Adapters: fetched and imported in a browser, built into an app, read from disk, and a test fake.

const rules = await rulesFiles.load(7); // → Rules, or 'not-here'

interface RulesFiles {
  // makes a version usable with no connection
  readonly prepare: (version: RulesVersion) => Promise<'not-available' | 'ready'>;
  readonly load: (versionNumber: number) => Promise<Rules | 'not-here'>;
}

interface RulesVersion {
  readonly number: number;
  readonly fileHash: string;
  readonly contentVersion: string;
  readonly keyVersion: number;
  readonly lowestAppNumber: number; // an older app can't load this file
  readonly goodForMs: number; // how much longer the server takes new entries under it
}
```

`Rules` is in [Versions and the rules file](./rules-versions.md#contracts). The rules themselves
call no port. Their caller loads what they name, and passes it in.

## Constraints

- The prover never reads `stated` to decide pay. It compares its own result with `result`.
- An entry is at most 32 KiB as canonical JSON, with `stated` in it. Count UTF-8 bytes.
- `buildEntry` sorts the facts and the puts. It throws on a repeated key and on an entry over the
  limit.
- `@vers/chain` imports `@noble/hashes` and nothing else.
- A core and each record hold `shape`, the shape they were written in.
- XP stops at 1,000,000,000,000. Every other number is a safe integer of at least 0, except where a
  type's comment is narrower.
- `createStage` is synchronous, and gives the same steps and outcome however its `advance` calls are
  cut.
- The outcome holds what happened up to the time asked for, that moment included.
- The engine knows nothing of runs, avatars or chains.
- A `rules` tag marks `@vers/chain`, `@vers/avatar-rules`, `@vers/idle-core`, `@vers/item-gen`,
  `@vers/worldmap-core`, `@vers/game-utils`, `@vers/roll-crypto` and `@vers/rules-bundle`. They
  import only each other from the workspace.
- `@vers/idle-core` imports from `@vers/avatar-rules`, and never the reverse.
- Adding a kind of entry changes neither the envelope nor the port.

## Decisions

- **One chain per avatar, written by the device.** Honest offline play stays valid only when the
  server adds nothing that the device hasn't seen.
- **The device half isn't bound to a browser.** It must also run inside a phone or desktop app, so
  it reaches rules files through a port.
- **vers counts as having no users, so the game switches over in one step.** The switch drops
  today's stored formats and game data, and no contract keeps an old shape. Later changes
  [wipe](#wiping-saved-avatars) until the owner says that saved avatars matter.

## Designer's calls and assumptions

- **Steps stay outside the chain.** A stage can hold hundreds, and each would otherwise need the
  avatar's rules. Turned down: steps as entries.
- **The stage's types belong to the rules, and the engine imports them.** The engine's progress
  records need the XP rules today, so types in the engine would make the two packages import each
  other. Turned down: types in `@vers/idle-core`.
