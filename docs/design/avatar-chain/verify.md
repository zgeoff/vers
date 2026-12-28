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
| `ship-update --part content`                  | Makes new content live                                                                    | Step 19         |
| `ship-update --part rules`                    | Makes a new verified rules file live                                                      | Step 20         |
| `blast --minutes 5`                           | Plays random orders of all of these, in worlds of its own                                 | The blast       |
| `kill-tab --after-saves 2`                    | Ends the tab part-way through its work, during a save                                     | The first world |
| `kill-service --service game --after-saves 2` | Ends a service in the same way, and starts another copy on its file                       | The first world |
| `sign-in --device phone`                      | Takes over from the laptop, which ends the laptop's play                                  | Changing device |
| `sign-out`                                    | The same as a player, losing unsent play included                                         | Changing device |
| `keep-backup`, `restore-backup`               | Copies the services' files, and later puts the copies back                                | The blast       |

- Start with the online world in [step 8a](./device.md#build-steps). Add `up --world offline` in
  step 9, online device switching in [step 13](./change-device.md#build-steps), and
  [the blast](#the-blast) and both backup commands in step 15. Expose commands only when their step
  lands. Default to the laptop when `--device` is omitted.
- From step 8a, report an unavailable update with the part and the step that adds it. Leave the
  world and its recorded steps unchanged. Give no credit for an update until it takes effect.
- Parse `--world offline` in vers before Wringer's `up`, which takes only `restart`. Reject it on
  other targets. Pass the choice through the supervisor environment to the launch plan. New runs
  default to online. Check an explicit choice against `GET /steps` before reporting success. On a
  mismatch, preserve the run and refuse with instructions to use `up --restart --world offline`.
- An offline world has one device and no connection. It refuses `set-connection`, `lose-reply`,
  `delay-reply`, `settle`, `sign-in`, `sign-out` and both backup commands, and its `call` reaches
  solo features alone.
- Run `testing/core-simulator` as one process listening only on loopback. Keep one interactive world
  from `up` to `down`.
- In the web app's target registry, launch the simulator by path and call it over HTTP. Never import
  the simulator into the web app.
- Leave driver configuration unset on `simulator` so browser, database and game commands refuse.
  Accept simulator commands only on `simulator`.
- For the `offline` browser target, build and serve the app on `up`. Open it once, then turn the
  network off. Support the same browser and game commands as `local`, with no account sign-in.
- Add one feature map to the `verify` skill for each part that lands, such as playing with no
  connection. Include only how to reach the part in its map.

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
| `loss-untold`             | At rest, each fight saved by a device has been paid, has a matching loss notice, or has been signed away by the player                                     |
| `stuck`                   | At rest, no avatar is held and nothing waits to be proved                                                                                                  |

Check the first four after every step, and all six at rest. For `loss-untold`, match the notice to a
[permitted loss](./change-device.md#constraints) in the recorded play. Fail on an unjustified
refusal of honest play, even if the player gets a notice. Treat a hold at rest as a rule violation
because every proof difference is a bug. Use the same rules in the process and the blast. Add each
rule with the part that needs it.

### The process

Print `{ event: 'listening', port }` when the simulator is ready to accept requests.

| Request       | Takes         | Gives                                                                   |
| ------------- | ------------- | ----------------------------------------------------------------------- |
| `POST /steps` | A `WorldStep` | `{ steps: 7, answer }`, the number so far and the `WorldAnswer` or null |
| `GET /steps`  | Nothing       | `{ kind, seed: 1, steps: [{ kind: 'close-tab', device: 'laptop' }] }`   |
| `GET /player` | Nothing       | `{ atMs, player, devices: { laptop, phone } }`                          |
| `POST /saved` | `{ name }`    | `{ broke: 'loss-untold', steps: 4, file }`, or `{ broke: null }`        |

Save `{ kind, seed, broke, steps }` using the world's `kind`.

In step 15, accept `POST /blast` only on the simulator's loopback interface. Require exactly one of
`minutes` and `runs`. Accept an optional starting `seed`.

```ts
// POST /blast  { runs: 9000, seed: 1 }
// → { runs: 9000, failed: 0, never: [], saved: [], seed: 1, online: 6000, offline: 3000 }
```

Always return the starting seed. In the registry, validate it and the counts. Return only `runs`,
`failed`, `never` and `saved` to the CLI. Leave the interactive world, clock, random bytes, backup
and steps untouched. Keep this test route out of the web app and production.

## A backup

Test real SQLite copies in memory in step 15. Test production backups and run the disaster recovery
drill in step 23.

- `keep-backup` copies `features.db`, then `accounts.db`, then `game.db`, so that
  [the game's copy is never the older one](./sqlite.md#constraints). Replace the previous backup
  each time.
- On `restore-backup`, stop the services and put all three files back. Before restarting the
  services, run [`onRestore`](./sqlite.md#constraints) in one transaction per file. Empty the terms
  of open avatar holds, mark each account with the time of the game copy and
  [end sessions](./accounts.md#constraints). While [the test signer](./accounts.md#the-test-signer)
  handles sign-in, end its sessions too. Devices keep their stores and sign in again.
- Keep the simulated clock in process memory so restoring the files can't turn it back.
- Redeliver the play the device still holds and check that it is paid once. Check the
  [notices of lost play and undone trades and sales](./change-device.md#constraints) even when the
  first sign-in reply is lost. Check `loss-untold` after recovery.

## What an agent breaks becomes a test

1. The process records each command that changes the world as a step, a refused tap included. `up`
   signs the laptop in, as a random run does before its first step. A step that breaks a rule
   returns `duringPlay` with its one-based step number and broken rules in table order. Replay lists
   those findings in step order. Both omit the field when there are no findings. Only failures at
   rest count for a manual save.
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

- Play 8 to 30 random steps per fresh world across the commands above. Use consecutive seeds. A seed
  divisible by three selects an offline world. Use online worlds for the remaining seeds.
- Draw each `call` step from the features' [examples](./walls.md#play-both-versions). Use the
  example as written or change an amount or ID. Add an example to include a feature in the blast.
- Check after every step and at rest. Before replay, write `{ kind, seed, broke, steps }` for each
  failure to its own file in a blast folder under Wringer's run directory, outside `saved` and test
  discovery. Count failures even if they won't repeat.
- Shrink a failure during play from the first failing prefix, keeping the same rule broken during
  play. Keep a failure first seen at rest broken at rest. Use the rule order and file format of
  `save-steps`. Save a regression only when the failure repeats.
- Count only steps that take effect. Observe the effect inside the world even when `runStep` returns
  null. Count a lost reply when the link drops it, and a restore when the files come back. Exclude
  refused starts, unused faults and restores without a copy from the counts. List unused kinds under
  `never` without failing the run.
- Give each known race its own test in the design that sets the rule, such as
  [a sign-out during a check](./proving.md#tests). Use the blast to find races the named tests miss.

| When                                   | Where                                       | How much                           |
| -------------------------------------- | ------------------------------------------- | ---------------------------------- |
| A PR that changes the core             | GitHub, with the other tests                | 100 runs, from a seed that changes |
| Every night                            | GitHub, in the daily run of `main.yml`      | 9,000 runs                         |
| Before the live game moves to the core | The same job, started by hand on the branch | 9,000 runs, with no failure        |

For independent runs with the same failure probability, zero failures in 9,000 puts the one-sided
95% upper bound at about 1 in 3,000. Time a run in the first world. If 9,000 runs take more than 2
hours, split them across jobs. Start the count again after any new commit on the branch.

When a nightly run fails, alert through the existing `main.yml` path and have boxxy file a bug.

Keep one small patch per core guard, such as the check that the last settled entry hasn't moved, the
check that a history is live, or a batch key. Name the test that detects the removal. If two guards
cover for each other, remove both in one patch. Every night, apply each patch to a copy of the code
and run its test. Fail the job if the test still passes or the patch no longer applies.

Add a `random` scenario to [the load harness](../../runbooks/load.md). Start the services in
containers and play the blast's steps with real devices and files for 30 minutes a night. Stop a
service partway through, restart services between steps and check the same rules.

## Before each merge

From [step 8a](#build-steps) on, ask an independent agent to attack the changed part with
`bun verify`. Try to lose play or get paid twice. Record the verdict in the PR and
[keep a test for each fault](#what-an-agent-breaks-becomes-a-test) before merge. If `save-steps`
can't reproduce the fault at rest, write an ordinary test from `read-steps`.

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

In step 22a, compare the browser run of [fight 14](./web-app.md#fight-14-in-step-22a) with the
workshop command output. Keep the simulator checks from 8a onward. Test the actual page separately
because the simulator omits web forwarding and rendering.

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

- Check `up --world offline` with `read-steps`. Run `down`, then `up`. Play online. Check
  `up --world offline` fails, preserving the steps, then succeeds offline with `--restart`.
- Test each blast limit, the seed and the counts. Verify the public output and interactive state
  stay the same. Reject requests with both limits or neither.
- Break a rule after one step and let recovery hide it. The blast saves a prefix whose test fails on
  that rule during play. Manual `save-steps` finds no failure at rest and writes nothing.
- Check that each command runs its corresponding step and that a refused tap returns the device's
  reason.
- Break each rule in turn and check that the simulator saves a file. Run the file's test with the
  fault and after fixing it. Require a failure and then a pass.
- Run a blast where one kind of step never takes effect. Check that the blast lists that kind and
  passes.
- Replay the same steps twice online in step 8a and twice offline in step 9. Check that each pair
  ends in the same state.
- In step 15, run [the restore tests](./tests.md#restore-an-online-world-in-step-15) even when no
  random run restores a backup.
- Check that any request from the page after `up` fails the `offline` target.

## Build steps

1. **Add the `workshop` target** with [the workshop's first commands](./workshop.md#build-steps),
   and a feature map so an agent can check the CLI.
2. **Add the online `simulator` in step 8a** with
   [the device's first step](./device.md#build-steps). Until then, the services' tests make entries
   with the rules file. Include the six rules, [independent checks](./tests.md#what-to-count),
   `save-steps` and the slow folder's job. Check that both forms of `ship-update` report that
   updates are unavailable. From this step, ask an independent agent to attack each change.
3. **Add the offline world and the `offline` browser target in step 9** with the
   [offline adapters](./services.md#completely-offline). Run the same rules in the simulator. Keep
   the `offline` target and [coverage comparison](./walls.md#play-both-versions) in Chromium.
   Separately run the [offline acceptance tests](./offline-game.md#build-steps) in Chromium, Firefox
   and WebKit. Fight, loot, sell, close and reopen with the network off and compare rows in each
   browser.
4. **Add the blast in step 15 after steps 9, 13 and 14.** Exercise the commands for takeover and
   sign-out, and retry a held fight. Add both backup commands, the guards' patches and the CI runs.
   Run one world in three offline. Finish when all 9,000 runs pass (6,000 online and 3,000 offline)
   and the test named for each guard fails without it.
5. **Add content updates in step 19.** Run `ship-update --part content`. Check that the next fight
   uses the changed content, an open stage keeps its original content and the player keeps earned
   goods.
6. **Add rules updates in step 20.** Run `ship-update --part rules` with two distinct verified rules
   files. Check that the next fight follows the changed rule, an open stage keeps its original rules
   and the player keeps earned goods.
7. **Add the `live` target, the agent after each release and the `random` scenario** straight after
   the live game moves to the core. Check that CI alerts when no agent plays a release.

## Decisions

- **`bun verify` drives the core, and there is no second CLI for it.**
- **Confidence comes from attacking the core while it's built and after,** and from playing the live
  game.

## Designer's calls and assumptions

- **Run the world in a separate process.** Keep it alive between commands. Use HTTP from the web app
  so it can make calls without importing the simulator.
- **Each world runs either online or offline.** Both use the same rules. The blast can exercise the
  offline adapters without a browser. Use the `offline` browser target to check storage, workers and
  tabs.
- **Keep the files in memory** to run the blast quickly without a container. Check that saves
  survive on disk with [the SQLite tests](./sqlite.md#tests) and the `random` scenario.
- **Wringer supports targets without a browser.** In a trial with the version vers uses, a
  browserless target kept its state through startup, checks, commands and recording until shutdown.
  An attach target without endpoints ran `exec` and accepted a verdict.
- **Use boxxy to start the agent after a release.** boxxy files work for failed `main.yml` runs and
  records each attempt.
- **Check in step 8a that the world stays open between agent commands.** Use only the simulated
  clock to determine token age and expiration.

## Builder decides

- The port, how an agent picks another seed, how long `save-steps` may take to drop steps, and the
  names of the feature maps.
