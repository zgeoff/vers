# Break the new core with `bun verify`

The new core has no screen until late in the build, and players never reach it before the switch. An
agent still has to use it as a player would, and try to lose something. `bun verify` therefore gets
two more targets: `simulator`, which holds the new core and needs no browser, and `workshop`, for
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
bun verify simulator kill-tab --after-saves 2 # from the device's third step
bun verify simulator pass-time --minutes 30
bun verify simulator open-tab
bun verify simulator read-player
```

| Command                             | What it does                                                             | Lands with    |
| ----------------------------------- | ------------------------------------------------------------------------ | ------------- |
| `open-tab`, `close-tab`             | The same as a player                                                     | device step 1 |
| `start-fight`, `leave-fight`        | The same as a player, and prints the device's answer, a refusal included | device step 1 |
| `set-connection --to off`           | Cuts the device's connection, or brings it back with `on`                | device step 1 |
| `pass-time --minutes 30`            | Moves the clock, for the devices and the server                          | device step 1 |
| `settle`                            | Lets the prover check and pay for what has landed                        | device step 1 |
| `read-player`                       | Prints what the server paid, and what each device shows and has said     | device step 1 |
| `read-steps`, `save-steps --name x` | Prints what was done so far, or saves it as a test                       | device step 1 |
| `kill-tab --after-saves 2`          | Ends the tab part-way through its work, during a save                    | device step 3 |
| `sign-in --device phone`            | Takes over from the laptop, which ends the laptop's play                 | device step 3 |
| `sign-out`                          | The same as a player                                                     | device step 3 |
| `keep-backup`, `restore-backup`     | Copies the server's database, and later puts the copy back               | device step 3 |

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
  readonly readPlayer: () => Promise<PlayerRecord>; // today's: XP, items, clears, held and rejected fights
  readonly readDevice: (device: DeviceName) => Promise<DeviceView>;
  // reconnects, opens a tab, stops the fight and settles, and then gives each rule that doesn't hold
  readonly collectBrokenRules: () => Promise<ReadonlyArray<{ rule: PlayRule; detail: string }>>;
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
| `loss-untold`             | Each fight that a device saved is paid, held or still waiting, or a notice counts it, or the player signed it away |

The process and the random runs share this one list. Add a rule with the part that needs it.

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
   with the same seed, and calls `collectBrokenRules`.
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
- A world plays the same steps to the same end twice.

## Build steps

1. **Add the `workshop` target** with [the workshop's first commands](./workshop.md#build-steps),
   and a feature map for them. An agent can then check the CLI.
2. **Add the `simulator` target** with [the device's first step](./device.md#build-steps), when a
   whole fight first plays, with the three rules and `save-steps`. An agent can then play, leave,
   disconnect, let time pass and read what was paid.
3. **Add the other commands** with the device's third step, and the slow folder's job. An agent can
   then try to lose play, by each way that the step covers.

Today's `local` target goes on checking the web app. It checks the new core too once
[the game switches over](./README.md#switching-the-game-over).

## Decisions

- **`bun verify` drives the new core, and there is no second CLI for it.**

## Designer's calls and assumptions

- **A process with HTTP, and no import.** The world has to last between commands, and the web app
  may not import the simulator. Turned down: a driver inside the registry, which would break both.
- **A target with no browser works in wringer.** In a trial on the version that vers uses, one was
  started, checked, driven, recorded and stopped, and its state lasted between commands. An attach
  target with no endpoints ran `exec` and took a verdict.
- **Assumes** a world can stay open while an agent thinks. Check it in step 2. If a connection to
  the test container drops, open it again for each command, and sign sessions for longer.

## Builder decides

- The port, how an agent picks another seed, how long `save-steps` may take to drop steps, and the
  names of the feature maps.
