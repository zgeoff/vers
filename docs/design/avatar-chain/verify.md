# Break the core with `bun verify`

An agent uses the core as a player would, and tries to lose something, from the day that a device
first plays a fight and is paid for it. `bun verify` gets four targets for that:

| Target      | What it drives                                                                           |
| ----------- | ---------------------------------------------------------------------------------------- |
| `simulator` | The five services, or a completely offline game, in one process with no browser          |
| `offline`   | The built offline app, in Chromium with the network off                                  |
| `workshop`  | [The workshop's CLI](./workshop.md)                                                      |
| `live`      | The live game in a browser, for [the agent that plays each release](#after-each-release) |

Turn whatever an agent breaks into a test, by
[the steps below](#what-an-agent-breaks-becomes-a-test). `bun verify` records what an agent saw, and
never checks it again.

## Shape

```mermaid
flowchart LR
  A["agent"] --> V["bun verify"]
  V -->|HTTP on this machine| P["simulator's process"]
  P --> W["world: devices and the five services"]
  W --> D["SQLite in memory"]
  P -->|save-steps| F["saved file"]
  F --> T["test for each file"]
  V -->|exec| C["workshop CLI"]
  V -->|browser, network off| O["offline app"]
```

## The commands

```sh
bun verify use --target simulator
bun verify up # the laptop is signed in, with its tab closed. --world offline for the offline game
bun verify simulator open-tab
bun verify simulator start-fight --place 0
bun verify simulator kill-tab --after-saves 2
bun verify simulator pass-time --minutes 30
bun verify simulator open-tab
bun verify simulator call --feature shop --name sell --sent '{"itemID":"drop-0"}'
bun verify simulator read-player
bun verify simulator blast --minutes 5
```

| Command                                       | What it does                                                                              | Lands with      |
| --------------------------------------------- | ----------------------------------------------------------------------------------------- | --------------- |
| `open-tab`, `close-tab`                       | The same as a player                                                                      | The first world |
| `start-fight`, `leave-fight`                  | The same as a player, and prints the device's answer, a refusal included                  | The first world |
| `call --feature shop --name sell`             | Makes a call of a feature's contract, with a yes when it needs one, and prints the answer | The first world |
| `set-connection --to off`                     | Cuts the device's connection, or brings it back with `on`                                 | The first world |
| `pass-time --minutes 30`                      | Moves the clock, for the devices and the services                                         | The first world |
| `settle`                                      | Lets the game check and pay for what has landed                                           | The first world |
| `read-player`                                 | Prints what the ledger and the game hold, and what each device shows and has said         | The first world |
| `read-steps`, `save-steps --name x`           | Prints what was done so far, or saves it as a test                                        | The first world |
| `lose-reply`, `delay-reply`                   | Loses the next reply, or holds it until the step after next                               | The first world |
| `ship-update --part content`                  | Makes new content live, or new rules with `rules`                                         | The first world |
| `blast --minutes 5`                           | Plays random orders of all of these, in worlds of its own                                 | The blast       |
| `kill-tab --after-saves 2`                    | Ends the tab part-way through its work, during a save                                     | The first world |
| `kill-service --service game --after-saves 2` | Ends a service in the same way, and starts another copy on its file                       | The first world |
| `sign-in --device phone`                      | Takes over from the laptop, which ends the laptop's play                                  | Changing device |
| `sign-out`                                    | The same as a player, losing unsent play included                                         | Changing device |
| `keep-backup`, `restore-backup`               | Copies the services' files, and later puts the copies back                                | Changing device |

- "The first world" and "Changing device" are [the device's first step](./device.md#build-steps) and
  [the change of device](./change-device.md#build-steps). "The blast" is
  [the step below that adds it](#build-steps). A command is absent until its step lands. Without
  `--device`, a command acts on the laptop.
- An offline world has one device and no connection. It refuses `set-connection`, `lose-reply`,
  `delay-reply`, `settle`, `sign-in`, `sign-out` and both backup commands, and its `call` reaches
  solo features alone.
- The target's app is one process in `testing/core-simulator`, on this machine alone. It holds one
  world, so the world lasts from `up` to `down`.
- The registry of targets is in the web app, which can't import the simulator. The registry starts
  the process by its path and calls it over HTTP.
- The target gives no driver a config, so the browser, database and game commands refuse on it. Its
  own commands refuse on every other target.
- `offline` is a browser target. `up` builds the app, serves it, opens it once, and then turns the
  network off. The browser and game commands work on it as they do on `local`, with no account to
  sign in to.
- Add one feature map to the `verify` skill for each part that lands, such as playing with no
  connection. In a map, say how to reach the part, and list no results to check.

## Contracts

### The world

```ts
// testing/core-simulator. It runs in a plain process and in a test, so it imports nothing from bun:test

// opens every file in memory, and starts the services with their own start functions
const world = await createWorld({ kind: 'online', seed: 1 });
await world.runStep({ kind: 'start-fight', device: 'laptop', place: 0 });
// → { kind: 'refused', reason: 'no-time-left' }

declare function createWorld(input: { kind: 'offline' | 'online'; seed: number }): Promise<World>;

interface World {
  readonly runStep: (step: WorldStep) => Promise<WorldAnswer | null>; // null when the step isn't a player's
  readonly readPlayer: () => Promise<PlayerRecord>; // XP, clears, held fights, items and counts
  readonly readDevice: (device: DeviceName) => Promise<DeviceView>;
  // 'now' changes nothing. 'at-rest' first reconnects, opens a tab, signs in again when the session has
  // ended, stops the fight and settles
  readonly collectBrokenRules: (
    when: 'at-rest' | 'now',
  ) => Promise<ReadonlyArray<{ rule: PlayRule; detail: string }>>;
  readonly stop: () => Promise<void>;
}

type WorldAnswer =
  | { readonly kind: 'answered'; readonly answer: Json } // a feature's own
  | { readonly kind: 'refused'; readonly reason: DeviceRefusal }
  | { readonly kind: 'stopped'; readonly reason: 'cannot-save' }
  | { readonly kind: 'written' };

// the types inside are the device's own
interface DeviceView {
  readonly isSignedIn: boolean;
  readonly status: DeviceStatus | null; // null with no tab open
  readonly fight: { readonly stageID: string; readonly atMs: number } | null;
  readonly xp: number | null; // as the device shows it; null with no avatar saved
  readonly unsent: LostPlay;
  readonly told: ReadonlyArray<PlayNotice>; // every notice that an open tab has shown, oldest first
}

type DeviceName = 'laptop' | 'phone';
type ServiceName = 'accounts' | 'features' | 'game' | 'keys' | 'replay';

// one or more kinds for each command that changes the world, such as
type WorldStep =
  | { readonly kind: 'start-fight'; readonly device: DeviceName; readonly place: number }
  | { readonly kind: 'pass-time'; readonly ms: number }
  | {
      readonly kind: 'call';
      readonly device: DeviceName;
      readonly feature: string;
      readonly name: string;
      readonly sent: Json; // an item is 'drop-0', the avatar's first, because its real ID isn't known yet
    }
  | { readonly kind: 'kill-service'; readonly service: ServiceName; readonly afterSaves: number };
```

- A world differs from the released services only in its links, its clock, its random bytes and its
  files. It has no web service, because the web service only passes calls on. It runs the real
  replay service, keys service and signer. An offline world is started as
  [the offline app](./services.md#completely-offline) is.
- A killed service loses its memory and whatever it had not saved. Its file lives on in the world.
- `kill-service` with `replay` or `keys` ignores `afterSaves` and drops every call that is running,
  because neither has a file.

### The rules that always hold

| `PlayRule`                | What must hold                                                                                                                                             |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fight-paid-twice`        | Each fight adds its XP, clear and drops once at most                                                                                                       |
| `fight-half-paid`         | A paid fight has its XP, its items and its report, and an unpaid one has none of them                                                                      |
| `goods-wrong`             | [What the ledger's random run checks](./ledger.md#tests) after each batch: one owner for each item, nothing counted lost, and no goods taken without a yes |
| `landed-on-ended-history` | The game stores nothing on a history after it ended                                                                                                        |
| `loss-untold`             | At rest, each fight that a device saved is paid, or a notice says that play was lost, or the player signed it away                                         |
| `stuck`                   | At rest, no avatar is held and nothing waits to be proved                                                                                                  |

Check the first four after every step, and all six at rest. A hold breaks a rule, because every
difference is a bug in vers. The process and the blast share this one list. Add a rule with the part
that needs it.

### The process

It prints `{ event: 'listening', port }` once it is ready, and then answers these:

| Request       | Takes         | Gives                                                                   |
| ------------- | ------------- | ----------------------------------------------------------------------- |
| `POST /steps` | A `WorldStep` | `{ steps: 7, answer }`, the number so far and the `WorldAnswer` or null |
| `GET /steps`  | Nothing       | `{ kind, seed: 1, steps: [{ kind: 'close-tab', device: 'laptop' }] }`   |
| `GET /player` | Nothing       | `{ atMs, player, devices: { laptop, phone } }`                          |
| `POST /saved` | `{ name }`    | `{ broke: 'loss-untold', steps: 4, file }`, or `{ broke: null }`        |

A saved file holds `{ kind, seed, broke, steps }`, where `kind` is the world's.

## A backup

- `keep-backup` copies `features.db`, then `accounts.db`, then `game.db`, so that
  [the game's copy is never the older one](./sqlite.md#constraints). A second one replaces the
  first.
- `restore-backup` stops the services and puts all three back. It then does what
  [a real restore does](./sqlite.md#constraints) before they start, such as closing the listings and
  ending the sessions. The devices keep what they hold, and have to sign in again.
- The simulated clock is in the process, and in no file, so a restore doesn't turn it back.
- Play that a device still holds lands again and is paid. The device tells the player of any other
  loss, so `loss-untold` holds after a restore too.

## What an agent breaks becomes a test

1. The process records each command that changes the world as a step, a refused tap included. `up`
   signs the laptop in, as a random run does before its first step.
2. `bun verify simulator save-steps --name lost-second-fight` plays the steps again in a new world
   with the same seed, and checks the rules at rest.
3. When a rule breaks, the command takes the first broken one in the table's order. It drops steps
   for as long as that same rule still breaks, and then writes the file.
4. Each file has a test of its own, which expects every rule to hold, so it fails until the fault is
   fixed. The file stays. A file that takes more than 3 seconds to play goes to a slow folder. Only
   a job on `main` runs that folder's tests, outside the limit of 5 seconds for a test.
5. When no rule breaks, the command writes nothing, and says so. The agent then adds the rule that
   is missing, or writes an ordinary test with the steps from `read-steps` and the result that
   should have held.

Record the verdict with `done` before `save-steps`, because a new file makes `bun verify` warn that
the app is stale.

## The blast

```sh
bun verify simulator blast --minutes 5              # or --runs 9000. --seed 1 sets where the runs begin
# → { runs: 348, failed: 0, never: ['restore-backup'], saved: [] }
```

- Each run plays 8 to 30 random steps in a new world, over everything the commands above can do. Two
  runs in three are online, and one is offline.
- A `call` step takes a call from one of the features' [examples](./walls.md#play-both-versions), or
  the same call with an amount or an ID changed. A new feature therefore joins the blast by having
  an example.
- It checks the rules after every step, and at rest once the steps are done.
- When a run fails, it shrinks the steps and saves them, as `save-steps` does.
- It counts each kind of step that took effect, so a start that was refused doesn't count. A kind
  that never took effect is listed under `never`, and fails nothing.
- A race that the core must survive has a test of its own, in the doc that sets the rule, such as
  [a sign-out during a check](./proving.md#tests). The blast looks for the ones that nobody thought
  of, so it never stands in for such a test.

| When                                   | Where                                       | How much                           |
| -------------------------------------- | ------------------------------------------- | ---------------------------------- |
| A PR that changes the core             | GitHub, with the other tests                | 100 runs, from a seed that changes |
| Every night                            | GitHub, in the daily run of `main.yml`      | 9,000 runs                         |
| Before the live game moves to the core | The same job, started by hand on the branch | 9,000 runs, with no failure        |

**Why 9,000.** After 9,000 runs with no failure, you can be 95% sure that any fault left shows in
fewer than 1 run in 3,000. Measure a run in the first world. If the 9,000 take more than 2 hours,
split the job, and keep the 9,000. A new commit on the branch starts the count again.

A failed night alerts as any failed `main.yml` does, and boxxy files a bug for it.

**Prove that a test notices each guard.** Keep one small patch for each guard in the core, such as
the check that the last settled entry hasn't moved, the check that a history is live, or a batch's
key. Beside it, name the test that needs that guard. Where two guards cover for each other, one
patch removes both. Every night, apply each patch to a copy of the code and run its test. The job
fails when the test still passes, or when the patch no longer applies.

**On real processes,** add a `random` scenario to [the load harness](../../runbooks/load.md), which
starts the services in containers and stops one part-way. It plays the blast's steps through real
devices for 30 minutes a night, with real files. It restarts services between the steps, and checks
the same rules.

## Before each merge

From [step 2](#build-steps) on, ask an agent that didn't build the change to attack its branch with
`bun verify`. It starts from what the change touched, and tries to lose play or be paid twice. It
puts its verdict in the PR, and
[each fault becomes a saved test](#what-an-agent-breaks-becomes-a-test) before the merge.

## After each release

An agent plays the live game as a player would. It starts from what the release changed, and then
wanders.

**What starts it.** boxxy files a `playtest` item when a `main.yml` run on main passes. That needs
two additions in the owner's `hq` repo: the event, because its feed reports only failing runs, and
the item type. The agent runs on the owner's cloud host, in the same kind of machine as boxxy's
other agents, whose image has Chromium. One item is open at a time, and it covers every commit since
the last one that was played. When `/health` shows nothing new, the agent ends at once.

**What it may do.** The `prod` target stays read-only. The `live` target may write through the
browser and the page alone:

- It signs in as one account, `wv-wander@qa.versidle.com`. Every command that writes refuses while
  the page is signed in as anyone else.
- It gets no 1Password item, no key to call a service, and no deploy or Fly token. It therefore
  can't reach another account except as any player could, publish content, or end a hold.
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
- A blast in which a kind of step never took effect lists that kind, and passes.
- A world plays the same steps to the same end twice, in both kinds.
- The `offline` target fails when the page sends any request after `up`.

## Build steps

1. **Add the `workshop` target** with [the workshop's first commands](./workshop.md#build-steps),
   and a feature map for them. An agent can then check the CLI.
2. **Add the `simulator` target** with [the device's first step](./device.md#build-steps). Until
   then, the tests of the services send entries that they make with the rules file. Include the
   rules, `save-steps`, the slow folder's job, and both kinds of world. An agent attacks each change
   from here on.
3. **Add the `offline` target** when the offline game plays a fight, loots and sells with the
   network off.
4. **Add the blast** once a second device can take over and a fight that differs is held. Add the
   commands for changing device, the guards' patches and the CI runs with it. The step ends when
   9,000 runs pass, and the test named for each guard fails without it.
5. **Add the `live` target, the agent after each release and the `random` scenario** straight after
   the live game moves to the core. The step ends when a release that nobody played raises an alert.

## Decisions

- **`bun verify` drives the core, and there is no second CLI for it.**
- **Confidence comes from attacking the core while it's built and after,** and from playing the live
  game.

## Designer's calls and assumptions

- **The world runs in a process that answers over HTTP, and the web app doesn't import it.** The
  world has to last between commands, and the web app may not import the simulator.
- **One world has both kinds of play.** An offline world runs the same steps and rules, so the blast
  finds a fault in the offline adapters without a browser. The `offline` target covers what a world
  can't: the browser's storage, its workers and its tabs.
- **Files are in memory.** The blast is then fast and needs no container. Whether a real disk keeps
  a save is tested by [the SQLite design](./sqlite.md#tests) and by the `random` scenario.
- **A target with no browser works in wringer.** In a trial on the version that vers uses, one was
  started, checked, driven, recorded and stopped, and its state lasted between commands. An attach
  target with no endpoints ran `exec` and took a verdict.
- **boxxy starts the agent after a release.** It already turns a failed `main.yml` into work, and
  records each try.
- **The design assumes** that a world can stay open while an agent thinks. Check it in step 2. If a
  player's token runs out, let the simulated clock alone decide its age.

## Builder decides

- The port, how an agent picks another seed, how long `save-steps` may take to drop steps, and the
  names of the feature maps.
