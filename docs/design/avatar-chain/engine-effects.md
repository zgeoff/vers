# Hits, effects and stats in a fight

A skill's use makes a hit, and the hit goes through nine steps. Everything else that a fight can do,
such as an ailment, a defence or a critical hit, is an **effect**: one folder with one
`defineEffect`. An effect can change one step of a hit, answer the five fight events, and give its
fighter stat lines. Adding one never changes the loop, or a fight that doesn't use it.

Read this doc to build what the loop runs, or to add an effect, a skill or a stat later.
[Play a fight event by event](./engine.md) covers the loop, its clock and the order of the queue,
and its [build steps](./engine.md#build-steps) cover this doc too.

## Shape

```mermaid
flowchart LR
  U["a skill is used"] --> A["attempt: roll the damage"]
  A --> V["avoid, then intercept"]
  V --> C["critical"]
  C --> M["mitigate"]
  M --> D["defer"]
  D --> B["absorb: the barrier"]
  B --> L["life"]
  V -->|avoided| E["hit-finished"]
  L --> E
  T["an effect's hurt"] --> M
```

## Contracts

Every field is readonly in the code. The sketches leave the word out. All of it is in
`simulation/fight`.

### A skill and a hit

```ts
type DamageType = 'cold' | 'fire' | 'lightning' | 'mind' | 'physical' | 'poison' | 'void';
type Delivery = 'area' | 'direct' | 'projectile' | 'strike';
type Damage = Record<DamageType, number>; // whole thousandths of a point, and 0 for a type it lacks
type Pool = 'aether' | 'barrier' | 'life';
type FighterID = string; // 'avatar', or 'wave-0-enemy-2'

interface Skill {
  id: string; // 'weapon'
  hit: SkillHit | null; // null for a skill that hits nobody, such as a heal. An effect gives it its work
}
interface SkillHit {
  delivery: Delivery;
  type: DamageType;
  target: 'first-enemy'; // the living fighter of the other side that comes first
}

// fills at the fighter's speed, then uses one skill. Skills on one timer never overlap
interface Timer {
  skillIDs: ReadonlyArray<string>;
  pick: 'in-turn'; // in the list's order, then from the start again
}

interface Hit {
  id: number; // unique in the stage. An effect that must remember a hit keeps it under this
  by: FighterID;
  to: FighterID;
  skill: string;
  delivery: Delivery;
  type: DamageType; // the skill's. The damage may hold others too
  isCritical: boolean;
  damage: Damage; // as it left the attempt step, before any defence
}
```

### The steps of a hit

The steps follow the [damage model](../../game-design/attributes-damage-model.md#resolution-order),
and [defensive archetypes](../../game-design/defensive-archetypes.md) says which defence answers
which delivery. At each step the engine does its own work, and then lets the effects of one of the
two fighters change the damage left.

| Step         | The engine                                     | Whose effects  | For a `hurt` too |
| ------------ | ---------------------------------------------- | -------------- | ---------------- |
| `attempt`    | Rolls the damage, all of the skill's type      | The attacker's | No               |
| `avoid`      | Skips it for `area` and `direct`               | The target's   | No               |
| `intercept`  | Skips it for `area` and `direct`               | The target's   | No               |
| `critical`   | Nothing                                        | The attacker's | No               |
| `mitigate`   | Nothing                                        | The target's   | Yes              |
| `defer`      | Nothing                                        | The target's   | No               |
| `absorb`     | Once the effects are done, empties the barrier | The target's   | Yes              |
| Life         | Takes what the barrier didn't                  | Nobody's       | Yes              |
| Hit finished | Books `hit-finished`                           | Everyone hears | No               |

An effect that answers at `avoid` ends the hit there as `avoided`. One that answers at `intercept`
makes the end `intercepted`, even when damage is left. One that answers at `critical` makes the hit
critical. Every other hit ends as `landed`.

### An effect

```ts
// simulation/bleeding, in src/index.ts. A hit may open a wound that hurts every half second for four seconds
type Wound = { by: FighterID; tickMilli: number; ticksLeft: number };
const noWound: Wound = { by: '', tickMilli: 0, ticksLeft: 0 };

export const bleeding = defineEffect({
  id: 'bleeding',
  stats: ['bleeding/chance', 'bleeding/damage'],
  start: noWound,
  react: (wound, event, view) => {
    if (event.kind === 'woke') return tick(wound, view);
    if (event.kind !== 'hit-finished' || event.end === 'avoided') return null;
    if (event.hit.to !== view.self) return null;
    const { by } = event.hit;
    if (view.roll('open') >= view.readStat(by, 'bleeding/chance')) return null;
    const state = { by, tickMilli: view.readStat(by, 'bleeding/damage'), ticksLeft: 8 };
    // an open wound keeps the tick that is on its way. Fast hits would otherwise put it off for ever
    return wound.ticksLeft > 0 ? { state } : { state, wakeAfterUs: 500_000 };
  },
});

function tick(wound: Wound, view: FightView): Answer<Wound> {
  const { by, tickMilli } = wound;
  const state = { ...wound, ticksLeft: wound.ticksLeft - 1 };
  const moves = [
    { kind: 'hurt', to: view.self, by, type: 'physical', amountMilli: tickMilli, from: 'mitigate' },
  ] as const;
  return state.ticksLeft > 0 ? { state, moves, wakeAfterUs: 500_000 } : { state, moves };
}
```

```ts
declare function defineEffect<const ID extends string, State extends Json>(
  effect: EffectDefinition<ID, State>,
): FightEffect; // the engine alone opens one, so no effect reads another's state

interface EffectDefinition<ID extends string, State extends Json> {
  id: ID; // the folder's name
  stats: readonly [NameIn<ID>, ...NameIn<ID>[]]; // the stats that it reads and owns: `bleeding/…`
  // every fighter has a copy of its own. Name its type when it holds a list, a null or a yes or no
  start: State;
  react?: (state: State, event: FightEvent, view: FightView) => Answer<State> | null; // null changes nothing
  readLines?: (state: State) => ReadonlyArray<StatLine>; // what the state gives its own fighter
  step?: HitChange<State>;
}

type FightEvent =
  | { kind: 'died'; who: FighterID; by: FighterID }
  | {
      kind: 'hit-finished';
      hit: Hit;
      end: 'avoided' | 'intercepted' | 'landed';
      dealt: Damage; // what the barrier and life lost to it, so never more than they had
    }
  | { kind: 'skill-used'; by: FighterID; skill: string }
  | { kind: 'wave-started'; wave: number }
  | { kind: 'woke' }; // your own timer went off

interface Answer<State> {
  state: State;
  moves?: ReadonlyArray<FightMove>;
  // one timer for each effect on each fighter, at least 1 µs ahead. It replaces the one that waits.
  // Leave it out to keep that one
  wakeAfterUs?: number;
  figures?: ReadonlyArray<Figure>; // added to the stage's
}

type FightMove =
  // damage that isn't a hit. It sets off no hit-finished. Damage that a defence has met already, such as
  // a deferred part of a hit, starts from absorb
  | {
      kind: 'hurt';
      to: FighterID;
      by: FighterID;
      type: DamageType;
      amountMilli: number;
      from: 'absorb' | 'mitigate';
    }
  | { kind: 'recover'; to: FighterID; pool: Pool; amountMilli: number }; // up to the pool's maximum

interface FightView {
  self: FighterID;
  readStat: (who: FighterID, stat: StatName) => number; // anyone who was ever in this stage
  readPool: (who: FighterID, pool: Pool) => number;
  roll: (name: string) => number; // 0 to 999,999, to compare with a chance
}

// folder names, so that a wrong one fails the type check
type NameIn<Folder extends string> = `${Folder}/${string}`;
```

### Changing a step

```ts
// simulation/critical, in src/index.ts
step: {
  at: 'critical',
  change: (state, { by, left }, view) =>
    view.roll('critical') < view.readStat(by, 'critical/chance')
      ? { state, left: strengthen(left, view.readStat(by, 'critical/bonus')) }
      : null,
},
```

```ts
type HitStep = 'absorb' | 'attempt' | 'avoid' | 'critical' | 'defer' | 'intercept' | 'mitigate';

type HitChange<State> =
  | {
      at: 'absorb' | 'mitigate';
      change: (state: State, incoming: Incoming, view: FightView) => StepAnswer<State> | null;
    }
  | {
      at: 'attempt' | 'avoid' | 'critical' | 'defer' | 'intercept';
      change: (state: State, incoming: Incoming<Hit>, view: FightView) => StepAnswer<State> | null;
    };

interface Incoming<OfHit extends Hit | null = Hit | null> {
  by: FighterID;
  hit: OfHit; // null for a hurt
  left: Damage;
}
interface StepAnswer<State> {
  state: State;
  left: Damage; // ignored at avoid
  wakeAfterUs?: number; // as in Answer
}
```

### A stat line

```ts
interface StatLine {
  stat: StatName; // a line whose stat nobody reads any more does nothing, so an old item still loads
  how: 'flat' | 'increased' | 'more';
  amount: number; // may be below 0. In the stat's own unit for flat; per mille for the others
}
```

| Stat                                   | Unit                                                     | Lowest |
| -------------------------------------- | -------------------------------------------------------- | ------ |
| `fight/life`                           | Thousandths of a point: the most life it can have        | 1,000  |
| `fight/barrier`, `fight/aether`        | The same, for those pools                                | 0      |
| `fight/min-damage`, `fight/max-damage` | Thousandths of a point                                   | 0      |
| `fight/speed`                          | Millionths of a use a second, so 0.8 a second is 800,000 | 0      |
| A chance, in any effect                | Millionths, so 5% is 50,000                              | 0      |

These five names and the ones that effects list make up `StatName`, which
[a script writes](./walls.md#core-packages-and-feature-folders). Content uses the same units.

### An example fight

```ts
// simulation/bleeding, in src/examples.ts
export const examples: ReadonlyArray<ExampleFight> = [
  buildExampleFight({
    name: 'a wolf bleeds out before the last blow',
    avatar: [
      { stat: 'bleeding/chance', how: 'flat', amount: 1_000_000 },
      { stat: 'bleeding/damage', how: 'flat', amount: 1_400 },
    ],
    waves: [[{ kind: 'wolf', lines: [{ stat: 'fight/life', how: 'flat', amount: -10_000 }] }]],
  }),
];

type ExampleFight = { name: string; input: StageInput };
```

`buildExampleFight` adds the lines to plain fighters, each with 100 life and one physical strike of
10 damage a second. Here the wolf dies after 8 seconds, and after 9 without bleeding.
[The walls](./walls.md#checks) check that each example needs its effect and each of its stats.

## Constraints

**When an effect takes part:**

- An effect joins a stage once a line of any fighter there names one of its stats. Every fighter
  then gets a copy of its own, in its `start` state. Until then its code never runs, so a new effect
  can't change an old fight or slow it down.
- The effects of one fighter run in the order of their IDs. An effect in `simulation` that needs
  another order goes at another step.

**Fight events:**

- Each fight event reaches every effect of every fighter who still hears, one fighter at a time, in
  [the loop's order](./engine.md#constraints). `woke` reaches only the effect that asked.
- Every effect sees the fight as it stood before any of them answered. The new states then take
  effect, and after them the moves, in the same order.
- A `hurt` never sets off `hit-finished`, so two fighters that reflect each other's hits don't
  reflect the reflection. It can set off `died`.

**Steps and moves:**

- Only `attempt` may add a damage type that the hit didn't have. Damage never changes from one type
  to another on its way in.
- The barrier and then life take the damage type by type, in alphabetical order. That decides what
  `dealt` says when a hit is larger than both.
- An effect changes a fight only through its answers, and keeps what it needs later in its state.
- The engine throws on a move that names an unknown fighter, an amount or damage that isn't a whole
  number of at least 0, and a timer less than 1 µs ahead.

**Stats:**

- **This formula is a draft, which the owner hasn't confirmed.** That blocks no build step. A stat
  is `flat × (1,000 + the sum of increased) ÷ 1,000`, where `flat` is the sum of the flat lines.
  Then multiply it by `(1,000 + amount) ÷ 1,000` for each `more`. Round to a whole number after each
  multiplication. Take each `more` from the lowest to the highest, so the order in which a player
  gained them never matters.
- A stat stops at 1,000,000,000,000, which is a billion points. A factor, as `1,000 + …`, is kept
  between 0 and 1,000,000. Apply these limits after each step, the flat sum included.
- An amount is a whole number from -1,000,000,000,000 to 1,000,000,000,000. The engine refuses any
  other, so thousands of them add up exactly.
- Multiply as `floor(a ÷ 1,000) × factor + round((a mod 1,000) × factor ÷ 1,000)`. At those limits,
  every part is then a safe integer.
- When `fight/min-damage` is above `fight/max-damage`, both are the maximum.
- When a pool's maximum falls, the loop cuts whatever is above it as that entry of the queue
  finishes, whether or not anything reads the stat. When the maximum rises, the pool stays as it is.
- A stat is worked out at the first read after a line changed, and never at each event.

**Rolls:**

- Each roll has its own sequence, which follows
  [the format for a fight's rolls](./formats.md#formats). That format has an example. Fill in its
  five parts like this:

| Part       | In an effect                                                                | The engine's damage roll |
| ---------- | --------------------------------------------------------------------------- | ------------------------ |
| `sourceID` | The fighter whose copy rolls                                                | The attacker             |
| `skillID`  | The skill of the hit or of `skill-used`. `none` for every other event       | The skill                |
| `effectID` | The effect's ID                                                             | `hit`                    |
| `targetID` | The other fighter in the hit or the event, or itself when there is no other | The target               |
| `rollName` | The name given to `roll`                                                    | `damage`                 |

- No effect may have the ID `hit`, and no skill the ID `none`.
- The avatar's third swing at an enemy therefore has the same luck whatever came before it, and a
  new skill, effect or roll never moves the luck of another. An enemy's ID is its place in the wave,
  so an enemy put earlier in the content takes the luck of the enemy that stood there.
- A sequence begins from the first 16 bytes of an HMAC, which are the starting state of today's RNG.
  A roll always draws, even when its two ends are equal.

## What later mechanics add

The first version has every row marked "Nothing". The others each need a small change to the core,
in [a pull request of its own](./architecture.md#when-something-is-missing), when a skill, an enemy
or an item first needs it.

| Mechanic                                      | What it adds to the core                                                                                                 |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Evasion, dodge, block, deflect                | Nothing. Each is an effect at `avoid` or `intercept`. The two that share a pool of charges are one effect                |
| Critical hits, armour, resistances, buffer    | Nothing. Each is an effect at its own step                                                                               |
| Damage of a second type                       | Nothing. An effect at `attempt` adds it, so the target's defences meet it                                                |
| A barrier that recharges                      | Nothing. An effect restarts its timer at each hit, then moves `recover`                                                  |
| A slow, a stun or a buff                      | Nothing. Its state gives lines, and its timer ends them. A stun takes `fight/speed` to 0                                 |
| Leech, reflected damage, a skill that heals   | Nothing. Each answers `hit-finished` or `skill-used`                                                                     |
| Ailments that refresh or stack                | Nothing. The state holds a list                                                                                          |
| Hitting several enemies                       | A `target`, `every-enemy`. Each enemy gets a hit and rolls of its own                                                    |
| Auras, and a hit that jumps to a second enemy | `listFighters()` on `FightView`: the living ones, each with its side                                                     |
| Several skills with numbers of their own      | `lines` on `Skill`, which `readStat` counts for its user while that skill's hit is played                                |
| Skills that cost aether                       | A cost on `Skill`, and whether it is skipped or used weaker when the pool is short                                       |
| Several skills at once, or on cooldowns       | More timers on one fighter need nothing. A cooldown is another `pick`                                                    |
| A skill that triggers another                 | A move, `use-skill`. The other skill is on no timer                                                                      |
| Minions                                       | A move, `join`, and a target rule for the enemies that attack them. A minion pays no XP and no drop                      |
| "20% more to bleeding enemies"                | `readTraits(state)` on an effect, such as `bleeding/open`, and `hasTrait(who, trait)` on `FightView`. No state is shared |

## Tests

- **An effect that nobody uses changes nothing:** add one to the list, and every example gives the
  same steps, outcome and count of work.
- **Each step:** a hit of each delivery meets a sample defence at each step. Every row of the notes'
  table of defences and deliveries holds, and a `hurt` meets only `mitigate` and `absorb`.
- **An avoided hit opens no wound,** and ten hits a second don't stop a wound from ticking.
- **Two fighters that reflect all damage** each lose what the other's hits dealt, once.
- **A pool above a lower maximum:** life is 100, and the maximum drops to 60 and returns to 100.
  Life is 60, with a snapshot in between and without one.
- **The example of a fight's roll** in [the exact formats](./formats.md#examples).
- **Each limit of the formula,** with the largest values allowed, against exact integers.

## Decisions

- **The owner designs skills, enemies, classes and items.** This design makes the place for them,
  and invents none.
- **A hit follows the damage model's order,** and damage over time isn't a hit.

## Designer's calls and assumptions

- **Each roll has its own sequence, and both fighters are part of its name.** One change then moves
  one thing, so two versions of a build can be compared with the same luck.
- **Timers are separate from skills,** so two skills on one timer never swing at once, and a
  triggered skill never starts by itself.
- **The engine holds the three pools,** and not the effect that fills one, because many effects take
  from a pool or fill it.
- **Chances are in millionths,** so 1% more on a chance of 5% counts.
- **An avoided hit still sends `hit-finished`,** because an effect may answer a dodge. Each effect
  that follows a hit has to look at `end`.

## Builder decides

- How stats are stored, and how the engine keeps each effect's state typed without an assertion.
