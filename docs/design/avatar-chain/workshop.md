# Try content and play from the command line

The workshop is a small tool that plays fights with the game's own rules. The owner and agents use
it to see what a number does before players meet it: play a build a thousand times, compare two on
the same luck, and see why one fight was lost. It also publishes the content they settle on.

Three tools share the work, and none does another's:

- **The workshop** says whether content is any good.
- **[`bun verify`](./verify.md)** lets an agent use what was built, and try to break it: the web
  app, the workshop's CLI, and the new core inside the play simulator.
- **The test suite** keeps what either one finds. Trying something by hand proves nothing later.

## Shape

```mermaid
flowchart LR
  O["owner or agent"] --> C["CLI, generated from the contract"]
  C -->|a call in the same process| K["workshop core"]
  K --> R["rules and engine, from source"]
  K -->|content commands alone| S["ContentStore port"]
  S --> D["database"]
  P["a page, later"] -.->|the same contract| K
```

## The commands

```sh
bun workshop content pull > content.json
bun workshop fight play --content-file content.json --build '{"level":5}' --pool brawler-den --difficulty 1
bun workshop fight compare --content-file content.json --second-content-file harder.json \
  --build '{"level":5}' --pool brawler-den --difficulty 1
bun workshop fight explain --content-file content.json --build '{"level":5}' --pool brawler-den \
  --difficulty 1 --seed 1 --fight 417
bun workshop content check --content-file content.json
bun workshop content publish --content-file content.json
```

The CLI prints JSON, and a table with `--human`. The generator sets the exit codes: 0 for an answer,
1 for a refusal, 2 for bad input, 3 when the database can't be reached and 4 for a bug.

## Contracts

### The procedures

```ts
// @vers/contract-workshop. The CLI's flags, help and exit codes all come from it

const answer = await workshop.fight.play({
  content,
  build: { level: 5 },
  pool: 'brawler-den',
  difficulty: 1,
});
// → { ran: { … }, figures: { wonPercent: { value: 87.2, margin: 2.1 }, … }, lookAt: { lost: [4, 17, 23], … } }

interface Workshop {
  readonly fight: {
    readonly play: (input: PlayInput) => PlayAnswer;
    readonly compare: (input: CompareInput) => CompareAnswer;
    readonly explain: (input: ExplainInput) => ExplainAnswer;
  };
  readonly content: {
    readonly pull: (input: { readonly version?: string }) => ContentDocument; // the live one by default
    readonly check: (input: { readonly content: ContentDocument }) => CheckAnswer;
    readonly publish: (input: { readonly content: ContentDocument }) => {
      readonly version: string;
    };
  };
}

// what one fight needs, however many are played
interface FightInput {
  readonly content: ContentDocument;
  readonly build: WorkshopBuild;
  readonly pool: string; // the enemy pool's ID
  readonly difficulty: number; // 1 to 100
  readonly activity?: string; // whose policy sets the pay and the longest time; 'map-fight' by default
  readonly seed?: string; // '1' by default. The same seed gives the same luck
}

interface PlayInput extends FightInput {
  readonly fights?: number; // 100 to 10,000, and 1,000 by default
}

// the second side takes whatever it leaves out from the first
interface CompareInput extends PlayInput {
  readonly secondContent?: ContentDocument;
  readonly secondBuild?: WorkshopBuild;
}

interface ExplainInput extends FightInput {
  readonly fight: number; // counted from 0, as the other answers number them
  readonly moments?: number; // how many of the last ones to list: 50 by default, 10,000 at most
}

// in points and in uses a second, with up to three decimals. The rules fill in what is left out
interface WorkshopBuild {
  readonly level: number;
  readonly maxLife?: number;
  readonly weapon?: {
    readonly minDamage: number;
    readonly maxDamage: number;
    readonly usesPerSecond: number;
  };
}
```

### The answers

