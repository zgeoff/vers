# The avatar's rules

The rules for what each kind of entry does to an avatar are in one pure package,
`simulation/avatar`. The first version has two kinds, `open-stage` and `close-stage`: they start a
fight and end it. [The formats](./formats.md) define an entry, a step and a fact.
[The engine](./engine.md) owns the stage that a rule plays.

An activity run is one attempt at an activity, made of **stages**. The first version's runs have one
stage. The **core** is the small part of an avatar's play that is always loaded, and a **record** is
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
// simulation/avatar

// small, and always loaded; anything that grows is a record
interface AvatarCore {
  readonly shape: number; // goes up when the core or any record gains a field or changes meaning
  readonly xp: number; // the level is always worked out from it
  readonly playedMs: number; // all the simulated time this chain has claimed
  readonly openStage: OpenStage | null;
}

// before an avatar's first entry
createCore(); // → { shape: 1, xp: 0, playedMs: 0, openStage: null }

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
// simulation/avatar. Build is the engine's: a level, stat lines and skills

const build = pickBuild(content, core.xp);
// → { level: 2, lines: [{ stat: 'fight/life', amount: 220_000 }, …], skills: […] }
```

In step 4, `pickBuild` combines the level's [stat lines](./engine-effects.md) with the starting
weapon's lines and skill. Keep these replaceable defaults inside the
[versioned rules](./rules-versions.md#what-a-version-covers). The starter needs no ledger item or
content field. Core tests supply their own defaults. In step 29, use
[stored lines](./architecture.md#items-and-the-ledger) for equipped gear.

The placeholder starting weapon attacks every 1,250 ms, as in the live game. Its base damage is
fixed at 15,000 milli-damage, the midpoint of the live weapon's 10–20 damage roll. Individual fights
can end differently than in the live game.

### One rule

```ts
// simulation/avatar: one file for each kind, and one table that must name them all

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
  | 'build-differs' // compare build and condition as canonical JSON, including array order
  | 'stage-not-open' // no open stage or the wrong stageID
  | 'stage-version-differs'
  | 'stage-not-over';
```

### The first version's entries

```ts
// simulation/avatar

interface OpenStageTap {
  readonly run: { readonly kind: 'start'; readonly activityID: string; readonly nodeID: string };
  readonly marks: ReadonlyArray<Mark>; // from the device's last news. 20 at most, sorted by name
}

// the rule works these two fields out again, and refuses a body that differs
interface OpenStageBody extends OpenStageTap {
  readonly build: Build;
  readonly condition: StageCondition; // full life for a start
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
  readonly startCostMs: number; // 5,000 to begin with
  readonly maximumMs: number; // 1,800,000 to begin with, and never over 7,200,000
}
```

A player with 120 XP taps the origin for the first time:

```ts
const tap = { run: { kind: 'start', activityID: 'map-fight', nodeID: '0_0' }, marks: [] } as const;

rule.collectFacts(core, tap); // → [{ kind: 'revealed-node', id: '0_0' }]
rule.collectReads(context, core, tap); // → the node records of 0_0 and each neighbour

const body = rule.completeBody(context, core, tap);
// → { ...tap, build: { level: 2, lines: […], … }, condition: { lifeMilli: 220_000 } }

rule.apply(context, core, body);
// → { kind: 'applied', playedMs: 5_000, pay: null,
//     core: { ...core, playedMs: core.playedMs + 5_000, openStage: { id: '0_0:0:0', … } },
//     puts: [{ key: { kind: 'node', id: '0_0' }, value: { shape: 1, starts: 1, isCleared: false } }] }
```

### What several rules share

```ts
// simulation/avatar

// what a close pays: a win, a defeat, or what a player who leaves gets
const pay = pickStagePay(content, openStage, core.xp, outcome);
// → { chargedMs: 55_000, xp: 195, drops: [{ enemy: 'wolf', count: 14 }], marks: [], figures: […] }
//   xp is the change, and can be below 0
```

Derive [difficulty](./formats.md) from `openStage.place.nodeID`. The close rule adds `chargedMs` to
the core's played time and the signed XP change to its XP. Return the charge as
`RuleAnswer.playedMs` and the updated core as `RuleAnswer.core`. Only drops, marks and figures go
into `StagePay`.

## The rules doc

The rules doc is a new file, `avatar-rules.md`, in the
[game architecture docs](../../architecture/game/), and it lands with the first rules. It has one
section for each kind of entry and each shared function. This is its text for the first version:

```markdown
# Avatar rules

To change a rule, edit its file, its tests and its section here. Run `bun run rules:record`, and
read the changed results: each one should be a change you meant. Never number a version or edit a
released file. When the core or a record gains a field or changes meaning, raise `shape` and
`PLAY_FORMAT`.

## open-stage

- **For the player:** starts a fight at a node. The device closes an open fight first, if it can.
- **Charges:** the activity's start cost. An open fight that it leaves pays nothing.
- **Refuses:** a list of marks that is out of order or over 20, an unknown activity, a node not
  revealed, a node with no cleared neighbour unless it is cleared or the origin, and a build that
  isn't the avatar's own.
