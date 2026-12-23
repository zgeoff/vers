# The avatar's rules

The rules for what each kind of entry does to an avatar are in one pure package,
`@vers/avatar-rules`. Each kind has one rule in one file, and what several rules share has one
function. The first version has two kinds, `open-stage` and `close-stage`, which carry today's
one-stage fight. Find the words, the entry,
[the stage that the engine plays](./README.md#the-stage-that-the-engine-plays) and the
[exact formats](./README.md#exact-formats) in the [overview](./README.md).

## Shape

```mermaid
flowchart LR
  E["entry"] --> T["table of rules"]
  T --> C["collectFacts, then collectReads"]
  C --> L["caller loads only those"]
  L --> A["apply"]
  A -->|plays the stage| G["engine"]
  A --> K["pickStagePay, pickLeavingCost, pickCraftAnswer"]
  A --> R["new core and changed records, or a refusal"]
```

## Contracts

### The avatar's state

```ts
// @vers/avatar-rules

// small, and always loaded; anything that grows is a record
interface AvatarCore {
  readonly shape: number; // goes up when the core or any record gains a field or changes meaning
  readonly mode: 'self_found' | 'trade'; // spelled as the avatar's row spells it today
  readonly xp: number; // the level is always worked out from it
  readonly playedMs: number; // all the simulated time this chain has claimed
  readonly openStage: OpenStage | null;
}

// before an avatar's first entry
createCore('trade'); // → { shape: 1, mode: 'trade', xp: 0, playedMs: 0, openStage: null }

interface OpenStage {
  readonly id: string; // written from the place; the entry's own ID hashes this core, so it can't be used
  readonly version: number;
  readonly activityID: string; // finds the activity's policy when the stage closes
  readonly place: StagePlace;
  readonly input: StageInput; // all that anyone needs to play the stage again
  readonly leaving: LeavingPolicy; // copied, so a later version can end this stage
}

interface StagePlace {
  readonly rollID: string;
  readonly nodeID: string;
  readonly startNumber: number; // the node's starts before this one, so 0 for the first
  readonly stageNumber: number; // 0 for a run's first stage
}

type RecordKey =
  | { readonly kind: 'item'; readonly id: string }
  | { readonly kind: 'node'; readonly id: string };

interface NodeRecord {
  readonly shape: number;
  readonly starts: number;
  readonly isCleared: boolean;
}

interface ItemRecord {
  readonly shape: number;
  readonly id: string; // keeps the finder's avatar ID, whoever owns it later
  readonly nodeID: string;
  readonly rolledUnder: number; // the rules version, whose content gives each roll's range
  readonly craftNumber: number;
  readonly contents: ItemContents | null; // null while sealed: the server alone can open it
}

interface ItemContents {
  readonly baseID: string;
  readonly rarityID: string;
  readonly affixes: ReadonlyArray<{ readonly affixID: string; readonly value: number }>;
}
```

### One rule

```ts
// @vers/avatar-rules: one file for each kind, and one table that must name them all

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
  readonly avatarID: string; // for item IDs
  readonly rollID: string; // for rolls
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
    }
  | { readonly kind: 'refused'; readonly reason: RefusalReason };

// a rule gives the first that fits, in this order
type RefusalReason =
  | 'malformed'
  | 'unknown-activity'
  | 'not-revealed'
  | 'not-reachable'
  | 'build-differs' // the build or the condition
  | 'stage-not-open'
  | 'stage-version-differs'
  | 'stage-not-over';
```

### The first version's entries

```ts
// @vers/avatar-rules

interface OpenStageTap {
  readonly run: { readonly kind: 'start'; readonly activityID: string; readonly nodeID: string };
}

// the rule works both fields out again, and refuses a body that differs
interface OpenStageBody extends OpenStageTap {
  readonly build: Build;
  readonly condition: StageCondition; // full life for a start
}

interface CloseStageBody {
  readonly stageID: string;
  readonly lastStepID: string | null; // the prover checks the steps; the rule never reads this
  readonly end: 'ended' | 'left';
  readonly atMs: number;
}

// content, one for each activity
interface ActivityPolicy {
  readonly id: string;
  readonly startCostMs: number; // 5,000 to begin with
  readonly maximumMs: number; // 1,800,000 to begin with
  readonly diedKeeps: Kept;
  readonly leaving: LeavingPolicy;
}

// "The rules doc" below says what each field does. Cheap, the default: up-to-last-wave, 0, no-loss.
// Strict: nothing, a usual defeat's length, as-defeat
interface LeavingPolicy {
  readonly keeps: Kept;
  readonly leastMs: number;
  readonly xp: 'as-defeat' | 'no-loss';
}

type Kept = 'everything' | 'nothing' | 'up-to-last-wave';
```

A player with 120 XP taps the origin for the first time:

```ts
const tap = { run: { kind: 'start', activityID: 'map-fight', nodeID: '0_0' } };

rule.collectFacts(core, tap); // → [{ kind: 'revealed-node', id: '0_0' }]
rule.collectReads(sources, core, tap); // → the node records of 0_0 and each neighbour

const body = rule.completeBody(context, core, tap);
// → { ...tap, build: { level: 2, maxLife: 220, weapon: { minDamage: 10, … } }, condition: { life: 220 } }

rule.apply(context, core, body);
// → { kind: 'applied', playedMs: 5_000,
//     core: { ...core, playedMs: core.playedMs + 5_000, openStage: { id: '0_0:0:0', … } },
//     puts: [{ key: { kind: 'node', id: '0_0' }, value: { shape: 1, starts: 1, isCleared: false } }] }
```

### What several rules share

```ts
// @vers/avatar-rules

// what a close pays: a win, a defeat, or pickLeavingCost when the outcome is still running
const pay = pickStagePay(content, core.openStage, core.xp, outcome);
// → { chargedMs: 55_000, xp: 195, drops: 14 }; xp is the change, and can be below 0

// a player who leaves, a start over an open stage and a rejection all call it
const cost = pickLeavingCost(core.openStage, core.xp, atMs);
// → { chargedMs: 21_250, keeps: 'up-to-last-wave', lostXP: 0 }

// every rule about a craft: who may make it, the item, the recipe, the price and the roll's place.
// The Self-Found entry and the server's answer to a Trade craft both call it. It comes with crafts
const answer = pickCraftAnswer(content, request);
// → { kind: 'change', takes, gives } or { kind: 'refused', reason: 'too-little-money' }

interface CraftRequest {
  readonly madeBy: 'device' | 'server'; // must fit the mode
  readonly mode: AvatarCore['mode'];
  readonly item: ItemRecord | undefined;
  readonly isWorn: boolean;
  readonly money: ReadonlyArray<{ readonly id: string; readonly amount: number }>;
  readonly recipeID: string;
  readonly key: Uint8Array | null;
}
```

## The rules doc

The rules doc is a new file, `avatar-rules.md`, in the
[game architecture docs](../../architecture/game/), and it lands with the first rules. It has one
section for each kind of entry and each shared function. This is its text for the first version:

```markdown
# Avatar rules

To change a rule, edit its file, its tests and its section here. Run `bun run rules:record`, and
read the changed results: each one should be a change you meant. Never number a version or edit a
released file. When the core or a record gains a field, raise `shape` and give older ones a default.

## open-stage

- **For the player:** starts a fight at a node. A fight already open is left first.
- **Charges:** the activity's start cost, plus what `pickLeavingCost` gives for the open fight.
- **Refuses:** an unknown activity, a node not revealed, a node with no cleared neighbour unless it
  is cleared or the origin, and a build that isn't the avatar's own.
- **Shown by:** the shared chains win, start-over and unreachable-node.

## close-stage

- **For the player:** ends the fight, pays its XP and drops, and marks a won node as cleared.
- **Charges:** the time the fight took, or what `pickLeavingCost` gives when the player leaves.
- **Refuses:** a fight that isn't open, one opened under another version, and a claimed end that the
  fight hasn't reached.
- **Shown by:** the shared chains win, defeat, left-before-a-wave and left-after-a-wave.

## pickStagePay

A win pays the XP of its kills and 25 for each point of difficulty. A defeat keeps what the
activity's policy says, then loses a tenth of the progress into the level that XP reaches. The build
that opened the fight decides the pay.

## pickLeavingCost

A player who leaves is charged the time played, and at least the activity's `leastMs`. They keep the
part of the fight's XP and drops that `keeps` names. Under `as-defeat`, they also lose a tenth of
the progress into their level, before the fight's XP is added. A start over an open fight leaves it
at 0 ms, so it pays nothing.
```

## Constraints

**What a rule may read and change:**

- A rule reads its context, the core and its body. It has no storage, network, clock or random
  source.
- This package wraps both readers. A read of a fact or a record that the rule didn't name throws,
  and a stored record is read in the current shape.
- A missing fact is a refusal, `not-revealed`, and never a throw.
- `apply` changes nothing it was given. The same entry on the same state gives the same answer,
  whatever was applied before it.
- When a rule refuses an entry, the device writes nothing and tells the player why.

**Stages:**

- A stage pays once. Only `close-stage` pays, and it clears `openStage`.
- The build that opened the stage decides its XP, its losses and its drops. A change made while it
  is open counts from the next one.
- When the stage had ended by the claimed time, the close pays and charges by its real end.
  Otherwise the body must say `left`, and [`pickLeavingCost`](#the-rules-doc) decides.
- Drops come from cleared waves alone. The XP from kills in a wave that wasn't cleared counts only
  where the policy keeps `everything`. XP never goes below 0.
- An open stage is never a reason to refuse `open-stage`. The rule leaves that stage first, by
  [`pickLeavingCost`](#the-rules-doc), and builds from the XP that is left. Both starts count.
- The rules count `startNumber`, `stageNumber`, the drop's number and `craftNumber`. No body carries
  one.

**The package:**

- The schema of a content document has one definition, in an entry point of its own,
  `@vers/avatar-rules/content`. Today's activity contract imports it from there. The rules import
  only its type, so the schema stays out of the rules file.
- A kind with no rule fails the type check. A kind or a shared function with no section in the rules
  doc fails a test, and so does a section that names neither.

## Proof that later systems fit

To add a system, add what its row lists to this package. Adding one never changes the envelope or
the port.

| System            | Entries                                         | State                                                                    | Shared code                                                          |
| ----------------- | ----------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| Gear              | `equip`, and `accept` for what the server gives | `equipped` in the core, a record for each accepted grant                 | A line in the function that works out a build                        |
| Self-Found loot   | None                                            | None                                                                     | The context gains the loot key, and the close opens Self-Found drops |
| Self-Found crafts | `craft`                                         | A record for each kind of money                                          | `pickCraftAnswer`                                                    |
| Trade crafts      | None: the server's grant is placed by `accept`  | None                                                                     | `pickCraftAnswer`, called by the server                              |
| Passives          | `allocate-passive`                              | `passives` in the core                                                   | A line in the function that works out a build                        |
| Selling           | `offer`, which takes the item off the avatar    | None                                                                     | None                                                                 |
| Longer runs       | None: `run` gains `{ kind: 'continue', runID }` | A record for each run: its node, next stage and what the last stage left | The policy gains its stages, `carries` and `whilePaused`             |

## Build steps

**Step 3, `@vers/chain`, can start at once.** Every other step waits for
[the version gap](./version-gap.md) to close and for "Make the rules portable" in
[the versions design](./rules-versions.md#build-steps). Main works after each step, and nothing
plays by the new rules until the delivery design is built. A step that changes the engine's bytes
gives today's game an ordinary new version.

1. **Move the XP rules.** Create `@vers/avatar-rules` with the level curve, life for each level, the
   starting weapon, the XP for a win and the loss on a defeat. Every caller imports them from there.
   The functions that read today's checkpoints stay in `@vers/idle-core`.
2. **Add the `rules` tag** to the packages that exist, and remove the one import that breaks it,
   `@vers/utils` in `@vers/idle-core`.
3. **Add `@vers/chain`:** the envelope, canonical JSON, hashing and the examples. Run its fixture in
   Bun, and in each place that "Make the rules portable" has set up. Tag it `rules` once that
   exists.
4. **Add `createStage`** to `@vers/idle-core`, on `createSimulation`, whose `run` call is
   synchronous. Compare it with every fight in today's corpus that ends, each started from the RNG
   state in its own `started` checkpoint. Check that the end, the last checkpoint's `time`, the kill
   XP and the drop count are equal.
5. **Move the content schema** here, and add an optional `activities` field to it, a list of
   policies with unique IDs. Documents already stored still parse. The rules answer
   `unknown-activity` when the field is missing. Publish nothing yet.
6. **Add the two rules and the table,** and the rules doc with its check.
7. **Add `@vers/rules-bundle`:** the `Rules` functions, every
   [shared chain](./rules-versions.md#what-the-shared-chains-prove) with its recorded results, and
   `bun run rules:record`. Set `LOWEST_APP_NUMBER` to 1, and add its test. Run the chains in Bun;
   the versions design adds the other engines and the size check.

## Decisions

- **Leaving a fight is cheap by default.** The owner accepts that a cheat can leave the fights it
  would lose, and the record of starts and ends finds that later.
- **Every start costs a few seconds.** Starts can't be burned for free, and each leaves a count
  behind.
- **Loot, XP and losses arrive only when a stage closes.** In a trial, a server that paid part of a
  fight early paid that part again when the fight ended.
- **Self-Found avatars will find, craft and equip offline, and never trade. Trade loot stays hidden
  until the play behind it settles.**
- **Active play is rewarded only through better choices.** The same choices pay the same.
- **One agent can change one rule from one module and its doc.**

## Designer's calls and assumptions

- **A change made during a fight counts from the next one, for pay as well as for the fight.**
  Otherwise a player could watch a fight go badly, then take a passive that softens the loss.
- **The first version seals drops in both modes.** Nothing can be worn yet, so the Self-Found key
  would have no use on the device.
- **An item stores its values and the version that rolled them.** That version's content gives each
  range, so moving owned items to a new range stays possible.
- **Entry bodies use `zod/mini`.** A small schema bundles to 8 KB compressed, against 31 KB with
  `zod`.
- **Assumes** the reads named from the map seed and a node's ID give today's reachability. Compare
  the rule with `isNodeSelectable` in step 6. If they differ, fix the rule.

## Accepted risks

- **One wrong rule reaches the device and the prover alike,** so the player is paid by it. A new
  version puts it right, and settled pay stays.

## Builder decides

- The file layout inside the package, within the repo's limit on files in a folder.
- How the table calls a rule without a type assertion, and how the types above fit `Json`.

## Open questions

- **The owner: what does a player keep after dying?** Until then `diedKeeps` is `everything`, as
  today.
- **The owner: does a new Self-Found avatar get a fresh future, or one for each account and
  ladder?** Until then `rollID` is the avatar's ID. The answer applies to avatars made after it.
