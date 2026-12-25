# Play a fight event by event

The engine jumps from one event to the next, such as a swing or the end of a buff. It counts time in
whole microseconds, and life and damage in thousandths of a point, so a gain of 1% always counts for
1%.

Read this doc to build the engine in `simulation/fight`. It covers the loop and the stage around it,
and holds the build steps for both engine docs. [Hits, effects and stats](./engine-effects.md)
covers what the loop runs. [The avatar's rules](./avatar-rules.md) call the engine through the
stage.

## Shape

```mermaid
flowchart LR
  I["StageInput"] --> F["fighters: stat lines, skills, timers"]
  F --> Q["queue"]
  Q -->|earliest first| L["loop"]
  L -->|a skill is used| H["hit, step by step"]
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
stage.readOutcome(); // → { end: 'won', cause: null, atMs: 55_000, total: { xp: 170, drops: 14, … }, … }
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
  build: Build;
  encounter: EncounterDefinition;
  seed: string; // the fight's, as 32 hex characters
  condition: StageCondition;
  maximumMs: number; // the stage ends here as a defeat. At most 7,200,000
}

interface FighterSetup {
  level: number;
  lines: ReadonlyArray<StatLine>; // everything that makes it strong: its level, gear and passives
  skills: ReadonlyArray<Skill>;
  timers: ReadonlyArray<Timer>;
}
type Build = FighterSetup; // the avatar's
interface EnemySetup extends FighterSetup {
  kind: string; // the enemy's ID in content, such as 'wolf'. A figure names it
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
  drops: number; // one for each enemy of a cleared wave, numbered from 0 across the stage
  // added up for each name and subject, and sorted by both. The engine counts 'fight/kills', by kind
  figures: ReadonlyArray<Figure>;
}
```

`StatLine`, `Skill` and `Timer` are in [the other engine doc](./engine-effects.md#contracts), and
`Figure` is an element of the play report's `figures` on
[the page](./architecture.md#reports-and-the-five-fight-events).

### The snapshot

```ts
// simulation/fight
interface StageSnapshot {
  atMs: number;
  wave: number; // the current one, from 0. After a win, the last one
  waves: number;
  enemiesLeft: number; // living, in this wave and the later ones
  fighters: ReadonlyArray<FighterSnapshot>; // the avatar, then this wave's enemies in order
  total: StageTally;
}
interface FighterSnapshot {
  id: FighterID; // 'avatar', or 'wave-0-enemy-2'
  kind: string; // 'avatar', or the enemy's
  level: number;
  pools: Record<Pool, { milli: number; maxMilli: number }>; // a pool with a maximum of 0 isn't there
  minDamageMilli: number;
  maxDamageMilli: number;
  timers: ReadonlyArray<{
    skillID: string; // the one that it uses next
    progressPerMille: number; // rounded down
    // null at speed 0, when the fighter is dead, and once the stage is over
    readyAtMs: number | null;
  }>;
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
  | {
      kind: 'hit-finished';
      hit: Hit;
      end: 'avoided' | 'intercepted' | 'landed';
      // each effect that changed the hit, in order, with the damage it left
      changes: ReadonlyArray<{ step: HitStep; effect: string; left: Damage }>;
      lost: PoolLoss;
    }
  | { kind: 'hurt'; by: FighterID; to: FighterID; effect: string; type: DamageType; lost: PoolLoss }
  | { kind: 'recovered'; to: FighterID; effect: string; pool: Pool; gainedMilli: number }
  // the lines that an effect now gives its fighter. None once they end
  | { kind: 'lines-changed'; fighter: FighterID; effect: string; lines: ReadonlyArray<StatLine> }
  | { kind: 'pool-cut'; fighter: FighterID; pool: Pool; leftMilli: number } // by a lower maximum
  | { kind: 'died'; who: FighterID; by: FighterID }
);
interface PoolLoss {
  barrierMilli: number;
  lifeMilli: number;
  lifeLeftMilli: number;
}
```

## Constraints

**The clock:**

- Time is a whole number of microseconds since the stage opened. A stage is at most 7,200,000,000 µs
  long, so never use a bitwise operator on a time: those keep 32 bits.
- Milliseconds appear only at the stage's edge. The time of a step, an end or a snapshot is rounded
  up. Asking for a step's `atMs` therefore always plays that step, and two steps can share one
  `atMs`.

**Speed:**

- A [timer](./engine-effects.md#a-skill-and-a-hit) fills, then uses a skill. A use needs
  1,000,000,000,000 units of progress, and each microsecond adds the fighter's `fight/speed`. The
  use falls at the first microsecond with enough progress, which is `ceil(units left ÷ speed)`
  ahead. Any progress left over goes to the next use. Nothing is ever rounded away.
- When the speed changes, the loop adds the progress made up to that microsecond at the old speed,
  and books the use again at the new one.
- At speed 0, the loop books nothing and the progress waits, even when the timer is full. A full
  timer lands its use at the microsecond that the speed returns.
- The loop caps speed at 40 uses a second, however high the stat is. The stat keeps its value, and
  the loop books again only when the capped speed changes.

For example, a swing at 0.8 a second takes 1,250,000 µs. A slow of 50% begins at 500,000 µs, with
400,000,000,000 units made, and lasts 300,000 µs, which add 120,000,000,000. The other
480,000,000,000 take 600,000 µs at full speed, so the swing lands at 1,400,000 µs.

**The order of the queue.** It runs by time. At the same microsecond:

1. effects' own timers wake first;
2. then fight events reach the effects;
3. then full timers use their skills;
4. the stage's longest time comes last, once the fight events set off at that moment are answered.

Within the first and the third, the avatar's side goes before the enemies'. On each side, the one
booked first runs first, and a use that is booked again counts from its new booking.

- A swing at the very moment that a buff ends never gets the buff, whichever was booked first.
- A [fight event](./engine-effects.md#an-effect) reaches the effects 1 µs after it happened, and
  never later than the stage's longest time. Two effects that set each other off therefore take
  turns, and the event limit counts every turn.
- A last blow at the longest time therefore wins, unless what it sets off kills the avatar. The
  clock never passes that time, and a timer booked for later never wakes.
- When a timer is full, the loop books its next use first, and then plays this one.
- When several uses are booked at once, take the avatar first, then the others on its side in the
  order they joined, then the enemies in order. Take each fighter's timers in order.
- An entry finishes before the next one begins. After it, the loop cuts each pool that is above its
  maximum, books the uses whose speed changed, and then looks for the end of the wave or the stage.

**The end of a wave or a stage:**

- The loop looks for either one only while no fight event waits to reach the effects. An enemy that
  explodes as it dies can therefore still kill the avatar, and the last death still reaches the
  effects that count it.
- When the avatar and the last enemy are both dead by then, the stage is a defeat and the wave isn't
  cleared. The enemy's XP counts.
- The next wave begins at the microsecond that the last one was cleared. Every living fighter's
  timers start again from no progress. The avatar keeps its pools, and its effects keep their state
  and their own timers.
- Each fighter's barrier and aether are full when it joins. An enemy's life is too, and the avatar's
  comes from `condition`.

**The dead:**

- A dead fighter uses no skill. Its own effects no longer wake, and `hurt` and `recover` do nothing
  to it, so nobody comes back to life.
- Its effects still hear what happened up to its death, and its own `died` last.
- What it did to others goes on. A wound outlives the enemy that opened it, into the next wave.
- A skill that hits isn't used when no living fighter is left to hit. The timer goes on.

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
- One use takes three entries: itself, `skill-used` and `hit-finished`. At 40 a second, that is
  864,000 in the longest stage, so no timer reaches the first limit alone. When you lower that
  limit, lower the speed cap too.
- Every defeat pays the same, whatever its `cause`. After `event-limit` or `time-limit`, the screen
  says that the fight ran too long and was stopped. The content check fails on both, and names the
  cause.

**Faults:**

- `createStage` throws on a value outside the ranges above, on a skill or a timer that names
  nothing, and on what [the other doc](./engine-effects.md#constraints) refuses in a fighter. The
  content check then stops the publish.
- When an effect asks for something that is refused, the engine throws. The replay service then
  gives no verdict, and [the game tries again before it tells an agent](./proving.md#constraints).

**The package:**

- The loop names no effect. The engine draws from its own sequences alone, and never reads a clock.
- `simulation/fight` imports nothing from the avatar's rules, which import it.

## Tests

- **Cutting the calls:** one call to the end, a call for each millisecond, and random cuts with
  snapshots at random moments give the same steps and outcome. Use fights where every sample effect
  runs, and where the maximum life drops and returns.
- **Listening changes nothing:** the same fights give the same steps, outcome and count of work with
  a listener and without. The avatar's life at the start, less what the moments say it lost and plus
  what it recovered, is its life at the end.
- **Exact speed:** a skill at 9.999 a second is used 71,992 times in 2 hours, and one at 10 is used
  72,000 times. The slowed swing in the example under "Speed" lands at 1,400,000 µs.
- **Every rule under "The order of the queue", "The end of a wave or a stage" and "The dead",** each
  with entries that fall on the same microsecond. Include an enemy whose dying blast kills the
  avatar, and a stun and a slow at the microsecond that a swing is due.
- **The longest time:** a last blow at that microsecond wins, and the same blow loses when the dying
  enemy's blast kills the avatar. Both end at `maximumMs`. A cleared wave with another to come ends
  as `time-limit`.
- **The limits:** one fighter at the speed cap reaches the longest time, and two reach the event
  limit.
- **The count of work:** the engine counts its entries, its calls to effects, the stats it worked
  out and the sequences it began. A test records the four counts for the heaviest fight in the
  content and for one where every sample effect runs. It fails on any change until the author
  records them again.
- **The time, measured once:** in step 2, the builder plays the largest stage for each limit on the
  machine that the replay service will have: 1,000,000 entries, and 10,000,000 calls from 40
  effects. When either takes more than [7 seconds](./proving.md#designers-calls-and-assumptions),
  lower that limit.
- [The shared chains](./rules-versions.md#what-the-shared-chains-prove) run in every place that the
  engine does.

## Build steps

1. **Add the loop:** the clock, the queue, timers, named rolls, the plain steps of a hit, the five
   fight events, waves, the end, steps, the outcome and the snapshot. Play one avatar and one wolf
   with no effects.
2. **Add effects:** `defineEffect`, the hit steps that an effect may change, stat lines, pools, the
   limits, the listener and the count of work. Add `bleeding` in a folder of its own, with its
   example. Keep the sample effects of the tests in the tests.
   - The step ends when a fight cut at random moments ends the same, a skill at 9.999 a second is
     used 71,992 times in 2 hours, and the bleeding example ends differently without bleeding.
   - Ask the owner for the Fly machine that the timing run needs. Until then, the limits stand on
     the trial's numbers.
3. **Go on to [the rules file](./rules-versions.md#build-steps),** which gives the engine its list
   of effects.

## Decisions

- **The engine moves from event to event, on whole-number time,** with no hidden breakpoints.
- **At the same moment, the avatar's side goes before the enemies'.**
- **Fight events are few, and the owner clears each new one.**

## Designer's calls and assumptions

- **Effects' timers wake before anything else at the same microsecond.** Otherwise a buff that ends
  as a swing lands would count or not depending on which was booked first.
- **The stage's end waits for the fight events that the last blow set off.** They take 1 µs each, so
  no player sees the wait.
- **Speed is capped at 40 uses a second.** A higher cap needs a higher event limit, and so a slower
  check of each fight.
- **Two limits, because a stage's cost has two parts.** Each fight event is offered to every effect
  on every fighter, so a build with 40 effects costs far more for each entry than a plain one.
- **The shape was tried.** A small engine played these contracts with ten effects: 500 fights cut at
  random moments, with a listener and with the effects listed in another order, ended the same as
  when one call played them. On a desktop PC, 1,000,000 entries took 0.5 to 1.4 seconds, and
  20,000,000 calls took 1.6. Its rolls weren't the real ones, it had no snapshot, and it hasn't run
  in the replay service.

## Accepted risks

- **An unusual build can reach a limit and lose a fight that it was winning.** The screen says why.
  Raising a limit takes one changed number and a new version.

## Builder decides

- The queue's structure and the file layout. A replaced entry stays in the queue until its time,
  because the event limit counts it.

## Out of scope

- What an avatar's effects and pools carry from one stage of a run to the next. Longer runs add it
  to `StageCondition`.
- Hit numbers on screen. They need a listener in the rules file's functions, and a way from the
  device's loop to the page.
