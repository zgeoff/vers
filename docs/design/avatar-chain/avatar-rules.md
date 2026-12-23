# The avatar's rules

One pure package, `@vers/avatar-rules`, says what each kind of entry does to an avatar. Each kind
has one rule in one file, and what several rules share has one function. The first version has two
kinds, `open-stage` and `close-stage`, which carry today's one-stage fight. The
[overview](./README.md) defines the entry and the words used here.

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
  readonly shape: number; // goes up when a field is added or changes meaning
  readonly mode: 'self-found' | 'trade';
  readonly xp: number; // 0 to 1,000,000,000,000; the level is always worked out from it
  readonly playedMs: number; // all the simulated time this chain has claimed
  readonly openStage: OpenStage | null;
}

interface OpenStage {
  readonly id: string; // written from the place; the entry's own ID hashes this core, so it can't be used
  readonly version: number;
  readonly place: StagePlace;
  readonly input: StageInput; // all that anyone needs to play the stage again
  readonly leaving: LeavingPolicy; // copied, so a later version can end this stage
}

interface StagePlace {
  readonly rollID: string;
  readonly nodeID: string;
  readonly startNumber: number; // counted by the rules in the node's record
  readonly stageNumber: number; // 0 for a run's first stage
}

type RecordKey =
  | { readonly kind: 'item'; readonly id: string }
  | { readonly kind: 'node'; readonly id: string };

interface NodeRecord {
  readonly starts: number;
  readonly isCleared: boolean;
}

