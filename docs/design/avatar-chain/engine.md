# Play a fight event by event

The engine jumps from one event to the next, such as a swing or the end of a buff. It counts time in
whole microseconds, and life and damage in thousandths of a point, so a gain of 1% always counts for
1%.

Read this doc to build the engine. It covers the loop and the stage around it, and holds the build
steps for both engine docs. [Skills, effects and rolls in a fight](./engine-effects.md) covers what
the loop runs. The avatar's rules call the engine through
[the stage](./README.md#the-stage-that-the-engine-plays).

## Shape

```mermaid
flowchart LR
  I["StageInput"] --> F["fighters: stats, modifiers, skills, timers"]
  F --> Q["queue of events"]
  Q -->|earliest first| L["loop"]
  L -->|a timer is full| T["target rule, then effect rules"]
  L -->|a modifier ends| M["stats worked out again"]
  T -->|book a later event| Q
  T --> D["deaths, waves, end"]
  D --> S["steps, outcome, snapshot"]
```

## Contracts

A name that ends in `Milli` counts thousandths of a point, so 220 life is 220,000.

```ts
// @vers/avatar-rules owns these types, and @vers/idle-core implements them

const stage = createStage(input);
stage.advance(21_250); // plays every event up to and including 21,250 ms
stage.readOutcome(); // → { end: 'running', cause: null, atMs: 21_250, … }
stage.readSnapshot(); // → { atMs: 21_250, wave: 1, waves: 4, enemiesLeft: 14, fighters: […], … }

interface StageSnapshot {
  readonly atMs: number;
  readonly wave: number; // the current one, from 0. After a win, the last one
  readonly waves: number;
  readonly enemiesLeft: number; // living, in this wave and the later ones
  readonly fighters: ReadonlyArray<FighterSnapshot>; // the avatar, then this wave's enemies in order
  readonly total: StageTally;
}

interface FighterSnapshot {
  readonly id: string; // 'avatar', or 'wave-0-enemy-2'
  readonly name: string | null; // null for the avatar, whose name the screen has
  readonly level: number; // the avatar's is its build's, for the whole stage
  readonly lifeMilli: number; // 0 when dead
  readonly maxLifeMilli: number;
  readonly skills: ReadonlyArray<{
    readonly id: string;
    readonly progressPerMille: number; // of the use in progress, rounded down
    // null when no use is on its way: at speed 0, when the fighter is dead, or once the stage is over
    readonly readyAtMs: number | null;
    readonly minDamageMilli: number;
    readonly maxDamageMilli: number;
  }>;
  // none for a dead fighter
  readonly modifiers: ReadonlyArray<{ readonly key: string; readonly endsAtMs: number | null }>;
}
```

`StageInput` and `StageOutcome` are in the [overview](./README.md#the-stage-that-the-engine-plays).
An enemy of `EncounterDefinition` has `lifeMilli`, and its attack has `minDamageMilli` and
`maxDamageMilli`.

### The report of a fight

[The workshop](./workshop.md) explains a fight from what the engine reports as it plays.

```ts
// @vers/idle-core

const stage = createStage(input, { onMoment: (moment) => moments.push(moment) }); // leave it out for no report

type FightMoment =
  | { readonly kind: 'wave-began' | 'wave-cleared'; readonly atUs: number; readonly wave: number }
  | {
      readonly kind: 'skill-used';
      readonly atUs: number;
      readonly sourceID: string;
      readonly skillID: string;
    }
  | {
      readonly kind: 'damage'; // each loss of life through applyDamage
      readonly atUs: number;
      readonly sourceID: string;
      readonly skillID: string; // 'reaction' for a reaction
      readonly effectID: string;
      readonly targetID: string;
      readonly lostMilli: number;
      readonly leftMilli: number;
    }
  | {
      readonly kind: 'modifiers-changed'; // added, replaced or ended
      readonly atUs: number;
      readonly fighterID: string;
      readonly key: string;
      readonly modifiers: ReadonlyArray<Modifier>; // with their sources; none once they end
    }
  | {
      readonly kind: 'life-cut';
      readonly atUs: number;
      readonly fighterID: string;
      readonly leftMilli: number;
    } // by a lower maximum
  | { readonly kind: 'died'; readonly atUs: number; readonly fighterID: string };
```

## Constraints

**The clock:**

- Time is a whole number of microseconds since the stage opened. A stage is at most 7,200,000,000 µs
  long, so never use a bitwise operator on a time: those keep 32 bits.
- Milliseconds appear only at the stage's edge. `advance(untilMs)` plays every event up to and
  including that millisecond. A step, an end and a snapshot round their time up, so asking for a
  step's `atMs` always plays that step, and two steps can share one `atMs`.

**Speed:**

- A [timer](./engine-effects.md#a-fighter) fills, then uses a skill. A use needs 1,000,000,000,000
  units of progress, and each microsecond adds the fighter's `speedPerMillion`. The use falls at the
  first microsecond that has enough, which is `ceil(units left ÷ speed)` ahead, and any progress
  left over goes to the next use. Nothing is ever rounded away.
- When the speed changes, the loop adds the progress made up to that microsecond at the old speed,
  and books the use again at the new one.
- At speed 0, the loop books nothing and the progress waits, even when the timer is full. A full
  timer lands its use at the microsecond that the speed returns.
- When a full timer's speed changes to another speed above 0, its use still lands at that same
  microsecond, as the last one booked.
- The loop caps speed at 100 uses a second, however high the stat is. That is 720,000 uses in the
  longest stage, so no timer reaches the limit of 1,000,000 events alone. When you lower that limit
  to 720,000 or less, lower the speed cap too. The stat keeps its value, and the loop books again
  only when the capped speed changes.

For example, a swing at 0.8 a second takes 1,250,000 µs. A slow of 50% begins at 500,000 µs, with
400,000,000,000 units made, and lasts 300,000 µs, which add 120,000,000,000. The other
480,000,000,000 take 600,000 µs at full speed, so the swing lands at 1,400,000 µs.

**The order of events:**

- Events run by time. At the same microsecond:
  1. modifiers end first;
  2. then the avatar's side runs before the enemies'. A booked effect belongs to its source's side,
     and a modifier's end to the fighter that has it;
  3. then the one booked first runs first. A modifier counts as booked when it was added, and a use
     that is booked again counts from then;
  4. the stage's longest time comes last, so a win at that moment counts.
- A swing at the very moment that a buff ends never gets the buff, whichever was booked first.
- When a timer is full, the loop books its next use first, and then runs the skill's effects. An
  effect booked for the same microsecond as that next use therefore runs after it.
- When a wave begins, the loop books every timer's use first, and then the reactions to `met`.
- When several uses are booked at once, take the avatar first, then the others on its side in the
  order they joined, then the enemies in order. Take each fighter's timers in order.
- An event finishes before the next one begins. After it, the loop cuts life to a lower maximum,
  books the uses whose speed changed, and then looks for deaths, the end and the next wave.
- When one event kills the avatar and the last enemy, the stage is a defeat and the wave isn't
  cleared. The enemy's XP counts.

**The dead:**

- A dead fighter begins no use. When it dies during its own use, that use still finishes.
- The loop drops an event on a dead target, and the effects left on that target in a use.
- An effect that a fighter booked before it died still runs, so a poison outlives the enemy that
  caused it, into the next wave.

**Waves:**

- The next wave begins at the microsecond that the last one was cleared. Every living fighter's
  timers start again from no progress. The avatar keeps its life and its modifiers.

**Points and thousandths:**

- Content is written in points, with up to three decimals: 30.5 life is allowed. `buildEncounter`
  multiplies by the difficulty, turns the result into thousandths, and only then rounds to a whole
  thousandth. XP stays in whole points, because players are paid in them.
- Only the screen rounds to whole points. It rounds life up, so a living fighter never shows 0, and
  damage to the nearest point.

**Steps, stopping and carrying on:**

- A step's `result` keeps its fields, and its `life` is in thousandths. Its `rng` is the XOR of the
  present states of every [sequence of rolls](./engine-effects.md#constraints) that has begun, as 32
  hex characters, and 32 zeros before any. The order in which they began doesn't matter.
- A stage stops when nobody calls `advance`, and carries on at the next call. However the calls are
  cut, the steps and the outcome stay the same.
- `readSnapshot` and `readOutcome` change nothing in the fight. The screen takes snapshots and the
  prover takes none, and both must see the same fight.
- No engine state is ever saved. After a restart, a device or the prover makes the stage again and
  plays it from its start.

**The report:**

- Asking for a report never changes a fight. The steps, the outcome, the snapshots, every roll and
  the count of work are the same with it and without it. No hash, entry or step holds any of it.
- With no listener, the engine builds no moment.
- The loop and `Fight` report. A new effect, skill or target needs no reporting code.
- The engine reports each moment as it happens, in the fight's order, however the calls to `advance`
  are cut. The listener gets plain data and can't reach the fight. When it throws, the error reaches
  whoever called `advance`.
- The listener is an option of `createStage`, and never part of `StageInput`, because an open stage
  stores its input. The rules file's `createStage` takes no listener, and neither the device nor the
  prover asks for a report.

**Ending:**

- A stage plays at most 1,000,000 events. Every entry taken from the queue counts, the dropped ones
  and the replaced ones included. The last one plays, and a win or a death on it stands. Otherwise
  the stage ends there as a defeat, with `event-limit` as its cause.
- Every defeat pays by the same rule. After `event-limit` or `time-limit`, the screen says that the
  fight ran too long and was stopped. The content check fails on both, and names the cause.

**Faults:**

- `createStage` throws on an enemy with under one point of life, on a `lifeMilli` outside its range,
  and on what [the effects doc](./engine-effects.md#constraints) refuses in a fighter. The content
  check then stops the publish.
- An effect or a reaction always books at least 1 µs ahead, so an endless chain of them reaches the
  event limit. Only the loop books at the present microsecond, for the use of a full timer. When an
  effect asks for something that is refused, the engine throws. The prover then gives no verdict and
  alerts an agent.

**The package:**

- The loop names no kind of effect, target or pick. It reads each from its table.
- The engine draws from its own sequences alone, and never reads a clock.

## How fights change

A trial played 3,000 fights on a small copy of this loop and on today's engine. With whole
milliseconds, whole points and one shared sequence of rolls, as today's has:

- Every fight had the same winner, and ended 0 to 49 ms sooner. Today a wave ends at the next
  multiple of 50 ms, so a fight of many waves can end sooner still.
- 25 defeats paid for one enemy fewer. Today an avatar that dies can still land a swing in the same
  50 ms, and here it can't.

These changes then apply once, when the engine goes in:

- **Luck:** each roll gets a sequence of its own. This change and the next one together give 53 of
  the 3,000 fights another winner.
- **Damage:** a roll from 10 to 20 can be 14.372. A hit seldom equals the life left, so some kills
  take one more swing. Over 20,000 fights, the avatar won 15.4% in place of 16.1%.
- **Small gains:** 1% more weapon damage took that 15.4% to 15.7%. In whole points it does nothing.

## Tests

- **The same fights as today:** 3,000 fights, with a clock, points and rolls that copy today's. The
  winners are the same, XP differs only where the avatar died, and each wave takes less than 50 ms
  less than today's. Delete it with today's engine.
- **Cutting the calls:** one call to the end, a call for each millisecond, and random cuts with
  snapshots at random moments give the same steps and outcome. Include a fight where the maximum
  life drops and returns.
- **The report changes nothing:** 3,000 fights, the fight with modifiers, poison and a slow, and
  random cuts of both give the same steps, outcome and count of work with a listener and without.
  The avatar's life at the start, less its reported damage and cuts, is its life at the end.
- **Exact speed:** a skill at 9.999 a second is used 71,992 times in 2 hours, and one at 10 is used
  72,000 times. The slowed swing in the example under "Speed" lands at 1,400,000 µs.
- **Every rule under "The order of events" and "The dead",** each with events that fall on the same
  microsecond. Include a stun and a slow at the microsecond that a swing is due.
- **The count of work:** the engine counts its events, the stats it worked out and the sequences it
  began. A test records the three counts for the heaviest fight in today's content and for one with
  60 modifiers, poison and a slow. It fails on any change until the author records them again. It
  also fails when the second fight works out more stats than it has events. It runs with the other
  `bun test` files, on any machine.
- **The time, measured once:** in step 3, the builder plays a stage of 1,000,000 events with 60
  modifiers on Fly's smallest machine. When its CPU time times 16 is over 15 seconds, lower the
  limit. The 16 is for a machine with no burst left, and 15 seconds is half of
  [the prover's deadline](./proving.md#designers-calls-and-assumptions). Repeat it when gear raises
  the number of modifiers.
- [The shared chains](./rules-versions.md#what-the-shared-chains-prove) and this engine's corpus run
  in every place that today's corpus does.

## Build steps

Main works after each step, and players see none of it until the switch.

1. **Add the loop** beside today's engine: the clock, the order, the timers, the sequences,
   `first-enemy`, `in-turn` and `damage`. Only tests reach it. Give it plain fighters, waves and a
   seed as input, so it needs no type from the avatar's rules. Compare it with today's engine. It
   needs nothing that isn't on main, so it can start at once.
2. **Add stats, modifiers and reactions,** [the report](#the-report-of-a-fight), the test that adds
   kinds, the count of work, and a corpus of its own: each fight in today's, played once as a stage.
3. **Put it behind `createStage`,** with the snapshot, the outcome's cause, and thousandths in
   `Build` and the encounter. Make the content check fail on `event-limit`. Add this engine to
   [the workshop](./workshop.md#build-steps), with the avatar's rules and the fields that need the
   report. An agent can then ask why a build lost, hit by hit. When you reach the timing run, ask
   the owner for the Fly machine. Until then, the event limit stands on the trial's numbers.
   - Wait for every step of [the avatar's rules](./avatar-rules.md#build-steps), because this one
     records the shared chains again. It replaces that design's comparison of `createStage` with
     today's corpus.
   - Keep the core's `shape` at 1, though an open stage's life changes its unit. No real play is
     stored yet, so there is nothing to convert. End every earlier version's days in this release.
     The release then skips the states that their files recorded, which hold life in points.
   - Raise `LOWEST_APP_NUMBER` if its test asks.
4. **Delete today's engine** and its corpus in the pull request that
   [switches the game over](./README.md#switching-the-game-over).

Until step 4, today's game goes on playing `createSimulation`, its corpus still tests it, and
`buildSimulationInput` turns the encounter back into whole points.

**This engine lands before the switch,** so players' fights change once, the screens are built once,
and no real play is ever stored under today's engine. Steps 1 and 2 run beside parts 1 to 4 of
[the overview's build order](./README.md#the-designs). Step 3 lands before the device's second step,
which builds the first screen. The first whole fight, in the simulator, waits for none of them.

## Decisions

- **The engine moves from event to event, on whole-number time,** with no hidden breakpoints.
- **Events sort by time, then the avatar's first, then in the order they were booked.**
- **The loop, modifiers as data and fighters as plain data arrive together,** behind one version.

## Designer's calls and assumptions

- **Modifiers end before anything else at the same microsecond.** This adds a line to the order that
  the owner decided. Without it, a buff on the enemy that ends as the avatar swings would still
  count, and one on the avatar would count or not depending on which was booked first.
- **Thousandths of a point, and microseconds.** Turned down: whole points, where 1% more on 10
  damage rounds to nothing, and milliseconds, which hide half a percent at 10 attacks a second.
- **A timer counts progress, and never rescales a time.** A short slow in a long swing then delays
  it by exactly its share. Turned down: a change that waits for the next use.
- **A limit on events as well as on time,** because one skill can book many. In the trial, 1,000,000
  events took 0.8 to 1.0 seconds of CPU with 60 modifiers on the avatar, poison and slows, and 1.2
  to 1.4 with 200. Times 16, the first is 13 to 16 seconds, so the run on Fly may lower the limit.
- **The report adds nothing to a fight that doesn't ask.** In a trial of 3,000 fights, every result
  was the same with a listener and without, and the damage added up to the life lost. A fight had
  150 moments on average and 386 at most, and 1,000 fights took about 0.4 seconds either way.
- **The heaviest fight costs about what it does today.** It had 340 events and took 1.5 ms of CPU,
  against 1.3 ms on today's engine. With 60 modifiers, poison and a slow, it had 1,891 events and
  took 2.5 ms.

## Accepted risks

- **An unusual build can reach the event limit and lose a fight that it was winning.** The screen
  says why. In 2 hours, the longest stage, the loaded fight above would book about 154,000 events. A
  higher limit is one number and a new version.

## Builder decides

- The queue's structure, the file layout, and how a test passes in today's clock and rolls. A
  replaced entry stays in the queue until its time, because the event limit counts it.

## Out of scope

- Hit numbers on screen. They need the listener in the `Rules` functions, which raises
  `LOWEST_APP_NUMBER`, and a way from the device's loop to the page.
