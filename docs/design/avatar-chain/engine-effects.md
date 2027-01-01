# Hits, effects and stats in a fight

A skill has a range of damage and an attack time. Each use is a hit, which takes the damage from its
target's life. Everything else that a fight can do, such as bleeding, is an **effect**: one folder
with one `defineEffect`. An effect answers the five fight events, and reads stats of its own. Adding
one never changes the loop, or a fight that doesn't use it.

The first engine is small on purpose: one kind of damage, one pool of life, and stats that add up.
[Where later mechanics fit](#where-later-mechanics-fit) says where the rest goes.

Read this doc to build what the loop runs, or to add an effect, a skill or a stat later.
[Play a fight event by event](./engine.md) covers the loop, its clock and the order of the queue,
and the kinds of encounter.

## Shape

```mermaid
flowchart LR
  U["a skill is used"] --> D["damage: the skill's number and fight/damage"]
  D --> L["life"]
  L --> E["hit-finished"]
  E --> R["effects answer"]
  R -->|"a wound's timer"| W["woke"]
  W --> R
  R -->|"hurt"| L
```

## Contracts

Every field is readonly in the code. The sketches leave the word out. All of it is in
`modules/fight`.

### A skill and a hit

```ts
const strike: Skill = { id: 'weapon', leastMilli: 10_000, mostMilli: 20_000, attackMs: 1_000 }; // 10 to 20 damage a second

// 'avatar-0', or 'group-0-enemy-2'
type FighterID = string;

interface Skill {
  id: string;
  leastMilli: number; // from 0. Each use rolls from this to mostMilli, in thousandths of a point
  mostMilli: number; // from leastMilli to 1,000,000,000,000
  attackMs: number; // from 25 to 7,200,000: the wait before each use
}

interface Hit {
  id: number; // unique in the stage. An effect that must remember a hit keeps it under this
  by: FighterID;
  to: FighterID;
  skill: string;
  damageMilli: number; // before the target's life runs out
}
```

### An effect

```ts
// modules/effect-bleeding, in src/index.ts. A hit may open a wound that hurts every half second for four seconds
type Wound = { by: FighterID; tickMilli: number; ticksLeft: number };
export function createBleeding() {
  return defineEffect<'bleeding', Wound>({
    id: 'bleeding',
    stats: ['bleeding/chance', 'bleeding/damage'],
    start: buildClosedWound(),
    react: (wound, event, view) => {
      if (event.kind === 'woke') return tick(wound, view);
      if (event.kind !== 'hit-finished' || event.hit.to !== view.self) return null;
      const { by } = event.hit;
      if (view.roll('open') >= view.readStat(by, 'bleeding/chance')) return null;
      const state = { by, tickMilli: view.readStat(by, 'bleeding/damage'), ticksLeft: 8 };
      // an open wound keeps the tick that is on its way. Fast hits would otherwise put it off for ever
      return wound.ticksLeft > 0 ? { state } : { state, wakeAfterUs: 500_000 };
    },
  });
}

function buildClosedWound(): Wound {
  return { by: '', tickMilli: 0, ticksLeft: 0 };
}

function tick(wound: Wound, view: FightView): Answer<Wound> {
  const { by, tickMilli } = wound;
  const ticksLeft = wound.ticksLeft - 1;
  const moves = [{ kind: 'hurt', to: view.self, by, amountMilli: tickMilli }] as const;
  return ticksLeft > 0
    ? { state: { ...wound, ticksLeft }, moves, wakeAfterUs: 500_000 }
    : { state: buildClosedWound(), moves };
}
```

```ts
declare function defineEffect<const ID extends string, State extends Json>(
  effect: EffectDefinition<ID, State>,
): FightEffect; // the engine alone opens one, so no effect reads another's state

interface EffectDefinition<ID extends string, State extends Json> {
  id: ID; // the folder's name
  stats: readonly [NameIn<ID>, ...NameIn<ID>[]]; // the stats that it reads and owns: `bleeding/…`
  // every fighter has a copy of its own. Name its type when it holds a list, a null or a yes or no.
  // An effect shows on a fighter while its state differs from this one, so return to it when it ends
  start: State;
  react: (state: State, event: FightEvent, view: FightView) => Answer<State> | null; // null changes nothing
}

type FightEvent =
  | { kind: 'died'; who: FighterID; by: FighterID }
  | { kind: 'hit-finished'; hit: Hit; lostMilli: number } // the life that the target lost to it
  | { kind: 'skill-used'; by: FighterID; skill: string }
  | { kind: 'enemies-arrived'; group: number } // a wave, or the next wolf
  | { kind: 'woke' }; // your own timer went off

interface Answer<State> {
  state: State;
  moves?: ReadonlyArray<FightMove>;
  // one timer for each effect on each fighter, at least 1 µs ahead. It replaces the one that waits.
  // Leave it out to keep that one
  wakeAfterUs?: number;
  figures?: ReadonlyArray<Figure>; // added to the stage's
}

// damage that isn't a hit. It sets off no hit-finished
type FightMove = { kind: 'hurt'; to: FighterID; by: FighterID; amountMilli: number };

interface FightView {
  self: FighterID;
  readStat: (who: FighterID, stat: StatName) => number; // anyone who was ever in this stage
  roll: (name: string) => number; // 0 to 999,999, to compare with a chance
}

// folder names, so that a wrong one fails the type check
type NameIn<Folder extends string> = `${Folder}/${string}`;
```

### A stat line

```ts
interface StatLine {
  stat: StatName; // a line whose stat nobody reads any more does nothing, so an old item still loads
  amount: number; // in the stat's own unit. It may be below 0
}
```

A stat is the sum of its lines.

| Stat                    | Unit                                              | Lowest |
| ----------------------- | ------------------------------------------------- | ------ |
| `fight/life`            | Thousandths of a point: the life it starts with   | 1,000  |
| `fight/damage`          | Thousandths of a point, added to each skill's own | None   |
| A chance, in any effect | Millionths, so 5% is 50,000                       | 0      |
| Any other               | What its effect says                              | 0      |

These two names and the ones that effects list make up `StatName`, which
[a script writes](./walls.md#generated-lists). Content uses the same units.

### An example fight

```ts
// modules/effect-bleeding, in src/examples.ts
export function examples(): ReadonlyArray<ExampleFight> {
  return [
    buildExampleFight({
      name: 'a wolf bleeds out before the last blow',
      avatar: [
        { stat: 'bleeding/chance', amount: 1_000_000 },
        { stat: 'bleeding/damage', amount: 1_400 },
      ],
      encounter: {
        kind: 'waves',
        groups: [[{ kind: 'wolf', lines: [{ stat: 'fight/life', amount: -10_000 }] }]],
      },
    }),
  ];
}

type ExampleFight = { name: string; input: StageInput };
```

`buildExampleFight` adds the lines to plain fighters, each with 100 life and one skill that deals 10
damage every second. Here the wolf dies after 8 seconds, and after 9 without bleeding.
[Test each example](./walls.md#the-checks-that-vers-keeps) with the effect removed and with each of
its stats set to zero in turn. Each change must alter the fight's outcome or length.

## Constraints

**A hit:**

- Its damage is the skill's roll plus the user's `fight/damage`, and never below 0.
- It hits the first living fighter of the other side, avatars and enemies each in their order.
- The target loses that much life, and never more than it has. Nothing else stands in between.

**When an effect takes part:**

- An effect joins a stage once a line of any fighter there names one of its stats. Every fighter
  then gets a copy of its own, in its `start` state. Until then its code never runs, so a new effect
  can't change an old fight or slow it down.
- The effects of one fighter run in the order of their IDs.

**Fight events:**

- Each fight event reaches every effect of every fighter who still hears, one fighter at a time, in
  [the loop's order](./engine.md#constraints). `woke` reaches only the effect that asked.
- Every effect sees the fight as it stood before any of them answered. The new states then take
  effect, and after them the moves, in the same order.
- A `hurt` never sets off `hit-finished`, so two fighters that reflect each other's hits don't
  reflect the reflection. It can set off `died`.
- An effect changes a fight only through its answers, and keeps what it needs later in its state.
- The engine throws on a move that names an unknown fighter, an amount that isn't a whole number of
  at least 0, and a timer less than 1 µs ahead.

**Stats:**

- An amount is a whole number from -1,000,000,000,000 to 1,000,000,000,000, and so is a stat. The
  engine refuses any other amount, so thousands of them add up exactly.
- A fighter's stats never change during a stage.

**Rolls:**

- Each roll has its own sequence, which follows
  [the format for a fight's rolls](./formats.md#formats). That format has an example. Fill in its
  five parts like this:

| Part       | What it holds                                                               |
| ---------- | --------------------------------------------------------------------------- |
| `sourceID` | The fighter whose copy rolls                                                |
| `skillID`  | The skill of the hit or of `skill-used`. `none` for every other event       |
| `effectID` | The effect's ID                                                             |
| `targetID` | The other fighter in the hit or the event, or itself when there is no other |
| `rollName` | The name given to `roll`                                                    |

- For a hit's damage, the source is the fighter that uses the skill, `effectID` is `none` and
  `rollName` is `damage`.
- No skill or effect may have the ID `none`.
- The third hit of one fighter on another therefore has the same luck whatever came before it, and a
  new skill, effect or roll never moves the luck of another. An enemy's ID is its place in its
  group, so an enemy put earlier in the content takes the luck of the enemy that stood there.
- A sequence begins from [the starting state that the fight's seed gives](./formats.md#the-keys). A
  roll always draws, even when its two ends are equal.

## Where later mechanics fit

The game design has notes on [the damage model](../../game-design/attributes-damage-model.md) and on
[defences](../../game-design/defensive-archetypes.md). Build none of it before a skill, an enemy or
an item needs it. Each row is then
[a core change in a pull request of its own](./architecture.md#when-something-is-missing), and gives
the rules file [a new version](./rules-versions.md).

| Mechanic                                                              | Where it goes                                                                                                                                                                  |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Critical hits, armour, evasion, block and other defences              | Between the damage and the life, as steps in the damage model's [order](../../game-design/attributes-damage-model.md#resolution-order). An effect gets a `step` beside `react` |
| Types of damage, and how a hit is delivered                           | A type and a delivery on `Skill` and `Hit`. Each type has its own numbers                                                                                                      |
| A barrier, or aether that skills cost                                 | More pools beside life. The barrier takes a hit's damage first                                                                                                                 |
| Leech, or a skill that heals                                          | A second move, `recover`                                                                                                                                                       |
| "10% increased" and "20% more"                                        | A `how` on `StatLine`, beside today's plain sum                                                                                                                                |
| A slow, a stun or a buff                                              | An effect's state gives stat lines, and an attack time follows a `fight/speed` stat. The loop then books the next use again when it changes                                    |
| Several enemies in one hit, minions, or a skill that triggers another | A target on `Skill`, and moves of their own                                                                                                                                    |

## Tests

- **An effect that nobody uses changes nothing:** add one to the list, and every example gives the
  same steps, outcome and count of work.
- **Two skills with numbers of their own** each deal their damage after their attack time, in turn.
- **Ten hits a second don't stop a wound from ticking.**
- **Two fighters that reflect all damage** each lose what the other's hits dealt, once.
- **Lines that add up to less than nothing** give 0 damage and 1 point of life.
- **The example of a fight's roll** in [the exact formats](./formats.md#examples).

## Decisions

- **The owner designs skills, enemies, classes and items.** This design makes the place for them,
  and invents none.
- **The first engine is only what tests the mechanisms.** A skill has a range of damage and an
  attack time, and stats are plain placeholders.

## Designer's calls and assumptions

- **Each roll has its own sequence, and both fighters are part of its name.** One change then moves
  one thing, so two versions of a build can be compared with the same luck.
- **Chances are in millionths,** so 1% more on a chance of 5% counts.

## Builder decides

- How stats are stored, and how the engine keeps each effect's state typed without an assertion.