```ts
// @vers/contract-workshop

// in every fight answer: all that it takes to get the same answer again
interface Ran {
  readonly input: Json; // the whole input with its defaults filled in, and without the content
  readonly contentHashes: ReadonlyArray<string>; // SHA-256 of each side's JSON, with its keys sorted
  readonly commit: string; // the code that played the fights
  readonly hasLocalChanges: boolean; // true means the commit alone can't repeat it
}

// the true value lies within the margin of this one, 95 times in 100
interface Figure {
  readonly value: number;
  readonly margin: number;
}

interface Figures {
  readonly wonPercent: Figure;
  readonly secondsToWin: Figure | null; // of the fights won; null when none was
  readonly lifeLeftPercent: Figure | null; // of the fights won
  readonly xpPerHour: Figure; // of the time charged, a fight's start cost included
  readonly dropsPerHour: Figure;
  readonly damagePerFight: ReadonlyArray<{
    readonly by: string; // 'avatar', or an enemy's name in the content
    readonly skill: string;
    readonly effect: string;
    readonly points: Figure;
  }>;
}

interface PlayAnswer {
  readonly ran: Ran;
  readonly figures: Figures;
  readonly ends: Readonly<Record<'death' | 'event-limit' | 'time-limit' | 'won', number>>;
  // up to three fights of each kind, for explain
  readonly lookAt: { readonly lost: ReadonlyArray<number>; readonly won: ReadonlyArray<number> };
}

interface CompareAnswer {
  readonly ran: Ran;
  readonly first: Figures;
  readonly second: Figures;
  // second minus first, for each figure that both sides have
  readonly changes: ReadonlyArray<{
    readonly figure: string;
    readonly difference: Figure;
    readonly verdict: 'higher' | 'lower' | 'no-clear-change';
  }>;
  // fights that only one side won: how many, and up to five to explain
  readonly onlyFirstWon: { readonly count: number; readonly fights: ReadonlyArray<number> };
  readonly onlySecondWon: { readonly count: number; readonly fights: ReadonlyArray<number> };
}

interface ExplainAnswer {
  readonly ran: Ran;
  readonly end: 'death' | 'event-limit' | 'time-limit' | 'won';
  readonly seconds: number;
  readonly waves: ReadonlyArray<{
    readonly clearedAtSeconds: number | null;
    readonly lifeLeft: number;
  }>;
  readonly damage: ReadonlyArray<{
    readonly by: string;
    readonly to: string;
    readonly skill: string;
    readonly points: number;
  }>;
  readonly moments: ReadonlyArray<Moment>; // the last ones of the engine's report, in points and seconds
  readonly momentsLeftOut: number;
}

interface CheckAnswer {
  readonly canPublish: boolean;
  readonly failures: ReadonlyArray<{
    readonly activity: string;
    readonly pool: string;
    readonly difficulty: number;
    readonly reason: string;
  }>;
  readonly live: CheckFigures | null; // null when the live content has nothing to play
  readonly checked: CheckFigures | null;
}

interface CheckFigures {
  readonly wonPercent: number;
  readonly secondsPerFight: number;
  readonly xpPerHour: number;
  readonly dropsPerHour: number;
}
```

