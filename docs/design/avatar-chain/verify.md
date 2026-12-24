# Break the new core with `bun verify`

The new core has no screen until late in the build, and players never reach it before the switch. An
agent still has to use it as a player would, and try to lose something. `bun verify` therefore gets
two more targets: `simulator`, which holds the new core and needs no browser, and `workshop`, for
[the workshop's CLI](./workshop.md).

`bun verify` finds faults and keeps none. Whatever an agent breaks becomes a test, as
[the steps below](#what-an-agent-breaks-becomes-a-test) say.

## Shape

```mermaid
flowchart LR
  A["agent"] --> V["bun verify"]
  V -->|HTTP on this machine| P["simulator's process"]
  P --> W["world: devices, server and prover"]
  W --> D["test Postgres"]
  P -->|save-steps| F["saved file"]
  F --> T["test that plays every file"]
  V -->|exec| C["workshop CLI"]
```

## The commands

```sh
bun run pg:test-container:start
bun verify use --target simulator
bun verify up
bun verify simulator sign-in --device laptop
bun verify simulator start-fight --place 0
bun verify simulator kill-tab --after-saves 2
bun verify simulator pass-time --minutes 30
bun verify simulator open-tab
bun verify simulator read-player
```

| Command                                            | What it does                                                                                             | Lands with    |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------- |
| `sign-in --device laptop`, `open-tab`, `close-tab` | The same as a player                                                                                     | device step 1 |
| `start-fight`, `leave-fight`                       | The same as a player                                                                                     | device step 1 |
| `set-connection --to off`                          | Cuts the device's connection, or brings it back with `on`                                                | device step 1 |
| `pass-time --minutes 30`                           | Moves the clock, for the devices and the server                                                          | device step 1 |
| `settle`                                           | Lets the prover check and pay for what has landed                                                        | device step 1 |
| `read-player`                                      | Prints XP, items, held and rejected fights, and for each device its fight, unsent play and every message | device step 1 |
| `read-steps`, `save-steps --name x`                | Prints what was done so far, or saves it as a test                                                       | device step 1 |
| `kill-tab --after-saves 2`                         | Ends the tab part-way through its work, during a save                                                    | device step 3 |
| `sign-in --device phone`                           | Takes over from the laptop, which ends the laptop's play                                                 | device step 3 |
| `sign-out`                                         | The same as a player                                                                                     | device step 3 |
| `keep-backup`, `restore-backup`                    | Copies the server's database, and later puts the copy back                                               | device step 3 |

- The target's app is one process in `@vers/play-simulator`. It holds one world, on a database of
  its own from the test container, and listens on this machine alone. Each command is one request to
  it, so the world lasts from `up` to `down`.
- `@vers/play-simulator` is `server-only`, and today's registry is in the web app. The registry
  starts the process by its path and calls it over HTTP. It never imports it.
- The target gives no driver a config, so the browser, database and game commands refuse on it. Its
  own commands refuse on every other target.
- A command that the world can't do yet refuses, and names the build step that adds it.
- Add one feature map to the `verify` skill for each part that lands, such as playing with no
  connection. A map says how to reach the part. It never lists results to check.

## Contracts

Each run has one process from `@vers/play-simulator`. It prints `{ event: 'listening', port }` once
it is ready, and then answers these:

| Request       | Takes      | Gives                                                                                         |
| ------------- | ---------- | --------------------------------------------------------------------------------------------- |
| `POST /steps` | A `Step`   | `{ steps: 7 }`, the number so far, or a 409 with `{ landsWith: 'device step 3' }`             |
| `GET /steps`  | Nothing    | `{ seed: 1, steps: [{ kind: 'close-tab', device: 'laptop' }] }`                               |
| `GET /player` | Nothing    | `{ atMs, player, devices: { laptop, phone } }`, a `PlayerRecord` and two `DeviceView`s        |
| `POST /saved` | `{ name }` | `{ broke: 'no fight pays twice', steps: 4, file }`, or `{ broke: null }` when every rule held |

```ts
type Step =
  // …existing kinds, which every command above but these two maps to
  { readonly kind: 'keep-backup' } | { readonly kind: 'restore-backup' };

// testing/play-simulator/src/saved/<name>.json
interface SavedPlay {
  readonly seed: number;
  readonly broke: string; // the rule, for the person who reads the file
  readonly steps: ReadonlyArray<Step>;
}
```

`PlayerRecord` and `DeviceView` are the simulator's own, as today. A `DeviceView` holds each message
that the player was shown.

## What an agent breaks becomes a test

1. The process records each command that changes the world as one of the simulator's steps, the same
   ones that its random runs use. Restoring a backup needs two new kinds, `keep-backup` and
   `restore-backup`.
2. `bun verify simulator save-steps --name lost-second-fight` plays them again in a fresh world,
   with the same seed, and checks every rule that the random runs check.
3. When a rule breaks, it drops steps for as long as the rule still breaks, and writes the seed and
   the steps that are left to a file in the simulator's `saved` folder. One test plays every file
   there and expects every rule to hold, so it fails until the fault is fixed. The file stays.
4. When no rule breaks, the command writes nothing, and says so. The agent then adds the rule that
   is missing, or writes an ordinary test with the steps from `read-steps` and the result that
   should have held.

## Check the workshop

```sh
bun verify use --target workshop
bun verify attach
bun verify exec -- bun workshop fight play --content-file content.json --build '{"level":5}' --pool no-such-pool --difficulty 1
bun verify done --feature workshop-fights --checked 'played fights, and asked for a pool that is not there'
```

- `workshop` is an attach target with no endpoints, because the CLI is no running app. `exec` runs
  each command and records it.
- It never publishes content, because that reaches the live game.

## Tests

- Each command gives the step that it names, and one that the world can't do yet refuses.
- A world with a known fault gives a saved file. Its test fails with the fault, and passes without
  it.
- A world plays the same steps to the same end twice, so a saved file can be trusted.

## Build steps

1. **Add the `workshop` target** with [the workshop's first commands](./workshop.md#build-steps),
   and a feature map for them. An agent can then check the CLI.
2. **Add the `simulator` target** with [the device's first step](./device.md#build-steps), when a
   whole fight first plays. An agent can then play, leave, disconnect, let time pass and read what
   was paid.
3. **Add the other commands** with the device's third step. An agent can then try to lose play, by
   each way that the step covers.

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
  the test container drops, open it again for each command.

## Builder decides

- The ports, how long `save-steps` may take to drop steps, and the names of the feature maps.
