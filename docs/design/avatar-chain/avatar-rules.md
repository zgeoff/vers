# The avatar's rules

The rules for what each kind of entry does to an avatar are in one pure package, `modules/rules`.
`open-stage` starts a fight, and `close-stage` ends it. [The formats](./formats.md) define an entry,
a step and a fact. [The engine](./engine.md) owns the stage that a rule plays.

An activity run is one attempt at an activity, made of one or more **stages** with a break between
them. The **core** is the small part of an avatar's play that is always loaded, and a **record** is
one row of the rest, such as a node.

Items, money and holds are never part of an avatar's play. [The ledger](./ledger.md) owns them.

## Shape

```mermaid
flowchart LR
  E["entry"] --> T["table of rules"]
  T --> C["collectFacts, then collectReads"]
  C --> L["caller loads only those"]
  L --> A["apply"]
  A -->|plays the stage| G["engine"]
  A --> K["pickStagePay"]
  A --> R["new core, changed records and pay, or a refusal"]
```

## Contracts

### The avatar's state

```ts
// modules/rules

// small, and always loaded; anything that grows is a record
interface AvatarCore {
  readonly shape: number; // goes up when the core or any record gains a field or changes meaning
  readonly xp: number; // the level is always worked out from it
  readonly playedMs: number; // all the simulated time this chain has claimed
  readonly openStage: OpenStage | null;
  readonly runBreak: RunBreak | null; // null when no run is at a break
}

// before an avatar's first entry
createCore(); // → { shape, xp: 0, playedMs: 0, openStage: null, runBreak: null }

interface RunBreak {
  readonly activityID: string;
  readonly nodeID: string;
  readonly nextStage: number; // 0 would be the run's first
}

interface OpenStage {
  readonly id: string; // written from the place; the entry's own ID hashes this core, so it can't be used
  readonly version: number;
  readonly activityID: string;
  readonly place: StagePlace;
  readonly input: StageInput; // all that anyone needs to play the stage again
  readonly marks: ReadonlyArray<Mark>; // that the start named. A drop may need one
}

interface StagePlace {
  readonly avatarID: string;
  readonly nodeID: string;
  readonly startNumber: number; // the node's starts before this one, so 0 for the first
  readonly stageNumber: number; // 0 for a run's first stage
}

type RecordKey = { readonly kind: 'node'; readonly id: string };

interface NodeRecord {
  readonly shape: number;
  readonly starts: number;
  readonly isCleared: boolean;
}
```

### The build

```ts
// modules/rules. Build is the engine's: a level, stat lines and skills

const build = pickBuild(content, core.xp);
// → { level: 2, lines: [{ stat: 'fight/life', amount: 220_000 }, …], skills: […] }
```