interface ItemRecord {
  readonly id: string; // the avatar's ID and the drop's place, so a later owner can keep it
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

interface EntryRule<Body> {
  readonly role: Entry['role'];
  readonly parseBody: (body: Json) => Body | undefined;
  readonly completeBody?: (context: RuleContext, core: AvatarCore, asked: Asked<Body>) => Body;
  readonly collectFacts: (core: AvatarCore, asked: Asked<Body>) => ReadonlyArray<FactKey>;
  readonly collectReads: (
    sources: Sources,
    core: AvatarCore,
    asked: Asked<Body>,
  ) => ReadonlyArray<RecordKey>;
  readonly apply: (context: RuleContext, core: AvatarCore, body: Body) => RuleAnswer;
}

// what a tap knows: for a start, the run alone; for every other kind, the whole body
type Asked<Body> = Body extends OpenStageBody ? Pick<Body, 'run'> : Body;

type EntryRules = { readonly [Kind in keyof EntryBodies]: EntryRule<EntryBodies[Kind]> };

type FactKey = { readonly kind: 'revealed-node'; readonly id: string };

interface RevealedNode {
  readonly id: string;
  readonly seed: string;
  readonly contentsRoll: number; // 0 to 4,294,967,295; the rules turn it into an enemy pool
}

interface Sources {
  readonly content: ContentDocument;
  readonly facts: FactReader; // gives a fact, or undefined when the caller has none
  readonly mapSeed: number; // gives a node's neighbours and difficulty
}

interface RuleContext extends Sources {
  readonly avatarID: string; // for item IDs
  readonly rollID: string; // for rolls
  readonly version: number;
  readonly records: RecordReader; // holds only what collectReads named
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

type RefusalReason =
  | 'build-differs'
  | 'malformed'
  | 'not-reachable'
  | 'not-revealed'
  | 'stage-not-open'
  | 'stage-not-over'
  | 'unknown-activity';
```

### The first version's entries

```ts
// @vers/avatar-rules

interface OpenStageBody {
  readonly run: { readonly kind: 'start'; readonly activityID: string; readonly nodeID: string };
  // completeBody fills these in. The rule works them out again, and refuses a body that differs
  readonly build: Build;
  readonly condition: StageCondition;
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

// cheap, the default: up-to-last-step, 0, no-loss. Strict: nothing, a usual defeat's length, as-defeat
interface LeavingPolicy {
  readonly keeps: Kept;
  readonly leastMs: number; // a stage left sooner is still charged this much
  readonly xp: 'as-defeat' | 'no-loss';
}

type Kept = 'everything' | 'nothing' | 'up-to-last-step';
```

### What several rules share

```ts
// @vers/avatar-rules

// what a close pays: a win, a defeat, or pickLeavingCost for a player who left
const pay = pickStagePay(content, core.openStage, core.xp, outcome); // → { chargedMs, xp, drops }

// all that ending a stage early costs. A player who leaves, a start over an open stage and a
// rejection all call it
const cost = pickLeavingCost(core.openStage, core.xp, atMs);
// → { chargedMs: 21_250, keeps: 'up-to-last-step', lostXP: 0 }

// every rule about a craft: who may make it, the item, the recipe, the price and the roll's place.
// The Self-Found entry and the server's answer to a Trade craft both call it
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

`pickCraftAnswer` is built with the first craft. It is here to fix its shape. The
[overview](./README.md#the-stage-that-the-engine-plays) holds `Build`, `StageInput`,
`StageCondition` and `StageOutcome`, which this package owns too.

## The rules doc

The rules doc is `docs/architecture/game/avatar-rules.md`, and it lands with the first rules. It has
one section for each kind of entry and each shared function. This is its text for the first version:

```markdown
# Avatar rules

To change a rule, edit its file, its tests and its section here. Run `bun run rules:record`, and
read the changed results: each one should be a change you meant. Never number a version or edit a
released file, because the release does both.

## open-stage

- **For the player:** starts a fight at a node. A fight already open is left first, at the usual
  cost.
- **Charges:** the activity's start cost, plus what leaving the open fight cost.
- **Refuses:** an unknown activity, a node not revealed, a node with no cleared neighbour unless it
  is cleared or the origin, and a build that isn't the avatar's own.
- **Shown by:** the shared chains win, start-over and unreachable-node.

## close-stage

- **For the player:** ends the fight, pays its XP and drops, and marks a won node as cleared.
- **Charges:** the time the fight took.
- **Refuses:** a fight that isn't open or was opened under another version, and a claimed end that
  the fight hasn't reached.
- **Shown by:** the shared chains win, defeat, left-before-a-step and left-after-a-step.

## pickStagePay

A win pays the XP of its kills and 25 for each point of difficulty. A defeat keeps what the
activity's policy says, and loses a tenth of the XP earned since the last level. The build that
opened the fight decides the pay.

## pickLeavingCost

The activity's policy sets what a player who leaves keeps, the least time charged and the XP lost.
```

## Constraints

**What a rule may read and change:**

- A rule reads its context, the core and its body. It has no storage, network, clock or random
  source.
- A read of a record that `collectReads` didn't name, or of a fact that `collectFacts` didn't name,
  throws.
- A missing fact is a refusal, `not-revealed`, and never a throw.
- `apply` changes nothing it was given.
- Applying one entry to the same state gives the same answer, whatever was applied before it.
- When a rule refuses an entry, the device writes nothing and tells the player why.
- Every number in the core, a record or a body has a least and a greatest value in its schema.

**Stages:**

- Only `close-stage` pays, and it clears `openStage`, so a stage pays once.
- The stage's own build decides its XP, its losses and its drops. A change made while it is open
  counts from the next one.
- `open-stage` over an open stage always works. It charges `pickLeavingCost` at 0 ms, and pays
  nothing.
- A close under another version than its stage's is refused as `stage-not-open`.
- When the stage had ended by the claimed time, it pays by its real end, even if the body says
  `left`.
- XP never goes below 0.

**Luck:**

- A fight's RNG comes from the node's seed and the `StagePlace`. A drop's comes from its key, its
  `StagePlace` and its number. A craft's comes from its key, the item's ID and its `craftNumber`.
- Each of the three has its own prefix in what is hashed, and no ID may contain the separator, `|`.
- The rules count `startNumber`, `stageNumber`, the drop's number and `craftNumber`. No body carries
  one.
- In the first version, a drop is written sealed in both modes.

**The package:**

- `EntryBodies`, its schemas and `ContentDocument` live in `@vers/avatar-rules`. Content itself
  lives outside it.
- A kind with no rule fails the type check. A kind or a shared function with no section in the rules
  doc fails a test, and so does a section that names neither.
- A test takes each activity from the current content through a start and a close, so deleting one
  that a rule needs fails.

## How someone changes one rule

To make a defeat cost less, an agent does this and nothing else:

1. Reads the `pickStagePay` section, then changes the function, its unit tests and the section.
2. Runs `bun run rules:record`, which plays the shared chains and rewrites their results. Only the
   chains with a defeat change.
3. Opens the PR. The release turns the change into a version, as
   [Versions and the rules file](./rules-versions.md#how-a-version-is-made) says.

A rule that needs a new field in the core also raises `shape`, and gives the field a default for
cores that lack it.

## Proof that later systems fit

Each row adds what it lists to this package. None changes the envelope or the port.

| System            | Entries                                         | State                                                                    | Shared code                                                          |
| ----------------- | ----------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| Gear              | `equip`, and `accept` for what the server gives | `equipped` in the core, a record for each accepted grant                 | A line in the function that works out a build                        |
| Self-Found loot   | None                                            | None                                                                     | The context gains the loot key, and the close opens Self-Found drops |
| Self-Found crafts | `craft`                                         | A record for each kind of money                                          | `pickCraftAnswer`                                                    |
| Trade crafts      | None: the server's grant is placed by `accept`  | None                                                                     | `pickCraftAnswer`, called by the server                              |
| Passives          | `allocate-passive`                              | `passives` in the core                                                   | A line in the function that works out a build                        |
| Selling           | `offer`, which takes the item off the avatar    | None                                                                     | None                                                                 |
| Longer runs       | None: `run` gains `{ kind: 'continue', runID }` | A record for each run: its node, next stage and what the last stage left | The policy gains its stages, `carries` and `whilePaused`             |

`accept` can name the items a grant moves because `collectReads` runs after the facts are loaded.

## Build steps

Main works after each step, and nothing plays by the new rules until the delivery design is built.

1. **Move the XP rules.** Create `@vers/avatar-rules` with the level curve, the XP for a win and the
   loss on a defeat. Make `@vers/idle-core` and every other caller import them from there. Fights
   give the same results, and the engine's hash changes once.
2. **Add the `rules` tag** to the packages that exist, and remove the one import that breaks it,
   `@vers/utils` in `@vers/idle-core`.
3. **Add `@vers/chain`:** the envelope, canonical JSON, hashing and the fixture.
4. **Add `createStage`** to `@vers/idle-core`, on `createSimulation`, whose `run` call is
   synchronous. For each fight in today's test corpus that ends, its end, time, kill XP and drop
   count equal today's.
5. **Add activities to content:** the policy type, its schema, and one activity, `map-fight`, in the
   current document. Today's code ignores it.
6. **Add the two rules,** the table, the shared chains, `rules:record`, and the rules doc with its
   checks.

## Decisions

- **Leaving a fight is cheap by default.** The player keeps what the last step had and loses no XP.
  Leaving a losing fight on purpose is found from the record of starts and ends, so honest players
  don't pay for it.
- **Every start costs a few seconds.** Starts can't be burned for free, and each leaves a count
  behind.
- **Loot, XP and losses arrive only when a stage closes.** Paying part of a fight early pays twice.
- **Self-Found avatars will find, craft and equip offline, and never trade. Trade loot stays hidden
  until the play behind it settles.**
- **Active play is rewarded only through better choices.** The same run with the same choices pays
  the same.
- **One agent can change one rule from one module and its doc.**

## Designer's calls and assumptions

- **A change made during a fight counts from the next one, for pay as well as for the fight.**
  Otherwise a player could watch a fight go badly, then take a passive that softens the loss. Turned
  down: applying it to the pay at once.
- **The first version seals drops in both modes.** Nothing can be worn yet, so the Self-Found key
  would have no use on the device. Turned down: shipping the key with the first version.
- **An item stores its values and the version that rolled them.** That version's content gives each
  range, so a later choice to move owned items to a new range stays open. Turned down: storing each
  roll's position as well.
- **Schemas use `zod/mini`.** A small schema bundles to 8 KB compressed, against 31 KB with `zod`,
  whose bundle also generates code at run time. Turned down: checks written by hand.
- **The rules doc sits with the other architecture docs,** where agents already look. Turned down: a
  file inside the package.
- **Start cost and longest stage are content,** so they change without code.
- **Assumes** a node's neighbours can be named from the map seed and its ID alone, because
  `collectNodeEdges` takes only those. Check it against today's reachability check in step 6. If the
  two differ, fix the new one.

## Accepted risks

- **One wrong rule reaches the device and the prover alike,** so they agree and the player is paid
  by it. A player or a reviewer sees it in the changed results. A new version puts it right, and
  settled pay stays.
- **A cheat can work a fight out before starting it,** and leave the losing ones. It reaches ladder
  rivals. Its starts and early ends stay in the chain, and a detector built later replays a sample
  of them.

## Builder decides

- The file layout inside the package, within the repo's limit on files in a folder.
- How the table calls a rule without a type assertion.

## Out of scope

- A Trade craft that a device never accepts, and an item already promised elsewhere. Only the server
  knows of either, so the server's design holds those checks.

## Open questions

- **The owner: what does a player keep after dying?** Until then `diedKeeps` is `everything`, as
  today.
- **The owner: does a new Self-Found avatar get a fresh future, or one for each account and
  ladder?** Until then `rollID` is the avatar's ID. The answer applies to avatars made after it.