`Moment` is `FightMoment`, from [the engine's design](./engine.md#the-report-of-a-fight), with its
microseconds and thousandths turned into seconds and points.

### The refusals

Each one is a typed error of its procedure. Its message says what to change, and its data holds the
values that would work.

| Code               | When                                                              | Data                                 |
| ------------------ | ----------------------------------------------------------------- | ------------------------------------ |
| `POOL_UNKNOWN`     | The content has no such pool                                      | The IDs of the pools                 |
| `ACTIVITY_UNKNOWN` | The content has activities, and not this one                      | The IDs of the activities            |
| `FIGHT_REFUSED`    | The engine refuses the fight, such as for an enemy's life         | The engine's reason                  |
| `SIDES_EQUAL`      | `fight compare` got no second content or build                    | None                                 |
| `VERSION_UNKNOWN`  | `content pull` asked for a version that was never published       | The live version                     |
| `CONTENT_BROKEN`   | `content publish` found failures in its check                     | The failures                         |
| `CONTENT_STALE`    | Another content went live since the file was pulled. Pull again   | The version it has, and the live one |
| `VERSION_REPLACED` | A release or a new key went live during the publish. Run it again | The live version                     |

### The port and the wiring

```ts
// @vers/workshop owns the port. Adapters: Postgres, in the CLI's package, and a fake for tests

interface ContentStore {
  readonly readContent: (version: string | null) => Promise<ContentDocument | 'not-found'>; // null for the live one
  readonly publishContent: (content: ContentDocument) => Promise<
    | { readonly kind: 'published'; readonly version: string }
    | { readonly kind: 'replaced'; readonly live: number } // a release or a key took the next number
    | { readonly kind: 'stale'; readonly live: string } // another content went live
  >;
}

// @vers/workshop-cli: no server starts, and nothing listens
const router = createWorkshopRouter({ code, openContentStore }); // code is the commit and its local changes

process.exitCode = await runContractCLI({
  ...cliConfig,
  version,
  argv,
  io,
  client: createRouterClient(router),
});
```

## Constraints

**The packages:**

- The contract is `@vers/contract-workshop`, the core is `@vers/workshop` under `libs/game/`, and
  the CLI is `@vers/workshop-cli` under `apps/`. The root `workshop` script runs the CLI with plain
  `bun`.
- The core has no fight logic, no formula of the game and no number of its own. It calls the rules
  and the engine, and works out averages and margins.
- The core reaches the database through `ContentStore` alone. It imports no `server-only` package
  and nothing from Bun or Node, and a test bundles it for a browser. A page could then call the same
  router inside itself, or over HTTP.
- `openContentStore` runs at the first content command. A fight command needs no database, account
  or secret.
- Every command comes from the contract, through `@zgeoff/orpc-cli`. Commit the CLI's snapshot, with
  the test that fails when it is stale.

**What it plays:**

- Fight commands play the rules in the working copy, so a changed rule shows before it is released.
  They come from an entry point that only the workshop may import: `@vers/idle-core/workshop` for
  today's fights, and `@vers/rules-bundle/workshop` once that package exists.
- `content check` plays the released file, which the CLI passes in, because players will run that.
- Any build may fight, even one that no avatar could have. Whether an avatar may use a build is
  [the avatar's rules'](./avatar-rules.md) to say.
- An unknown ID or an extra field is refused, and never replaced by a default.
- Fight `n` of seed `s` uses the first 16 bytes of SHA-256 over `vers/workshop-fight/v1|<s>|<n>` as
  its fight's seed. Fight 417 is therefore the same fight in every command, whatever number was
  asked for.
- Both sides of a comparison play the same seeds. [The rolls'](./engine-effects.md#constraints) own
  sequences keep the rest of a fight's luck still when one part of it changes.
- 1,000 fights take about a second on the owner's machine.

**What it says:**

- A margin is 1.96 standard errors. For a comparison, take it from the difference in each pair of
  fights. For an hourly figure, which divides two sums, use the delta method. A difference inside
  its margin is `no-clear-change`.
- Every number carries its unit in its name or its description. Life and damage are in points, and
  never in thousandths.
- Each procedure's description says what it returns, when to use it, when to use another and its
  limits. An agent that has never seen vers starts from `bun workshop --help`, and needs no other
  doc.
- `ran.input`, given back through `--input-file` with the same content added, on the same commit,
  gives the same answer to the byte.

## Changing a number in the content

None of this needs a release or a code change. The commands read the database's address from
1Password.

1. Run `bun workshop content pull > content.json`. Git ignores that file. Copy it first if it holds
   changes you want, because this replaces it.
2. Change the number in the file, such as an enemy's life, and try it with the fight commands.
3. Run `bun workshop content check --content-file content.json`. Within 10 seconds, it prints the
   live content beside yours, and every failure.
4. Run `bun workshop content publish --content-file content.json`. It runs the check again, gives
   the content the next version number, makes it live and prints the number.
5. Reload the game, wait for the map to refresh, and start a fight yourself. Auto-retry keeps the
   old content for every fight that it starts.
6. Compare the version in the game's status line, such as "Content 8", with the number that the
   publish printed. If you started before the map had refreshed, the line shows the older number.
   Stop that fight and start another.

To undo a publish, pull the older version with `--version 7`, then publish that.

**The check:**

- It plays each activity through a start and a close, against each enemy pool, at the lowest and the
  highest difficulty. The avatar's level is the difficulty, and both contents use the same 20 seeds.
- A failure is a start or a close that the rules refuse, a crash, or a fight that ends at the
  longest time or the event limit. The check then skips the other seeds for that pool and
  difficulty.
- A largest possible fight whose opening or closing entry would be over 32 KiB is a failure too.
- Content with no activities passes with nothing played. Any failure stops the publish.
- A release runs the same check, from the core.

[Adding a row](./rules-versions.md#how-a-version-is-made) says what happens when two publishes meet.

## Commands that stay out

`game:holds` and `game:decide` belong to [the prover](./proving.md), in a `server-only` package
beside it. They decide what a real player keeps, so they need the live database and a person's
judgement. An agent may run any fight command as often as it likes, which holds only while no
command there can touch a player. The core could also never run in a page if it imported the
prover's store.

## Tests

- **The same answer again:** `ran.input` from each fight command gives the same bytes, and `explain`
  agrees with the end that `play` counted for that fight.
- **The margin:** content compared with an equal copy gives `no-clear-change` for every figure, and
  an enemy with twice the life gives a lower `wonPercent`.
- **Each refusal,** through the CLI, with its exit code and the data in the table above.
- **The core in a browser bundle,** which imports nothing from Bun or Node.

## Build steps

The workshop starts with the first ticket, and each later step adds what it built. Add a command
only when someone needs it.

| When this is done                                                         | An agent can drive                                                                                                     |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| [Versions](./rules-versions.md#build-steps), step 1                       | Every workshop command, on today's engine, and [the `workshop` target](./verify.md#check-the-workshop) of `bun verify` |
| [The avatar's rules](./avatar-rules.md#build-steps), step 6               | Pay by the new rules, and `--activity`                                                                                 |
| [Versions](./rules-versions.md#build-steps), step 6                       | `content check` on the released rules file                                                                             |
| [The engine](./engine.md#build-steps), step 3                             | Fights on the new engine, with `damagePerFight`, and the damage and moments of `fight explain`                         |
| [The device](./device.md#build-steps), step 1, with the first whole fight | The [`simulator` target](./verify.md#the-commands), with the commands that land with it                                |
| [The device](./device.md#build-steps), step 3                             | The rest of that target's commands                                                                                     |

Until the engine's third step, leave `damagePerFight`, `damage` and the moments out of the contract,
with `event-limit` and `--moments`. `explain` then says how the fight ended, when each wave was
cleared and the life left. Until the content has activities, a fight stops at 30 minutes of play and
pays by today's rules, and `--activity` isn't there. Today's engine shares one sequence of rolls, so
a change moves the rest of a fight's luck too, and margins are wider.

## Decisions

- **The workshop is a thin contract, a core and a CLI generated from the contract,** built as part
  of this work from its first ticket.
- **`bun verify` checks the workshop, and never drives it for design work.**
- **The commands start with the least that is useful.**
- **Impossible builds are allowed.**

## Designer's calls and assumptions

- **A command takes whole content, and never a path or a version.** A page has no files, and an
  edited file has no version yet. The CLI's `--content-file` reads it.
- **The CLI calls the router in its own process.** In a trial, the generated CLI ran this way with
  no server. A refusal gave exit code 1 with its data, and bad input gave 2 with the flag to fix.
- **A page can come later with no change to the contract.** In the trial, a page in Chromium called
  the same router inside itself, and called it over HTTP. Both gave the same answers and refusals.
- **1,000 fights by default.** They took 0.4 seconds on the trial engine. Near an even chance, the
  margin on the share won is then about 3 points.

## Builder decides

- How the averages are kept as fights are played, the wording of `--human`, and how the CLI gets the
  released file.

## Out of scope

- A page, stored drafts and hosting. Copies of `content.json` are the drafts.
- Sweeping a number over a range. An agent loops over `fight compare`.
- A build that changes during a run, and a plan for a whole run. Add them with longer runs.
