# Break the new core with `bun verify`

The new core has no screen until just before the switch. An agent still has to use it as a player
would, and try to lose something. `bun verify` therefore gets two more targets before the switch:
`simulator`, which holds the new core and needs no browser, and `workshop`, for
[the workshop's CLI](./workshop.md).

Turn whatever an agent breaks into a test, by
[the steps below](#what-an-agent-breaks-becomes-a-test). `bun verify` records what an agent saw, and
never checks it again.

## Shape

```mermaid
flowchart LR
  A["agent"] --> V["bun verify"]
  V -->|HTTP on this machine| P["simulator's process"]
  P --> W["world: devices, server and prover"]
  W --> D["test Postgres"]
  P -->|save-steps| F["saved file"]
  F --> T["test for each file"]
  V -->|exec| C["workshop CLI"]
```

## The commands

```sh
bun run pg:test-container:start
bun verify use --target simulator
bun verify up # the laptop is signed in, with its tab closed
bun verify simulator open-tab
bun verify simulator start-fight --place 0
bun verify simulator kill-tab --after-saves 2
bun verify simulator pass-time --minutes 30
bun verify simulator open-tab
bun verify simulator read-player
bun verify simulator blast --minutes 5
```

| Command                             | What it does                                                             | Lands with                                       |
| ----------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------ |
| `open-tab`, `close-tab`             | The same as a player                                                     | device step 1                                    |
| `start-fight`, `leave-fight`        | The same as a player, and prints the device's answer, a refusal included | device step 1                                    |
| `set-connection --to off`           | Cuts the device's connection, or brings it back with `on`                | device step 1                                    |
| `pass-time --minutes 30`            | Moves the clock, for the devices and the server                          | device step 1                                    |
| `settle`                            | Lets the prover check and pay for what has landed                        | device step 1                                    |
| `read-player`                       | Prints what the server paid, and what each device shows and has said     | device step 1                                    |
| `read-steps`, `save-steps --name x` | Prints what was done so far, or saves it as a test                       | device step 1                                    |
| `lose-reply`, `delay-reply`         | Loses the next reply, or holds it until the step after next              | device step 1                                    |
| `ship-update --part content`        | Makes new content live, or new rules with `rules`                        | device step 1                                    |
| `settle --provers 2`                | Runs two provers at once                                                 | device step 1                                    |
| `blast --minutes 5`                 | Plays random orders of all of these, in worlds of its own                | device step 1                                    |
| `kill-tab --after-saves 2`          | Ends the tab part-way through its work, during a save                    | device step 1                                    |
| `sign-in --device phone`            | Takes over from the laptop, which ends the laptop's play                 | device step 1                                    |
| `sign-out`                          | The same as a player                                                     | device step 1; losing unsent play, device step 3 |
| `keep-backup`, `restore-backup`     | Copies the server's database, and later puts the copy back               | device step 3                                    |

- A command is absent until its step lands. Without `--device`, a command acts on the laptop.
- The target's app is one process in `@vers/play-simulator`, on this machine alone. It holds one
  world, so the world lasts from `up` to `down`.
- `@vers/play-simulator` is `server-only`, and today's registry is in the web app. The registry
  starts the process by its path and calls it over HTTP. It never imports it.
- The target gives no driver a config, so the browser, database and game commands refuse on it. Its
  own commands refuse on every other target.
- Add one feature map to the `verify` skill for each part that lands, such as playing with no
  connection. In a map, say how to reach the part, and list no results to check.

## Contracts

### The world

```ts
// @vers/play-simulator. It runs in a plain process and in a test, so it imports nothing from bun:test

const world = await createChainWorld({ seed: 1 }); // makes its own database from the test template
await world.runStep({ kind: 'start-fight', device: 'laptop', place: 0 });
// → { kind: 'refused', reason: 'no-time-left' }

// the device's third step adds each call of today's world that has a match
interface ChainWorld {
  readonly runStep: (step: Step) => Promise<TapAnswer | null>; // null when the step isn't a tap
  readonly readPlayer: () => Promise<PlayerRecord>; // XP, items, clears and held fights
  readonly readDevice: (device: DeviceName) => Promise<DeviceView>;
  // 'now' changes nothing. 'at-rest' first reconnects, opens a tab, stops the fight and settles
  readonly collectBrokenRules: (
    when: 'at-rest' | 'now',
  ) => Promise<ReadonlyArray<{ rule: PlayRule; detail: string }>>;
  readonly remove: () => Promise<void>; // drops the database
}

// what the device's own call answered
type TapAnswer =
  | { readonly kind: 'written' }
  | { readonly kind: 'refused'; readonly reason: DeviceRefusal }
  | { readonly kind: 'stopped'; readonly reason: 'cannot-save' };

// the types inside are the device's own
interface DeviceView {
  readonly isSignedIn: boolean;
  readonly status: DeviceStatus | null; // null with no tab open
  readonly fight: { readonly stageID: string; readonly atMs: number } | null;
  readonly xp: number | null; // as the device shows it; null with no avatar saved
  readonly unsent: LostPlay;
  readonly told: ReadonlyArray<PlayNotice>; // every notice that an open tab has shown, oldest first
}

type Step =
  // …existing kinds, one or more for each other command that changes the world
  { readonly kind: 'keep-backup' } | { readonly kind: 'restore-backup' };
```

### The rules that always hold

| `PlayRule`                | What must hold                                                                                                     |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `fight-paid-twice`        | Each fight adds its XP, clear and drops once at most                                                               |
| `landed-on-ended-history` | The server stores nothing on a history after it ended                                                              |
| `loss-untold`             | At rest, each fight that a device saved is paid, or a notice says that play was lost, or the player signed it away |
| `stuck`                   | At rest, no avatar is held and nothing waits to be proved                                                          |

Check the first two after every step, and all four at rest. A hold breaks a rule, because every
difference is a bug in vers. The process and the blast share this one list. Add a rule with the part
that needs it.

### The process

It prints `{ event: 'listening', port }` once it is ready, and then answers these:

| Request       | Takes      | Gives                                                                 |
| ------------- | ---------- | --------------------------------------------------------------------- |
| `POST /steps` | A `Step`   | `{ steps: 7, answer }`, the number so far and the `TapAnswer` or null |
| `GET /steps`  | Nothing    | `{ seed: 1, steps: [{ kind: 'close-tab', device: 'laptop' }] }`       |
| `GET /player` | Nothing    | `{ atMs, player, devices: { laptop, phone } }`                        |
| `POST /saved` | `{ name }` | `{ broke: 'loss-untold', steps: 4, file }`, or `{ broke: null }`      |

A saved file holds `{ seed, broke, steps }`.

## A backup

- `keep-backup` copies the whole database, accounts and sessions included. A second one replaces the
  first.
- `restore-backup` puts all of it back, and then does what
  [the runbook does](./delivery.md#build-steps) before the service starts. The devices keep what
  they hold.
- The simulated clock is in the process, and never in the database, so a restore doesn't turn it
  back.
- Play that a device still holds lands again and is paid. The device tells the player of any other
  loss, so `loss-untold` holds after a restore too.

## What an agent breaks becomes a test

1. The process records each command that changes the world as a step, a refused tap included. `up`
   signs the laptop in, as a random run does before its first step.
2. `bun verify simulator save-steps --name lost-second-fight` plays the steps again in a new world
   with the same seed, and checks the rules at rest.
3. When a rule breaks, it takes the first one in the table's order. It drops steps for as long as
   that same rule breaks, and writes the file.
4. Each file has a test of its own, which expects every rule to hold, so it fails until the fault is
   fixed. The file stays. A file that takes over 3 seconds to play goes to a slow folder. A job on
   `main` alone runs its tests, outside the limit of 5 seconds for a test.
5. When no rule breaks, the command writes nothing, and says so. The agent then adds the rule that
   is missing, or writes an ordinary test with the steps from `read-steps` and the result that
   should have held.

Record the verdict with `done` before `save-steps`, because a new file makes `bun verify` warn that
the app is stale.

## The blast

```sh
bun verify simulator blast --minutes 5              # or --runs 9000. --seed 1 sets where the runs begin
# → { runs: 348, failed: 0, never: ['kill-tab > ship-update'], saved: [] }
```

- Each run plays 8 to 30 random steps in a new world, over everything the commands above can do. It
  is today's `chaos` script pointed at the new world, with its steps and its shrinking, and the
  script stays for CI.
- It checks the rules after every step, and at rest once the steps are done.
- When a run fails, it shrinks the steps and saves them, as `save-steps` does.
- It counts each kind of step, and each pair of kinds where one follows the other. Only a step that
  took effect counts, so a start that was refused doesn't. A run of 9,000 fails when a kind or a
  pair never happened. A short one fails for a missing kind alone. List a pair that can't happen in
  the code, with the reason.

| When              | Where                                       | How much                           |
| ----------------- | ------------------------------------------- | ---------------------------------- |
| A PR for the core | GitHub, in the job that has Postgres        | 100 runs, from a seed that changes |
| Every night       | GitHub, in the daily run of `main.yml`      | 9,000 runs                         |
| Before the switch | The same job, started by hand on the branch | 9,000 runs, with no failure        |

**Why 9,000.** The storage trial's rarest fault showed once in 300 runs. After 9,000 runs with no
failure, you can be 95% sure that any fault left shows in fewer than 1 run in 3,000. Today's
simulator took 0.86 seconds a run on a busy PC, which makes about 2 hours. Measure the new world in
the device's first step. If it's slower, split the job, and keep the 9,000. A new commit on the
branch starts the count again.

The bar covers what the switch ships. Sign-outs that lose play, backups and restores join the blast
with the device's third step.

A failed night alerts as any failed `main.yml` does, and boxxy files a bug for it.

**Prove that it can catch a fault.** Keep one small patch for each guard in the core, such as the
lease or the check that a history is live. Where two guards cover for each other, one patch removes
both. Every night, apply each patch to a copy of the code and blast it until a rule breaks, for
1,000 runs at most. When no rule breaks, add the step or the rule that would show it, or delete the
guard. A patch that no longer applies fails too.

**After the switch,** the nightly blast goes on. Add a `random` scenario to
[the load harness](../../runbooks/load.md), which already starts the real services and Postgres in
containers and stops a service part-way. It plays the blast's steps through real devices for 30
minutes a night, restarts services between them, and checks the same rules.

## Before each merge

From the first whole fight on, ask an agent that didn't build the ticket to attack its branch with
`bun verify`. It starts from what the ticket changed, and tries to lose play or be paid twice. It
puts its verdict in the PR, and
[each fault becomes a saved test](#what-an-agent-breaks-becomes-a-test) before the merge.

## After each release

An agent plays the live game as a player would. It starts from what the release changed, and then
wanders.

**What starts it.** boxxy files a `playtest` item when a `main.yml` run on main passes. That needs
two additions in the owner's `hq` repo: the event, because its feed reports only failing runs today,
and the item type. The agent runs on the owner's cloud host, in the same kind of machine as boxxy's
other agents, whose image has Chromium. One item is open at a time, and it covers every commit since
the last one that was played. When `/health` shows nothing new, it ends at once.

**What it may do.** Today's `prod` target stays read-only. Add a target, `live`, that may write
through the browser and the page alone:

- It signs in as one account, `wv-wander@qa.versidle.com`. Every command that writes refuses while
  the page is signed in as anyone else.
- It gets no database address, no 1Password item, and no deploy or Fly token. It therefore can't
  reach another account except as any player could, publish content, or end a hold.
- It has that account's password, and it may open pull requests in this repo and issues in Linear.

**What it does with a fault:**

1. It tries to repeat the fault in the simulator. When it can, it opens a PR with the saved test.
2. When it can't, it searches the open Linear issues for the same fault. It adds what it saw to the
   one it finds, or files one.
3. It tells the owner only when the game is unplayable: from a new browser, twice in a row, it can't
   sign in, start a fight or get paid for one. boxxy then sends the report, and Stu brings it to the
   owner.

**When it doesn't run.** The agent marks each commit it played with a `playtest` status on GitHub.
When the live commit is over a day old and has none, the daily run of `main.yml` alerts. boxxy also
keeps an item whose agent failed to start, and Stu sees it. A missed run stops no release.

## Check the workshop

```sh
bun verify use --target workshop
bun verify attach
bun verify doctor
bun verify exec -- bun workshop fight play --content-file <fixture> --build '{"level":5}' --pool no-such-pool --difficulty 1
bun verify done --feature workshop-fights --checked 'played fights, and asked for a pool that is not there'
```

- `workshop` is an attach target with no endpoints, because the CLI is no running app. `exec` runs
  each command and records it.
- A refusal shows as `check-failed`, with the CLI's exit code and its answer in the data.
- The fixture is a small content file committed with the workshop, so no check needs 1Password.
  Never publish from here: a publish waits for [the owner's tap](./workshop.md#constraints).

## Tests

- Each command gives the step that it names, and a refused tap gives the device's reason.
- For each rule, a world with a fault that breaks it gives a saved file. Its test fails with the
  fault, and passes without it.
- A blast fails when a kind of step is taken out of its list.
- A world plays the same steps to the same end twice.

## Build steps

1. **Add the `workshop` target** with [the workshop's first commands](./workshop.md#build-steps),
   and a feature map for them. An agent can then check the CLI.
2. **Add the `simulator` target and the blast** with
   [the device's first step](./device.md#build-steps), when a whole fight first plays, with the four
   rules, `save-steps`, the slow folder's job, the guards' patches and the CI runs. An agent attacks
   each ticket from here on.
3. **Pass the bar,** and merge [the switch](./README.md#switching-the-game-over).
4. **Add the `live` target and the agent after each release,** straight after the switch, with the
   load harness's `random` scenario.
5. **Add the other commands** with the device's third step, and add them to the blast.

Today's `local` target goes on checking the web app. It checks the new core too once the game
switches over.

## Decisions

- **`bun verify` drives the new core, and there is no second CLI for it.**
- **Confidence comes from attacking the core while it's built and after,** and from playing the live
  game.

## Designer's calls and assumptions

- **A process with HTTP, and no import.** The world has to last between commands, and the web app
  may not import the simulator. Turned down: a driver inside the registry, which would break both.
- **A target with no browser works in wringer.** In a trial on the version that vers uses, one was
  started, checked, driven, recorded and stopped, and its state lasted between commands. An attach
  target with no endpoints ran `exec` and took a verdict.
- **boxxy starts the agent after a release.** It already turns a failed `main.yml` into work, and
  records each try. Turned down: a job in `main.yml` that calls the host itself, which needs one
  more secret here.
- **Assumes** a world can stay open while an agent thinks. Check it in step 2. If a connection to
  the test container drops, open it again for each command, and sign sessions for longer.

## Builder decides

- The port, how an agent picks another seed, how long `save-steps` may take to drop steps, and the
  names of the feature maps.
