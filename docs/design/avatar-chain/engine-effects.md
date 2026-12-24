# Skills, effects and rolls in a fight

What a skill does is data, and each kind of effect is one file. To add a kind, write that file and
name it in a table. When the kind needs something that no effect could do before, add a call to
`Fight`. Neither changes the loop, or a fight that doesn't use the new kind.

Read this doc to build what the loop runs, or to add a skill, an effect or a stat later.
[Play a fight event by event](./engine.md) covers the loop, its clock and the order of events, and
its [build steps](./engine.md#build-steps) cover this doc too.

## Contracts

### A fighter

```ts
// @vers/idle-core. The avatar and the enemies share this shape. It is plain data

interface Fighter {
  readonly id: string;
  readonly side: 'avatar' | 'enemy';
  readonly name: string | null;
  readonly level: number;
  readonly xp: number; // paid at its death; 0 for the avatar
  readonly lifeMilli: number;
  readonly base: Readonly<Record<StatID, number>>;
  readonly modifiers: ReadonlyArray<ActiveModifiers>; // none when a fight begins, until gear exists
  readonly skills: ReadonlyArray<Skill>;
  readonly timers: ReadonlyArray<Timer>;
  readonly reactions: ReadonlyArray<Reaction>; // none in today's content
}

interface Skill {
  readonly id: string; // 'weapon' for the avatar's, and 'attack' for an enemy's
  readonly target: 'first-enemy'; // the living fighter of the other side that comes first
  readonly effects: ReadonlyArray<Effect>; // all of them on one target, then all on the next
}

// fills at the fighter's speed, then uses one skill. Skills on one timer never overlap
interface Timer {
  readonly skillIDs: ReadonlyArray<string>; // today, the one skill
  readonly pick: 'in-turn'; // how it picks the next: in the list's order, then from the start again
}

// a union, with one member for each kind
type Effect = { readonly kind: 'damage'; readonly id: string }; // unique in its skill, such as 'hit'

// runs an effect when something happens to the fighter that has it
interface Reaction {
  readonly on: Moment['on'];
  readonly effect: Effect;
}

type Moment =
  | { readonly on: 'died' } // once for each living fighter
  | { readonly on: 'hit'; readonly lostMilli: number; readonly byKind: string } // on whoever hit it
  | { readonly on: 'met' }; // once for each fighter that it meets, when either of them joins the fight

// speed is in millionths of a use a second, so 0.8 a second is 800,000
type StatID = 'maxDamageMilli' | 'maxLifeMilli' | 'minDamageMilli' | 'speedPerMillion';

interface Modifier {
  readonly stat: StatID;
  readonly operation: 'flat' | 'increased' | 'more';
  // may be below 0. In the stat's own unit for flat; per mille for the others, so 200 is 20%
  readonly value: number;
  readonly source: string; // for the person who asks why a stat has its value
}

interface ActiveModifiers {
  readonly key: string; // adding the same key again replaces these
  readonly modifiers: ReadonlyArray<Modifier>;
  readonly endsAtUs: number | null;
}
```

### One effect

```ts
// @vers/idle-core: one file for each kind, and one table that must name them all

interface EffectRule<Kind extends Effect, Note = never> {
  // when the skill is used, once for each target
  readonly apply?: (fight: Fight<Note>, effect: Kind, on: Pair) => void;
  // when an event that this effect booked arrives
  readonly resume?: (fight: Fight<Note>, effect: Kind, on: Pair, note: Note) => void;
  // when a reaction runs it. The source is the fighter that reacts
  readonly react?: (fight: Fight<Note>, effect: Kind, on: Pair, moment: Moment) => void;
}

type Pair = { readonly sourceID: string; readonly targetID: string };

// all that an effect can see or change
interface Fight<Note> {
  readonly atUs: number;
  readonly readStat: (stat: StatID, fighterID?: string) => number; // the source's by default
  readonly readLife: (fighterID: string) => number;
  readonly rollInt: (rollName: string, min: number, max: number) => number; // both ends included
  readonly applyDamage: (fighterID: string, amountMilli: number) => number; // the life it lost
  readonly addModifiers: (fighterID: string, active: ActiveModifiers) => void;
  readonly bookEffect: (inUs: number, note: Note) => void; // on the same target
}
```

`damage` rolls between the source's two damage stats and applies the result. Damage over time is as
short. This poison does 4 damage a second for 5 seconds:

```ts
const venom = { kind: 'poison', id: 'venom', tickMilli: 4_000, everyUs: 1_000_000, ticks: 5 };

const poison: EffectRule<PoisonEffect, { readonly ticksLeft: number }> = {
  apply: (fight, effect) => {
    fight.bookEffect(effect.everyUs, { ticksLeft: effect.ticks });
  },
  resume: (fight, effect, on, note) => {
    fight.applyDamage(on.targetID, effect.tickMilli);

    if (note.ticksLeft > 1) {
      fight.bookEffect(effect.everyUs, { ticksLeft: note.ticksLeft - 1 });
    }
  },
};
```

A target rule and a way to pick are two more tables, with one file for each kind. A target rule
takes the source and the fighters, and returns the targets in order. The loop asks it once for each
use. A pick takes the timer, the time and when each of its skills was last used, and returns the
next skill.

## Constraints

**Skills and timers:**

- A timer picks its next skill when it begins to fill, so the screen can show what is coming. It
  keeps its place in the turn when a new wave begins.
- A skill on no timer is used only when an effect asks for it.

**Reactions:**

- Each reaction is an event of its own, 1 µs after the moment it reacts to, on its own fighter's
  side. Two fighters that reflect each other's damage therefore take turns, and the event limit
  counts every turn.
- A reaction still runs when its own fighter has died, and is dropped when its target has.
- When one moment sets off several reactions of a fighter, book them in the order of its list. For
  `died`, book all of them for one living fighter, and then for the next.
- `hit` covers every loss of life through `applyDamage`, the killing one included. A hit that takes
  no life makes no reaction, and neither does life cut by a lower maximum.
- When a wave begins, each of its enemies meets every living fighter. Go through the fighters in
  [the loop's order](./engine.md#constraints), and for each, the others in the same order.

**Effects:**

- `applyDamage` and `addModifiers` [report what they did](./engine.md#the-report-of-a-fight), when
  someone asked. A call added to `Fight` that changes a fighter reports it too.
- An effect changes a fight only through `Fight`. It keeps no state of its own between calls: what
  it needs later goes in the note.
- `applyDamage` and `addModifiers` do nothing to a dead fighter.
- `Fight` throws on an unknown fighter, an event booked less than 1 µs ahead, a modifier that ends
  now or earlier, and damage that isn't a whole number of at least 0.

**Stats:**

- **This formula is a draft, which the owner hasn't confirmed.** That blocks no build step. A stat
  is `(base + flat) × (1,000 + the sum of increased) ÷ 1,000`, and then times
  `(1,000 + value) ÷ 1,000` for each `more`. Round to a whole number after each multiplication. Take
  each `more` from the lowest value to the highest, so the order that a player gained them in never
  matters.
- A stat stops at 1,000,000,000,000, which is a billion points. Its lowest is 0, and 1,000 for
  `maxLifeMilli`. A factor, as `1,000 + …`, is kept between 0 and 1,000,000. Apply these limits
  after each step, the flat sum included.
- A modifier's value is a whole number from -1,000,000,000,000 to 1,000,000,000,000. The engine
  refuses any other, so thousands of them add up exactly.
- Multiply as `floor(a ÷ 1,000) × factor + round((a mod 1,000) × factor ÷ 1,000)`. At those limits,
  every part is then a safe integer.
- When `minDamageMilli` is above `maxDamageMilli`, both are the maximum.
- When `maxLifeMilli` falls, life above it is cut as that event finishes, whether or not anything
  reads the stat. When it rises, life stays.
- A stat is worked out at the first read after something it depends on changed, and never at each
  event. Every such change goes through `Fight` or a modifier's end, which marks the fighter. After
  each event, the loop reads the speed and the maximum life of the marked fighters. Today only
  modifiers mark one. The first condition on a modifier, such as "below half life", makes
  `applyDamage` mark it too.

**Rolls:**

- Each roll has its own sequence, named by the source, the skill, the effect, the target and the
  roll. The avatar's third swing at an enemy has the same luck whatever came before it, and a skill
  that hits several enemies has separate luck for each.
- A new skill, effect or roll never moves the luck of another. Neither does an enemy added at the
  end of a wave. An enemy's ID is its place in the wave, so one put earlier in the content takes the
  luck of the one that stood there.
- A sequence begins from the first 16 bytes of an HMAC, by
  [the format for a fight's rolls](./formats.md#formats), which has an example. Those bytes are the
  starting state of today's RNG.
- In a reaction, `reaction` takes the place of the skill's ID, so no skill can have that ID. An
  effect's ID is unique among its fighter's reactions.
- A roll always draws, even when its two ends are equal.

## Proof that new mechanics fit

Each mechanic adds what its row says. Build none of them until a skill, an enemy or an item needs
it.

| Mechanic                       | What it adds                                                                                                                                                                         |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A buff, a slow or a stun       | An effect that calls `addModifiers`. A stun takes the speed to 0, and the swing waits                                                                                                |
| Hitting several enemies        | A target rule, `every-enemy`                                                                                                                                                         |
| Critical hits                  | Two stats, and a second roll in the damage effect. The damage roll's luck stays the same                                                                                             |
| Armour or resistance           | A stat, and a line in the damage effect                                                                                                                                              |
| "20% more below half life"     | A condition on `Modifier`, from a closed list, and the change that marks its fighter. Later uses are data                                                                            |
| Gear and passives              | `Build` gains `modifiers` and `skills`, and the avatar's rules fill them                                                                                                             |
| Leech                          | The call `heal(fighterID, amountMilli)`, up to the maximum life. `applyDamage` already returns the life lost                                                                         |
| Ailments that refresh or stack | A key on `bookEffect`, with the calls `readBooked(key)` and `changeBooked(key, note)`. A key belongs to one target and one kind. Changing the note leaves the next tick where it was |
| A skill that triggers another  | The call `bookUse(inUs, skillID)`. The other skill is on no timer                                                                                                                    |
| Several skills, one at a time  | More skills on one timer. For cooldowns, a pick such as `first-off-cooldown`                                                                                                         |
| Minions                        | The call `addFighter(key, fighter)`, which does nothing while that key's fighter lives. The minion pays no XP and no drop, and its ID counts up, as in `avatar-wolf-3`               |
| Reflected damage               | An effect with `react`, on `hit`                                                                                                                                                     |
| Auras                          | An effect with `react` that calls `addModifiers` on `met`, and one on `died` that replaces that key with no modifiers                                                                |

A trial added the last seven together. In 3,000 fights that use none of them, every step, roll and
event count stayed the same. The trial then played each one in 200 fights that use it, and all of
them at once, with the calls cut at random and snapshots between. Every fight ended the same as when
one call played it.

The order in which enemies pick a target matters once there are minions: `first-enemy` always takes
the avatar. Give an enemy that should attack minions a target rule of its own.

## Tests

- **New kinds leave old ones alone:** the test adds poison, a timed slow, `every-enemy`, and a
  reaction for each moment to the tables. The corpus fights that don't use them give the same bytes.
- **Two fighters that reflect all damage** take turns 1 µs apart until one dies. With more life than
  the event limit allows for, the stage ends with `event-limit`.
- **Life above a lower maximum:** life is 100, and the maximum drops to 60 and returns to 100. Life
  is 60, with a snapshot in between and without one.
- **The example of a fight's roll** in [the exact formats](./formats.md#formats).
- **Each limit of the formula,** with the largest values allowed, against exact integers.

## Decisions

- **The owner designs skills, enemies, classes and items.** This design makes the place for them,
  and invents none.

## Designer's calls and assumptions

- **Each roll has its own sequence, and the target is part of its name.** One change then moves one
  thing, so two versions of a build can be compared with the same luck. Adding the target later
  would change every roll. Naming the target costs about half a millisecond in the heaviest fight,
  which begins 72 sequences in place of 37. Turned down: one shared sequence, where one more roll
  changes every roll after it.
- **Timers are separate from skills.** With a timer inside each skill, two skills on one fighter
  would swing at once, and a triggered skill would also start by itself.
- **Reactions are in the first version, with nothing using them.** The loop alone knows when a
  fighter is hit, dies or joins. Turned down: code for each inside `applyDamage`, where two fighters
  that reflect would call each other for ever inside one event.

## Builder decides

- How stats are stored, and how the tables avoid a type assertion.