- **Shown by:** the shared chains win, start-over and unreachable-node.

## close-stage

- **For the player:** ends the fight, pays its XP and drops, and marks a won node as cleared.
- **Charges:** the time the fight took, or the time played when the player leaves.
- **Refuses:** a fight that isn't open, one opened under another version, and a claimed end that the
  fight hasn't reached.
- **Shown by:** the shared chains win, defeat, left-before-a-wave and left-after-a-wave.

## pickStagePay

A win pays the XP of its kills and 25 for each point of difficulty. A defeat keeps the XP of every
kill and the drops of every cleared wave, then loses a tenth of the progress into the level that XP
reaches. A player who leaves keeps the XP, the drops and the figures up to the last cleared wave,
and loses nothing. The build that opened the fight decides the pay.
```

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
- Drops come from cleared waves alone. The XP from kills in a wave that wasn't cleared counts after
  a defeat, and not after leaving. The figures follow what the fight pays, so a quest counts no kill
  that the player wasn't paid for.
- An open stage is never a reason to refuse `open-stage`. The rule leaves it with no pay, and both
  starts count.
- Leaving mid-stage closes that stage for good.
  [Aborting a run](./architecture.md#what-the-examples-prove) ends it, even at a break. The next
  attempt starts at stage one. A break alone preserves the next stage on any device. Continuing uses
  another kind of `run` in `open-stage`, beside `start`.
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
  `simulation/avatar/content`. The rules import only its type, so the schema stays out of the rules
  file.
- Entry bodies use `zod/mini`. A small schema bundles to 8 KB compressed, against 31 KB with `zod`.
- A kind with no rule fails the type check. A kind or a shared function with no section in the rules
  doc fails a test, and so does a section that names neither.

## Build steps

Complete step 1 below (state and build) in issue step 4. Use `libs/rolls` and `simulation/chain`
from [the formats](./formats.md) without waiting for the stage. Integrate
[the engine's stage](./engine.md#build-steps) in issue step 6, after issue steps 4 and 5.

1. **Add the state and the build:** the core, the node record, the level curve, the life for each
   level, the starting weapon, the XP for a win and the loss on a defeat. Take today's numbers.
2. **Add the content schema,** for the type that [the walls' first step](./walls.md#build-steps)
   declares. Take today's document, add `activities`, a list of `ActivityPolicy` whose IDs are
   unique, and put [`items`](./items.md#what-the-content-says) in place of `loot`. Add
   [`counted` and `drops`](./drops.md#what-the-content-says). Give each enemy its life, its stat
   lines and its skills, in place of today's damage range and speed. The rules answer
   `unknown-activity` for an activity that isn't there.
3. **Add the two rules and the table,** and the rules doc with its check. Compare the
   `not-reachable` refusal with today's `isNodeSelectable`, over the same maps.
4. **Go on to [the rules file](./rules-versions.md#build-steps),** whose shared chains play both
   rules from start to end.

## Decisions

- **Leaving a fight is cheap by default.** The owner accepts that a player can leave each losing
  fight.
- **Every start costs a few seconds.** A player can't burn starts for free, and each start leaves a
  count behind.
- **Loot, XP and losses arrive only when a stage closes.**
- **Active play is rewarded only through better choices.** The same choices pay the same.
- **A player who dies keeps all that the fight paid, less the usual loss of XP.** That is every
  cleared wave's drops and the XP of every kill. No content can change it.
- **One agent can change one rule from one module and its doc.**

## Designer's calls and assumptions

- **A change made during a fight counts from the next one, for pay as well as for the fight.**
  Otherwise a player could watch a fight go badly, then take a passive that softens the loss.
- **Every activity has the same rule for leaving.** A stricter one is a field on `ActivityPolicy`,
  once an activity needs it. The open stage then keeps a copy, so a later version can end the stage.
- **Figures follow what the fight pays.** Otherwise a player could leave each fight early and still
  finish a quest that counts kills.
- **The design assumes** that the reads named from the map seed and a node's ID give today's
  reachability. Step 3 checks it. If they differ, fix the rule.

## Accepted risks

- **One wrong rule reaches the device and the replay service alike,** so the player is paid by the
  wrong rule. A new version puts it right, and settled pay stays until the next wipe.

## Builder decides

- The file layout, how the types above fit `Json`, and how the table avoids a type assertion.
- Use the [example fight](./engine-effects.md#an-example-fight) for test attacks. Keep each
  placeholder's damage and interval on its skill. Leave tuning for the owner.

## Out of scope

- Before step 33, define the saved continuation and the abort entry in `longer-runs.md`. An abort at
  a break clears the continuation without closing a stage again. On a second device, test that a
  break allows continuation and an abort requires a fresh run. Check that completed rewards pay once
  in each case.
- Before step 29, define how the game checks the right to wear an item and records worn gear in
  `avatar-build.md`. Defer passives until after the owner audit.
