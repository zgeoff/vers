# Play a fight event by event

The engine jumps from one event to the next, such as a swing or a wound that hurts. It counts time
in whole microseconds, and life and damage in thousandths of a point, so a small gain always counts.

Read this doc to build the engine in `simulation/fight`. It covers the loop and the stage around it,
and holds the build steps for both engine docs. [Hits, effects and stats](./engine-effects.md)
covers what the loop runs. [The avatar's rules](./avatar-rules.md) call the engine through the
stage.

## Shape

```mermaid
flowchart LR
  I["StageInput"] --> F["fighters: stat lines and skills"]
  F --> Q["queue"]
  Q -->|earliest first| L["loop"]
  L -->|a skill is used| H["hit"]
  L -->|a fight event, or a timer that woke| E["effects answer"]
  H -->|book what happened| Q
  E -->|book a timer| Q
  L --> D["deaths, waves, end"]
  D --> S["steps, outcome, snapshot"]
```

## Contracts

Every field is readonly in the code. The sketches leave the word out. A name that ends in `Milli`
counts thousandths of a point, so 220 life is 220,000.

### The stage

```ts
// simulation/fight. The rules file gives it every effect, so its own createStage takes the input alone
const stage = createStage(effects, input);
stage.advance(60_000); // → [{ atMs: 21_250, result: 'c07e…' }, …], the steps since the last call
stage.readOutcome(); // → { end: 'won', cause: null, atMs: 55_000, total: { xp: 170, drops: [{ enemy: 'wolf', count: 14 }], … }, … }
stage.readSnapshot(); // → { atMs: 55_000, wave: 3, waves: 4, enemiesLeft: 0, fighters: […], … }
```

```ts
// simulation/fight
type CreateStage = (
  effects: ReadonlyArray<FightEffect>, // the order of the list never matters
  input: StageInput,
  options?: StageOptions, // for the workshop and tests, as below
) => Stage;

interface Stage {
  // plays every event up to and including this time since the stage's start. An earlier time than the
  // last does nothing
  advance: (untilMs: number) => ReadonlyArray<{ atMs: number; result: string }>;
  readOutcome: () => StageOutcome;
  readSnapshot: () => StageSnapshot; // for the screen alone. No rule reads it and no hash covers it
}

interface StageInput {
  // 1 to 8, in order. The first is 'avatar-0'. Every stage that the avatar's rules build has one
  avatars: ReadonlyArray<{ build: Build; condition: StageCondition }>;
  encounter: EncounterDefinition;
  seed: string; // the fight's, as 32 hex characters
  maximumMs: number; // the stage ends here as a defeat. At most 7,200,000
}

interface FighterSetup {
  level: number;
  lines: ReadonlyArray<StatLine>; // everything that makes it strong: its level, gear and passives
  skills: ReadonlyArray<Skill>; // 1 to 20, used in turn, then from the start again
}
type Build = FighterSetup; // an avatar's
interface EnemySetup extends FighterSetup {
  kind: string; // the enemy's ID in content, such as 'wolf'. A figure and a drop name it
  xp: number; // whole points, paid at its death
}
interface EncounterDefinition {
  waves: ReadonlyArray<ReadonlyArray<EnemySetup>>; // 1 to 999 waves, each with 1 enemy or more
}
interface StageCondition {
  lifeMilli: number; // from 1 to the build's 'fight/life'
}

interface StageOutcome {
  end: 'defeated' | 'running' | 'won';
  cause: 'death' | 'event-limit' | 'time-limit' | null; // of a defeat
  atMs: number; // when it ended, or the time it was asked to play to
  total: StageTally;
  atLastWave: StageTally; // as it stood when a wave was last cleared, for leaving; zeros before that
}
interface StageTally {
  xp: number; // from kills alone; the avatar's rules add the rest
  // the enemies of cleared waves, by kind and sorted by it. The drops design rolls what each one gives
  drops: ReadonlyArray<{ enemy: string; count: number }>;
  // added up for each name and subject, and sorted by both. The engine counts 'fight/kills', by kind
  figures: ReadonlyArray<Figure>;
}
```

`StatLine` and `Skill` are in [the other engine doc](./engine-effects.md#contracts), and `Figure` is
an element of the play report's `figures` on
[the page](./architecture.md#reports-and-the-five-fight-events).

### The snapshot

```ts
// simulation/fight
interface StageSnapshot {
  atMs: number;
  wave: number; // the current one, from 0. After a win, the last one
  waves: number;
  enemiesLeft: number; // living, in this wave and the later ones
  fighters: ReadonlyArray<FighterSnapshot>; // the avatars, then this wave's enemies, each in order
  total: StageTally;
}
interface FighterSnapshot {
  id: FighterID; // 'avatar-0', or 'wave-0-enemy-2'
  kind: string; // 'avatar', or the enemy's
  level: number;
  lifeMilli: number;
  maxLifeMilli: number;
  next: {
    skillID: string; // the one that it uses next
    progressPerMille: number; // of its attack time, rounded down
    readyAtMs: number | null; // null when the fighter is dead, and once the stage is over
  };
  // those whose state isn't the one they start with. None for a dead fighter
  effects: ReadonlyArray<{ id: string; wakesAtMs: number | null }>;
}
```

### Watching a fight

[The workshop](./workshop.md) explains a fight from the moments that the engine tells it, and tests
read them too. No game code listens.

```ts
// simulation/fight
interface StageOptions {
  onMoment?: (moment: FightMoment) => void;
}

type FightMoment = { atUs: number } & (
  | { kind: 'wave-began' | 'wave-cleared'; wave: number }
  | { kind: 'skill-used'; by: FighterID; skill: string }
  | { kind: 'hit-finished'; hit: Hit; lost: LifeLoss }
  | { kind: 'hurt'; by: FighterID; to: FighterID; effect: string; lost: LifeLoss }
  | { kind: 'died'; who: FighterID; by: FighterID }
);
interface LifeLoss {
  lostMilli: number;
  leftMilli: number;
}
```

## Constraints

**The clock:**

- Time is a whole number of microseconds since the stage opened. A stage is at most 7,200,000,000 µs
  long, so never use a bitwise operator on a time: those keep 32 bits.
- Milliseconds appear only at the stage's edge. The time of a step, an end or a snapshot is rounded
  up. Asking for a step's `atMs` therefore always plays that step, and two steps can share one
  `atMs`.

**Attacks:**

- A fighter uses its skills in turn. Each use falls `attackMs` after the use before it, or after the
  wave began.
- An attack time never changes during a stage. An effect that slows a fighter
  [comes later](./engine-effects.md#where-later-mechanics-fit).

**The order of the queue.** It runs by time. At the same microsecond:

1. effects' own timers wake first;
2. then fight events reach the effects;
3. then fighters use the skills that are due;
4. the stage's longest time comes last, once the fight events set off at that moment are answered.

Within the first and the third, the avatars' side goes before the enemies'. On each side, the one
booked first runs first. Within the second, fight events go in the order that they happened, and the
moves of one answer happen in their order.

- A wound that hurts at the moment of a swing hurts first, whichever was booked first.
- A [fight event](./engine-effects.md#an-effect) reaches the effects 1 µs after it happened, and
  never later than the stage's longest time. Two effects that set each other off therefore take
  turns, and the event limit counts every turn.
- A last blow at the longest time therefore wins, unless what it sets off kills the last avatar. The
  clock never passes that time, and a timer booked for later never wakes.
- When a use is due, the loop books the next one first, and then plays this one.
- When several uses are booked at once, take the avatars first and then the enemies, each in order.
- An entry finishes before the next one begins. After it, the loop looks for the end of the wave or
  the stage.

**The end of a wave or a stage:**

- The loop looks for either one only while no fight event waits to reach the effects. An enemy that
  explodes as it dies can therefore still kill an avatar, and the last death still reaches the
  effects that count it.
- The stage is a defeat when every avatar is dead. When the last enemy is dead by then too, the wave
  isn't cleared, and that enemy's XP counts.
- The next wave begins at the microsecond that the last one was cleared. Every living fighter starts
  again from its first skill, with its whole attack time to wait. Each avatar keeps its life, and
  its effects keep their state and their own timers.
- An enemy's life is full when it joins. An avatar's comes from its `condition`.

**The dead:**

- A dead fighter uses no skill. Its own effects no longer wake, and `hurt` does nothing to it.
- Its effects still hear what happened up to its death, and its own `died` last.
- What it did to others goes on. A wound outlives the enemy that opened it, into the next wave.
- A skill isn't used when no living fighter is left to hit.

**Points and thousandths:**

- Every number in a stage is whole. Each [stat](./engine-effects.md#constraints) has a unit. XP
  stays in whole points, because players are paid in them.
- Only the screen rounds to whole points. It rounds life up, so a living fighter never shows 0, and
  damage to the nearest point.

**Steps, stopping and carrying on:**

- A stage records a step at each cleared wave and one at its end. A win has both at the same `atMs`.
  The wave's step comes first, with `running` as its `end`, and the last step's `end` is `won`.
- A step's `result` is a hash of [the stage's state](./formats.md#formats). Its `rng` is the XOR of
  the present states of every [sequence of rolls](./engine-effects.md#constraints) that has begun,
  as 32 hex characters, and 32 zeros before any. The order in which they began doesn't matter.
- The steps and the outcome stay the same however the calls to `advance` are cut, and whether or not
  anyone reads a snapshot or listens. `advance` returns at once, and never waits.
- No engine state is ever saved. After a restart, a device or the replay service makes the stage
  again and plays it from its start.

**The listener:**

- It gets plain data, in the fight's order, and can't reach the fight. When it throws, the error
  reaches whoever called `advance`. With no listener, the engine builds no moment.
- The loop alone tells it, so an effect needs no code for it.
- The rules file's `createStage` takes no listener, and neither the device nor the replay service
  listens.

**The limits:**

- A stage plays at most 1,000,000 entries of the queue, the dropped and the replaced ones included,
  and calls effects at most 10,000,000 times. The entry that reaches either limit plays, and a win
  or a death on it stands. Otherwise the stage ends there as a defeat, with `event-limit` as its
  cause.
- One use takes three entries: itself, `skill-used` and `hit-finished`. At the shortest attack time,
  25 ms, that is 864,000 in the longest stage, so no fighter reaches the first limit alone. When you
  lower that limit, raise the shortest attack time too.
- Every defeat pays the same, whatever its `cause`. After `event-limit` or `time-limit`, the screen
  says that the fight ran too long and was stopped. The content check fails on both, and names the
  cause.

**Faults:**

- `createStage` throws on a value outside the ranges above, and on what
  [the other doc](./engine-effects.md#constraints) refuses in a fighter. The content check then
  stops the publish.
- When an effect asks for something that is refused, the engine throws. The replay service then
  gives no verdict, and [the game tries again before it tells an agent](./proving.md#constraints).

**The package:**

- The loop names no effect. The engine draws from its own sequences alone, and never reads a clock.
- `simulation/fight` imports nothing from the avatar's rules, which import it.

## Tests

- **Cutting the calls:** one call to the end, a call for each millisecond, and random cuts with
  snapshots at random moments give the same steps and outcome. Use fights where every sample effect
  runs.
- **Listening changes nothing:** the same fights give the same steps, outcome and count of work with
  a listener and without. The avatar's life at the start, less what the moments say it lost, is its
  life at the end.
- **Exact attack times:** a skill of 1,700 ms and one of 900 ms, in turn, are used 2,769 times each
  in 2 hours.
- **Two avatars against one wolf:** the wolf hits `avatar-0` until it dies, and then `avatar-1`. The
  stage goes on until both are dead, and its state holds both lives. The avatar's rules never build
  such a stage.
- **Every rule under "The order of the queue", "The end of a wave or a stage" and "The dead",** each
  with entries that fall on the same microsecond. Include an enemy whose dying blast kills the
  avatar, and a wound that kills at the microsecond that a swing is due.
- **The longest time:** a last blow at that microsecond wins, and the same blow loses when the dying
  enemy's blast kills the avatar. Both end at `maximumMs`. A cleared wave with another to come ends
  as `time-limit`.
- **The limits:** one fighter at the shortest attack time reaches the longest time, and two reach
  the event limit.
- **The count of work:** the engine counts its entries, its calls to effects and the sequences it
  began. A test records the three counts for the heaviest fight in the content and for one where
  every sample effect runs. It fails on any change until the author records them again.
- [The shared chains](./rules-versions.md#what-the-shared-chains-prove) run in every place that the
  engine does.

## Build steps

1. **Add the loop:** the clock, the queue, skills, hits, the five fight events, waves, the end,
   steps, the outcome and the snapshot. Play one avatar and one wolf with no effects.
2. **Add effects:** `defineEffect`, named rolls, the limits, the listener and the count of work. Add
   `bleeding` in a folder of its own, with its example. Keep the sample effects of the tests in the
   tests.
   - The step ends when a fight cut at random moments ends the same, and the bleeding example ends
     differently without bleeding.
   - Keep both limits based on the [Fly measurements](#fight-times-on-fly).
3. **Go on to [the rules file](./rules-versions.md#build-steps),** which gives the engine its list
   of effects.

## Decisions

- **The engine moves from event to event, on whole-number time,** with no hidden breakpoints.
- **At the same moment, the avatars' side goes before the enemies'.**
- **Fight events are few, and the owner clears each new one.**

## Designer's calls and assumptions

- **Effects' timers wake before anything else at the same microsecond.** Otherwise a wound that
  kills as a swing lands would count or not depending on which was booked first.
- **The stage's end waits for the fight events that the last blow set off.** They take 1 µs each, so
  no player sees the wait.
- **An attack takes 25 ms or more.** A shorter one needs a higher event limit, and so a slower check
  of each fight.
- **A stage takes a list of avatars from the start,** though each stage has one. Every recorded
  fight and hash would change if the list came later.
- **Two limits, because a stage's cost has two parts.** Each fight event is offered to every effect
  on every fighter, so a build with 40 effects costs far more for each entry than a plain one.
- **The shape was tried.** An engine with more in it, such as steps of a hit and changing speeds,
  played with ten effects: 500 fights cut at random moments, with a listener and with the effects
  listed in another order, ended the same as when one call played them. That trial used stand-in
  rolls and omitted snapshots.

### Fight times on Fly

On the planned replay Machine size, both benchmark medians met the
[seven-second budget](./proving.md#designers-calls-and-assumptions).

| Limit reached           | Effects | Median     | Interquartile range |
| ----------------------- | ------- | ---------- | ------------------- |
| 1,000,000 queue entries | 0       | 121.436 ms | 8.635 ms            |
| 10,000,000 effect calls | 40      | 97.914 ms  | 5.963 ms            |

On 2026-12-28 UTC, Bun 1.5.0 ran the bundled JavaScript benchmarks from `42f2059e` on an otherwise
idle Fly Machine in Sydney (`syd`) with one shared CPU and 256 MiB of memory. Each benchmark ran 5
warmups, then 20 timed runs, one at a time. The rig timed the whole `runLimit` callback. It sets up
the effects and loop, advances the stage and checks the outcome and work count. The timings exclude
process startup and service handlers.

Separate runs counted the work and confirmed that both stages ended with `event-limit`. The first
made no effect calls. The second processed 187,500 queue entries.

## Accepted risks

- **An unusual build can reach a limit and lose a fight that it was winning.** The screen says why.
  Raising a limit takes one changed number and a new version.

## Builder decides

- The queue's structure and the file layout. A replaced entry stays in the queue until its time,
  because the event limit counts it.

## Out of scope

- What an avatar's effects and life carry from one stage of a run to the next. Longer runs add it to
  `StageCondition`.
- Hit numbers on screen. They need a listener in the rules file's functions, and a way from the
  device's loop to the page.
