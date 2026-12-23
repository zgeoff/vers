# One chain for everything an avatar does

Each avatar has one chain of entries: a stage opened, a stage closed, and later a gear change, a
craft or a sale. The player's device adds every entry, and works out what it does with a shared set
of rules. The server runs the same rules over the same entries before it pays. This folder holds the
designs that build on that chain.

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

| Doc                                                | What it settles                                                                          |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| [The avatar's rules](./avatar-rules.md)            | The avatar's state, what a rule may read and change, and the first two kinds of entry    |
| [Close the version gap](./version-gap.md)          | What today's version misses, and what happens when a version ends with a fight open      |
| [Versions and the rules file](./rules-versions.md) | What a version covers, how it is built and kept, and how each side runs it               |
| [Send play and prove it](./delivery.md)            | What the device sends, what the server stores, and how play is proved, paid and rejected |
| [The device's half](./device.md)                   | How the device plays, saves and sends, and opens with no connection                      |

Build them in this order:

1. "Publish content without a release" from the versions design, then
   [Close the version gap](./version-gap.md), then "Make the rules portable" from the versions
   design. `@vers/chain`, from the rules design, needs none of them and can start at once.
2. Every other step of the rules design. The versions design's two steps that store and load today's
   file may land beside them.
3. "Ship the avatar's rules" and "Add the `RulesFiles` port", from the versions design.
4. The first two steps of the delivery design with the first of the device design, which play a
   whole fight in the simulator. The device design's second step then puts it in a browser, for test
   accounts.
5. The other steps of the delivery and device designs, side by side.

"Close the version gap" works on today's activities alone, so its builder can skip the rest of this
doc.

## Contracts

### The entry's envelope

```ts
// @vers/chain owns the envelope, its hashing and Json. It knows no kind of entry.

const entry = buildEntry({ ...draft, previousID: tipID, stated });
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
  readonly id: string; // see Exact formats, which covers every hash below
  readonly avatarID: string;
  readonly historyID: string; // the server makes a new one on a takeover or a rejection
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
  readonly maxLife: number;
  readonly weapon: {
    readonly minDamage: number;
    readonly maxDamage: number;
    readonly speedPerMille: number;
  };
}

interface StageCondition {
  readonly life: number;
}

interface StageOutcome {
  readonly end: 'defeated' | 'running' | 'won';
  readonly atMs: number; // when it ended, or the time it was asked to play to
  readonly total: StageTally;
  readonly atLastWave: StageTally; // as it stood when the last wave was cleared; zeros before that
}

interface StageTally {
  readonly xp: number; // from kills alone; the rules add the rest
  readonly drops: number; // one for each enemy of a cleared wave, numbered from 0 across the stage
}
```

`StageSnapshot` is today's `SimulationSnapshot`, moved to `@vers/avatar-rules`.

A stage records a step at each cleared wave and one at its end. A win has both at the same `atMs`,
the wave's first, with `running` as its `end`. The last step's `end` is `won`.

### The port that gives a version's functions

```ts
// @vers/play-client owns the port, because it is the caller.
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

## Exact formats

These can never change for play that has been stored, so each has a version in its prefix, and a
test checks the examples below. An avatar, activity, node or roll ID uses only ASCII letters,
digits, `_` and `-`. Numbers are written in base 10. Every hash is lowercase hex.

**Hashes** are SHA-256 over the UTF-8 bytes of `vers/<kind>/v1|` followed by the canonical JSON of a
value. Canonical JSON has no spaces. It lists each object's keys sorted by UTF-16 code unit, so the
key `"10"` comes before `"2"`. Strings and numbers are written as `JSON.stringify` writes them, so
`-0` is `0`. Write the keys out in that order yourself, because `JSON.stringify` always puts
number-like keys first, in number order.

| Field                | `<kind>`      | Value                                                                   |
| -------------------- | ------------- | ----------------------------------------------------------------------- |
| `Entry.id`           | `entry`       | Every field except `id`, `stated` and `deviceAtMs`                      |
| `Entry.result`       | `stated`      | `stated`, with one put for each key, sorted by the key's canonical JSON |
| `Entry.facts[].hash` | `fact`        | The whole fact, its `kind` and `id` included                            |
| `Step.id`            | `step`        | Every field except `id`                                                 |
| `Step.result`        | `stage-state` | `{ atMs, drops, end, life, rng, waves, xp }`                            |

In the last row, `rng` is the RNG state as 32 hex characters, `life` is the avatar's, `waves` counts
the cleared ones, and `end` is a `StageOutcome`'s. The engine's own bookkeeping stays out, so
another engine can produce the same fields.

**Written IDs** join their parts with `:`.

| ID                 | Parts                                                                     |
| ------------------ | ------------------------------------------------------------------------- |
| `Entry.facts[].id` | The fact's kind and ID, as in `revealed-node:0_1`. Facts are sorted by it |
| Stage              | `nodeID`, `startNumber`, `stageNumber`                                    |
| Item               | `avatarID`, `nodeID`, `startNumber`, `stageNumber`, `dropNumber`          |

**Rolls** are HMAC-SHA256 over the UTF-8 bytes of a message.

| Roll           | Key                                       | Message                                                                                       | Result                                           |
| -------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| A node's seed  | The scope secret                          | `vers/node-seed/v1\|<cx>\|<cy>\|<mapSeed>`                                                    | 16 bytes, as 32 hex characters                   |
| Its contents   | The scope secret                          | `vers/worldmap-descriptor/v1\|<cx>\|<cy>\|<mapSeed>`, as today                                | The first 4 bytes, big-endian, as `contentsRoll` |
| A fight's seed | The node's seed, as 16 bytes              | `vers/fight/v1\|<rollID>\|<nodeID>\|<startNumber>\|<stageNumber>`                             | 16 bytes, as 32 hex characters                   |
| A drop         | The loot key                              | `vers/roll-position/v2\|drop\|<rollID>\|<nodeID>\|<startNumber>\|<stageNumber>\|<dropNumber>` | All 32 bytes, into today's roll stream           |
| A craft        | The loot key, or the item's own for Trade | `vers/roll-position/v2\|craft\|<itemID>\|<craftNumber>`                                       | All 32 bytes, into today's roll stream           |

- A 16-byte result is the first 16 bytes. When those are all zero, which the RNG can't start from,
  it is the next 16.
- The enemy pool is the one at `contentsRoll` modulo the number of pools, in the content's order.
- A fight's seed is both the RNG's starting state and the seed of `buildEncounter`, as today. Each
  start therefore rolls new waves.
- The roll stream is `buildRollStream` with the domain `vers/roll-stream/position/v1`. An item draws
  in the order that `rollItemInDrawOrder1` uses, whatever the content's version.
- The scope secret and the loot key are derived as today, with `rollID` in place of the avatar's ID.
- A node's difficulty is `getDifficulty`, and never below 1.

Examples, for the fact
`{"contentsRoll":7,"id":"0_0","kind":"revealed-node","seed":"000102030405060708090a0b0c0d0e0f"}`:

- Its hash is `d3c39b432af9fc214d39df0cc5fa822d79b26a9ecd515751b53021a27d50bd45`.
- Avatar `avatar1` starts there for the first time. With `rollID` the same, its fight's seed is
  `6a4f12f57f350326fb569913988c2cfe`.
- With a loot key of 32 bytes of `01`, the first drop's digest is
  `76f3daf3844f9601d4a30938dfd5ea1005bb86a784667bf663ac94abb44eec33`.

`{ 2: 'b', 10: 'a' }` is written `{"10":"a","2":"b"}`. Hashed as a `fact`, that gives
`2b08b81d25891d6273a495f64bf07b63aea70afcb656f40b335d7bd35549f7c4`.

## Constraints

- Refuse to hash a number that isn't a safe integer, an `undefined`, or a string that isn't
  well-formed Unicode.
- One committed fixture of entries and their hashes passes in every engine that runs the rules.
- The prover never reads `stated` to decide pay. It compares its own result with `result`.
- A roll takes only IDs and counts from an entry: the avatar, the node and the item, and the numbers
  the rules count. The entry's own ID, its history and its hashes never feed one.
- An entry is at most 32 KiB as canonical JSON, with `stated` in it. Count UTF-8 bytes.
- `buildEntry` sorts the facts and the puts. It throws on a repeated key and on an entry over the
  limit.
- `@vers/chain` imports `@noble/hashes` and nothing else.
- A core and each record hold `shape`, the shape they were written in.
- XP stops at 1,000,000,000,000. Every other number is a safe integer of at least 0, except where a
  type's comment is narrower.
- `createStage` is synchronous, and gives the same steps and outcome however its `advance` calls are
  cut.
- `createStage` throws when `condition.life` isn't `build.maxLife`. Longer runs lift this.
- When the time asked for falls between two of the engine's ticks, the outcome holds what happened
  by the earlier one.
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
- **vers counts as having no users.** Stored formats and production game data may break, and no
  contract keeps an old shape.

## Designer's calls and assumptions

- **Steps stay outside the chain.** A stage can hold thousands, and each would otherwise need the
  avatar's rules. Turned down: steps as entries.
- **A drop's message starts with `v2`.** Today's rolls use the same key with a chain index, under
  `v1`, so no new drop can repeat an old one. Turned down: keeping `v1` with the new parts.
- **An item draws in one fixed order.** Today's table picks a draw order by content version, so each
  publish would need a code change. Turned down: carrying that table over.
- **Every number is a whole number.** Canonical JSON then has one form in every engine. Turned down:
  a number format that also covers fractions.
- **The stage's types belong to the rules, and the engine imports them.** The engine's progress
  records need the XP rules today, so types in the engine would make the two packages import each
  other. Turned down: types in `@vers/idle-core`.

## Out of scope

- The event-by-event engine. It ships as a new rules version behind
  [the stage contract](#the-stage-that-the-engine-plays).
