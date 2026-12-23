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

| Doc                                                | What it settles                                                                       |
| -------------------------------------------------- | ------------------------------------------------------------------------------------- |
| [The avatar's rules](./avatar-rules.md)            | The avatar's state, what a rule may read and change, and the first two kinds of entry |
| [Versions and the rules file](./rules-versions.md) | What a version covers, how it is built and kept, and how each side runs it            |

The rules design builds on the envelope and the stage below. The versions design starts on today's
model, and its first four steps need nothing else in this folder.

## Contracts

### The entry's envelope

```ts
// @vers/chain owns the envelope, its hashing and Json. It knows no kind of entry.

const entry = buildEntry({ ...draft, previousID: tipID, stated });
// → { id: '9f2c…', kind: 'close-stage', role: 'closes', version: 7, result: '41ab…', … }

type Json =
  | null
  | boolean
  | number
  | string
  | ReadonlyArray<Json>
  | { readonly [key: string]: Json };

interface Entry {
  readonly id: string; // hash of every field except stated and deviceAtMs
  readonly avatarID: string;
  readonly historyID: string; // the server makes a new one on a takeover or a rejection
  readonly previousID: string; // the entry before, or the entry this history began from
  readonly version: number; // the rules version it was played under
  readonly kind: string;
  readonly role: 'closes' | 'opens' | 'other'; // of a stage
  readonly body: Json; // the player's choice
  readonly facts: ReadonlyArray<{ readonly id: string; readonly hash: string }>; // each one the rule read
  readonly playedMs: number; // simulated time this entry claims
  readonly result: string; // hash of stated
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
  readonly result: string; // hash of the engine's state
}
```

### The stage that the engine plays

```ts
// @vers/avatar-rules owns these types, because its rules are the caller. @vers/idle-core implements them.

const stage = createStage(input);
stage.advance(60_000); // → [{ atMs: 21_250, result: 'c07e…' }, …], the steps since the last call
stage.readOutcome(); // → { end: 'won', atMs: 54_300, total: { xp: 195, drops: 4 }, … }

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
  readonly atMs: number; // when it ended, or how far it has played
  readonly total: StageTally;
  readonly atLastStep: StageTally;
}

interface StageTally {
  readonly xp: number; // from kills alone; the rules add the rest
  readonly drops: number; // drops are numbered from 0
}
```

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

[Versions and the rules file](./rules-versions.md#contracts) holds `Rules`. The rules themselves
call no port. Their caller loads what they name, and passes it in.

## Constraints

- Hash an entry, a fact and a step as SHA-256 over canonical JSON: keys sorted by UTF-16 code unit,
  no spaces, UTF-8.
- Refuse to hash a number that isn't a safe integer, an `undefined`, or a string that isn't
  well-formed Unicode.
- One committed fixture of entries and their hashes passes in every engine that runs the rules.
- The prover never reads `stated` to decide pay. It compares its own result with `result`.
- No part of an entry feeds a roll, except the place it names. An entry's ID and its hashes never
  do.
- An entry is at most 32 KiB as canonical JSON, with `stated` in it.
- `@vers/chain` imports `@noble/hashes` and nothing else.
- `createStage` is synchronous, and gives the same steps and outcome however its `advance` calls are
  cut.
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
- **Every number is a whole number.** Canonical JSON then has one form in every engine. Turned down:
  a number format that also covers fractions.
- **The stage's types belong to the rules, and the engine imports them.** The engine's progress
  records need the XP rules today, so types in the engine would make the two packages import each
  other. Turned down: types in `@vers/idle-core`.

## Out of scope

- How entries are sent, stored, proved and rejected, and how one device takes over from another.
- The device's storage, its play loop, and opening with no connection.
- The event-by-event engine. It ships as a new rules version behind
  [the stage contract](#the-stage-that-the-engine-plays).