`pickBuild` combines the avatar's own [stat lines](./engine-effects.md) at its level with
[what the avatar wears](./avatar-build.md) and its chosen skill. In the content, each of the
avatar's own lines, such as its life, has an amount at level 1 and what every later level adds. An
avatar with no weapon deals its skill's damage, plus what
[the empty weapon slot's lines](./avatar-build.md#the-slots) add, so it needs no ledger item. Core
tests supply their own lines.

The first skill attacks every 1,250 ms, and each hit rolls 10 to 20 damage.

### One rule

```ts
// modules/rules: one file for each kind, and one table that must name them all

// Tap is what the player's choice gives, and Body is what the entry stores
interface EntryRule<Tap, Body extends Tap> {
  readonly role: Entry['role'];
  readonly parseTap: (value: Json) => Tap | undefined; // takes a whole body too, and ignores the rest
  readonly parseBody: (value: Json) => Body | undefined; // an extra field makes it malformed
  readonly collectFacts: (core: AvatarCore, tap: Tap) => ReadonlyArray<FactKey>;
  readonly collectReads: (sources: Sources, core: AvatarCore, tap: Tap) => ReadonlyArray<RecordKey>;
  readonly completeBody: (context: RuleContext, core: AvatarCore, tap: Tap) => Body; // often the tap itself
  readonly apply: (context: RuleContext, core: AvatarCore, body: Body) => RuleAnswer;
}

interface Entries {
  readonly 'open-stage': EntryRule<OpenStageTap, OpenStageBody>;
  readonly 'close-stage': EntryRule<CloseStageBody, CloseStageBody>;
  readonly 'end-run': EntryRule<EndRunBody, EndRunBody>;
}

type FactKey = { readonly kind: 'revealed-node'; readonly id: string };

interface RevealedNode extends FactKey {
  readonly seed: string; // 32 hex characters
  readonly contentsRoll: number; // 0 to 4,294,967,295; the rules turn it into an enemy pool
}

// each gives undefined for what the caller doesn't have
type FactReader = { readonly read: (key: FactKey) => RevealedNode | undefined };
type RecordReader = { readonly read: (key: RecordKey) => Json | undefined };

interface Sources {
  readonly content: ContentDocument;
  readonly facts: FactReader;
  readonly mapSeed: number; // today's userSeed; gives a node's neighbours
}

interface RuleContext extends Sources {
  readonly avatarID: string; // for a fight's seed
  readonly version: number;
  readonly records: RecordReader;
  readonly playStage: (input: StageInput, untilMs: number) => StageOutcome;
}

type RuleAnswer =
  | {
      readonly kind: 'applied';
      readonly core: AvatarCore;
      readonly puts: ReadonlyArray<{ readonly key: RecordKey; readonly value: Json | null }>;
      readonly playedMs: number;
      readonly pay: StagePay | null; // null when the entry closes no stage
    }
  | { readonly kind: 'refused'; readonly reason: RefusalReason };

// the entry states it, and only a settled one is paid
interface StagePay {
  readonly drops: StageTally['drops']; // the enemies that may drop something, and never what they drop
  readonly marks: ReadonlyArray<Mark>; // the open stage's
  readonly figures: ReadonlyArray<Figure>; // for the report
}

// a rule gives the first that fits, in this order
type RefusalReason =
  | 'malformed'
  | 'unknown-activity'
  | 'not-revealed'
  | 'not-reachable'
  | 'run-at-break' // a start while a run is at a break, or a next stage or an end while none is
  | 'build-differs' // compare build and condition as canonical JSON, including array order
  | 'stage-not-open' // no open stage or the wrong stageID
  | 'stage-version-differs'
  | 'stage-not-over';
```

### The entries of a run

```ts
// modules/rules

type StartRun = { readonly kind: 'start'; readonly activityID: string; readonly nodeID: string };
type NextStage = { readonly kind: 'next' }; // opens the stage that the break waits for
type EndRunBody = Record<string, never>; // the player gives the run up at a break

interface OpenStageTap {
  readonly run: StartRun | NextStage;
  readonly marks: ReadonlyArray<Mark>; // from the device's last news. 20 at most, sorted by name
}

// the rule works these two fields out again, and refuses a body that differs
interface OpenStageBody extends OpenStageTap {
  readonly build: Build;
  readonly condition: StageCondition; // full life for every stage
}

interface CloseStageBody {
  readonly stageID: string;
  readonly lastStepID: string | null; // replay compares the steps; the rule never reads this
  readonly end: 'ended' | 'left';
  readonly atMs: number;
}

// content, one for each activity
interface ActivityPolicy {
  readonly id: string;
  readonly title: string; // what a player reads on the button that starts it, such as 'Hold out'
  readonly startCostMs: number; // the wait before each stage. The content sets it
  readonly maximumMs: number; // for each stage. 1,800,000 to begin with, and never over 7,200,000
  // a run's fights in order, each such as { kind: 'arrivals', everyMs: 4000, lastsMs: 60_000 }
  readonly stages: readonly [EncounterPolicy, ...Array<EncounterPolicy>];
}

// content, one for each effect that owns a stat in the content. The content check refuses content without it
interface EffectContent {
  readonly id: string;
  readonly title: string; // what a player reads, such as 'Bleeding'
  readonly kind: 'buff' | 'debuff'; // whether it helps its fighter or harms it
}
```

#### A run of several stages

- Winning a stage that isn't the last writes the break in its close, and pays that stage. Winning
  the last one clears the node.
- The break is in the core, so it survives a restart and a change of device. A choice of gear at a
  break counts from the next stage. The next stage starts with full life.
- Losing or leaving a stage ends the run, and so does `end-run`, which pays nothing. The next start
  begins at stage one.
- At a break, the device goes on or waits, as [the plan's `atBreak`](./delivery.md#contracts) has
  it.
- While a run is at a break, `start` answers `run-at-break`. With no break, `next` and `end-run`
  answer the same.
- When new content has no such stage, `next` answers `unknown-activity`, and only `end-run` goes on.

A player with 120 XP taps the origin for the first time, and the content sets a wait of 1 second:

```ts
const tap = { run: { kind: 'start', activityID: 'map-fight', nodeID: '0_0' }, marks: [] } as const;

rule.collectFacts(core, tap); // → [{ kind: 'revealed-node', id: '0_0' }]
rule.collectReads(context, core, tap); // → the node records of 0_0 and each neighbour

const body = rule.completeBody(context, core, tap);
// → { ...tap, build: { level: 2, lines: […], … }, condition: { lifeMilli: 220_000 } }

rule.apply(context, core, body);
// → { kind: 'applied', playedMs: 1_000, pay: null,
//     core: { ...core, playedMs: core.playedMs + 1_000, openStage: { id: '0_0:0:0', … } },
//     puts: [{ key: { kind: 'node', id: '0_0' }, value: { shape, starts: 1, isCleared: false } }] }
```

### What several rules share

```ts
// modules/rules

// what a close pays: a win, a defeat, or what a player who leaves gets
const pay = pickStagePay(content, openStage, core.xp, outcome);
// → { chargedMs: 55_000, xp: 195, drops: [{ enemy: 'wolf', count: 14 }], marks: [], figures: […] }
//   xp is the change, and can be below 0
```

Derive [difficulty](./formats.md) from `openStage.place.nodeID`. The close rule adds `chargedMs` to
the core's played time and the signed XP change to its XP. Return the charge as
`RuleAnswer.playedMs` and the updated core as `RuleAnswer.core`. Only drops, marks and figures go
into `StagePay`.

## What a close pays

Each kill pays its XP and its drops in full, whatever happens next.

| How the stage ends | XP                                                                          | Drops and figures |
| ------------------ | --------------------------------------------------------------------------- | ----------------- |
| A win              | Every kill, and 25 for each point of difficulty                             | Every kill        |
| The player leaves  | Every kill                                                                  | Every kill        |
| A defeat           | Every kill, less a tenth of the progress into the level that the XP reaches | Every kill        |

Calculate the pay using the build that opened the fight.

In [the rules doc](../../architecture/game/avatar-rules.md), keep one section for each built entry
kind and each shared function. Update the rule, its tests, its section and its recorded results in
one pull request.

## Constraints

**What a rule may read and change:**

- A rule reads its context, the core and its body. It has no storage, network, clock or random
  source.
- This package wraps both readers. They throw when a rule reads a fact or a record that it didn't
  name, and when a stored record has another shape.
- A missing fact is a refusal, `not-revealed`, and never a throw.
- `apply` changes nothing it was given. The same entry on the same state gives the same answer,
  whatever was applied before it.
- When a rule refuses an entry, the device writes nothing and tells the player why.

**Stages:**

- A stage pays once. Only `close-stage` pays, and it clears `openStage`.
- The build that opened the stage decides its XP, its losses and its drops. A change made while it
  is open counts from the next one.
- When the stage has ended by the claimed time, charge and pay at its actual end, even if the claim
  goes past `maximumMs`. Otherwise the body must say `left`.
- Pay every kill up to the moment that the stage closes. The figures follow what the fight pays, so
  a quest counts the same kills.
- An open stage is never a reason to refuse `open-stage`. The rule leaves it with no pay, and both
  starts count.
- Leaving mid-stage closes that stage for good.
  [Aborting a run](./architecture.md#what-the-toys-prove) ends it, even at a break. The next attempt
  starts at stage one. A break alone preserves the next stage on any device. Continuing uses another
  kind of `run` in `open-stage`, beside `start`.
- Every stage that a rule opens has one avatar. The engine [takes a list](./engine.md#the-stage),
  which has room for more later.
- The rules count `startNumber`, `stageNumber` and the number of drops. An entry's body never
  carries them.

**Loot:**

- A rule says which enemies may drop something, and never what they drop.
  [The rules file's](./rules-versions.md#contracts) `rollDrops` rolls them once the stage is proved,
  with that stage's key.
- The rule can't tell whether the avatar has the marks that a start names. The game checks them
  [when it pays](./drops.md#constraints).
- No rule reads the way an avatar is played: trade, self-found or completely offline. The ledger
  keeps a self-found avatar's goods apart.

**The state:**

- Limit stored XP to 0 through 1,000,000,000,000. On defeat, add kill XP and subtract the rounded
  loss before applying the limit. Starting 5 XP below the cap, earning 10 and losing 1 leaves the
  avatar at the cap.
- Every other number is a safe integer of at least 0, except where a type's comment is narrower.
- The core never gains a field for one system, such as a quest or a class. A new system adds its own
  kind of record, and its own kind of entry when the player makes a choice.

**The package:**

- The schema of a content document has one definition, in an entry point of its own,
  `modules/rules/content`. The rules import only its type, so the schema stays out of the rules
  file.
- Entry bodies use `zod/mini`. A small schema bundles to 8 KB compressed, against 31 KB with `zod`.
- A kind with no rule fails the type check. A kind or a shared function with no section in the rules
  doc fails a test, and so does a section that names neither.

## Decisions

- **Leaving a fight is cheap by default.** The owner accepts that a player can leave each losing
  fight.
- **The content sets the wait before each fight.** Its length is tuning. Each start leaves a count
  behind.
- **Active play is rewarded only through better choices.** The same choices pay the same.
- **One agent can change one rule from one module and its doc.**

## Designer's calls and assumptions

- **A change made during a fight counts from the next one, for pay as well as for the fight.**
  Otherwise a player could watch a fight go badly, then take a passive that softens the loss.
- **Every activity has the same rule for leaving.** A stricter one is a field on `ActivityPolicy`,
  once an activity needs it. The open stage then keeps a copy, so a later version can end the stage.
- **Figures follow what the fight pays.** Otherwise a player could leave each fight early and still
  finish a quest that counts kills.
- **The design assumes** that the reads named from the map seed and a node's ID are enough to decide
  which nodes the avatar can reach. A test compares the `not-reachable` refusal with the map's own
  `isNodeSelectable` over the same maps. If they differ, fix the rule.

## Accepted risks

- **One wrong rule reaches the device and the replay service alike,** so the player is paid by the
  wrong rule. A new version puts it right, and settled pay stays until the next wipe.

## Builder decides

- The file layout, how the types above fit `Json`, and how the table avoids a type assertion.
- Use the [example fight](./engine-effects.md#an-example-fight) for test attacks. Keep each
  placeholder's damage and interval on its skill.

## Out of scope

- Passives and classes, which the owner designs.
