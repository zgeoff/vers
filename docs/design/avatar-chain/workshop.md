# Try content and play from the command line

The workshop is a small tool that plays fights with the game's own rules. The owner and agents use
it to see what a number does before players meet it: play a build a thousand times, compare two on
the same luck, and see why one fight was lost. It also publishes the content they settle on.

The workshop says whether content is any good. [`bun verify`](./verify.md) lets an agent use what
was built, and try to break it. The test suite keeps what either one finds.

## Shape

```mermaid
flowchart LR
  O["owner or agent"] --> C["CLI, generated from the contract"]
  C -->|a call in the same process| K["workshop core"]
  K --> R["rules and engines, from the working copy"]
  K -->|content commands alone| S["ContentStore port"]
  S --> D["database"]
```

## The commands

```sh
bun workshop content pull > content.json
bun workshop content show --content-file content.json
bun workshop fight play --content-file content.json --build '{"level":5}' --pool brawler-den --difficulty 1
bun workshop fight compare --content-file content.json --second-content-file harder.json \
  --build '{"level":5}' --pool brawler-den --difficulty 1
bun workshop fight explain --content-file content.json --build '{"level":5}' --pool brawler-den \
  --difficulty 1 --seed 1 --fight 417
bun workshop content check --content-file content.json
bun workshop content publish --content-file content.json
```

The CLI prints JSON, and a table with `--human`. The generator sets the exit codes: 0 for an answer,
1 for a refusal, 2 for bad input, 3 when the database or 1Password can't be reached and 4 for a bug.

## Contracts

### The procedures

```ts
// @vers/contract-workshop. The CLI's flags, help and exit codes all come from it

const answer = await workshop.fight.play({ content, build, pool: 'brawler-den', difficulty: 1 });
// → { ran: { … }, figures: { wonPercent: { value: 87.2, margin: 2.1 }, … }, lookAt: { lost: [4, 17, 23], … } }

interface Workshop {
  readonly fight: {
    readonly play: (input: PlayInput) => PlayAnswer;
    readonly compare: (input: CompareInput) => CompareAnswer;
    readonly explain: (input: ExplainInput) => ExplainAnswer;
  };
  readonly content: {
    readonly pull: (input: { readonly version?: string }) => ContentDocument; // the live one by default
    readonly show: (input: ContentInput) => ShowAnswer;
    readonly check: (input: ContentInput) => CheckAnswer;
    readonly publish: (input: ContentInput) => { readonly version: string };
  };
}

type ContentInput = { readonly content: ContentDocument };

// what one fight needs, however many are played
interface FightInput extends ContentInput {
  readonly build: WorkshopBuild;
  readonly pool: string; // the enemy pool's ID
  readonly difficulty: number; // a whole number, 1 to 100
  readonly engine?: Engine; // later: 'events' by default. Players have 'ticks' until the switch
  readonly activity?: string; // later: whose policy sets the pay and the longest time. 'map-fight' by default
  readonly seed?: string; // '1' by default. The same seed gives the same luck
}

type Engine = 'events' | 'ticks'; // the event-by-event one, and the one with 50 ms ticks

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
  readonly moments?: number; // later: how many of the last ones to list: 50 by default, 10,000 at most
}

// in points and in uses a second, with up to three decimals. The rules fill in what is left out
interface WorkshopBuild {
  readonly level: number;
  // how far into the level its XP is, from 0 to 99. A defeat costs a tenth of that. 50 by default
  readonly intoLevelPercent?: number;
  readonly maxLife?: number;
  readonly weapon?: {
    readonly minDamage: number;
    readonly maxDamage: number;
    readonly usesPerSecond: number;
  };
}
```

Leave out a field marked "later" until [the second build step](#build-steps).

### The answers

```ts
// @vers/contract-workshop

// in every fight answer: all that it takes to get the same answer again
interface Ran {
  readonly command: string; // 'fight play'
  // the whole input without the content, with its defaults and the build's life, weapon and XP filled in
  readonly input: Json;
  readonly engine: Engine;
  readonly rulesHash: string; // of the built rules and engine that played, uncommitted changes included
  readonly commit: string | null; // null when the working copy has changes of its own
  readonly contentHashes: ReadonlyArray<string>; // SHA-256 of each side's JSON, with its keys sorted
}

// the true value lies within the margin of this one, 95 times in 100
interface Figure {
  readonly value: number;
  readonly margin: number;
}

interface Figures {
  readonly wonPercent: Figure;
  readonly secondsToWin: Figure | null; // of the fights won; null under two of them
  readonly lifeLeftPercent: Figure | null; // the same
  // of the time charged, with the start's cost once activities have one. A defeat's loss of XP counts
  readonly xpPerHour: Figure;
  readonly dropsPerHour: Figure;
  // later
  readonly damagePerFight: ReadonlyArray<Damage<Figure>>;
}

interface Damage<Points> {
  readonly by: string; // 'avatar', or an enemy's name in the content. The rest is damage to the other side
  readonly skill: string;
  readonly effect: string;
  readonly points: Points;
}

interface PlayAnswer {
  readonly ran: Ran;
  readonly figures: Figures;
  readonly ends: Readonly<Record<'death' | 'event-limit' | 'time-limit' | 'won', number>>; // event-limit is later
  // up to three fights of each kind, for explain
  readonly lookAt: { readonly lost: ReadonlyArray<number>; readonly won: ReadonlyArray<number> };
}

interface CompareAnswer {
  readonly ran: Ran;
  readonly first: Figures;
  readonly second: Figures;
  readonly bothWon: number;
  // second minus first. secondsToWin and lifeLeftPercent count only the fights that both sides won
  readonly changes: ReadonlyArray<{
    readonly figure: string;
    readonly difference: Figure;
    readonly verdict: 'higher' | 'lower' | 'no-clear-change';
  }>;
  // fights that only one side won: how many, and up to five to explain
  readonly onlyFirstWon: SomeFights;
  readonly onlySecondWon: SomeFights;
}

type SomeFights = { readonly count: number; readonly fights: ReadonlyArray<number> };

interface ExplainAnswer {
  readonly ran: Ran;
  readonly end: 'death' | 'event-limit' | 'time-limit' | 'won';
  readonly seconds: number;
  readonly waves: ReadonlyArray<{ clearedAtSeconds: number | null; lifeLeft: number }>;
  // later, down to momentsLeftOut
  readonly damage: ReadonlyArray<Damage<number>>;
  readonly moments: ReadonlyArray<Moment>; // the last of the engine's FightMoments, in points and seconds
  readonly momentsLeftOut: number;
}

interface ShowAnswer {
  readonly activities: ReadonlyArray<string>;
  readonly pools: ReadonlyArray<{ id: string; enemies: ReadonlyArray<PoolEnemy> }>;
}

interface PoolEnemy {
  readonly enemy: ContentDocument['encounter']['archetypes'][number]; // as the content writes it
  readonly weight: number;
  readonly alsoIn: ReadonlyArray<string>; // the other pools that a change to this enemy moves
}

interface CheckAnswer {
  readonly canPublish: boolean;
  readonly engine: Engine;
  readonly rulesHash: string;
  readonly failures: ReadonlyArray<{ readonly where: Place; readonly reason: string }>;
  // the place whose share won moved most comes first
  readonly places: ReadonlyArray<{
    readonly where: Place;
    readonly live: Figures | null; // null when that content has no such place
    readonly checked: Figures | null;
    readonly wonChange: Figure | null;
  }>;
}

type Place = { readonly activity: string; readonly pool: string; readonly difficulty: number };
```

### The refusals

Each one is a typed error of its procedure. Its message says what to change, and its data holds the
values that would work.

| Code               | When                                                                                                       | Data                                 |
| ------------------ | ---------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `POOL_UNKNOWN`     | The content has no such pool                                                                               | The IDs of the pools                 |
| `ACTIVITY_UNKNOWN` | The content has activities, and not this one                                                               | The IDs of the activities            |
| `FIGHT_REFUSED`    | An enemy or the build has numbers that the engine can't play, such as life under one point                 | The reason                           |
| `SIDES_EQUAL`      | `fight compare` got no second content or build                                                             | None                                 |
| `VERSION_UNKNOWN`  | `content pull` asked for a version that was never published                                                | The live version                     |
| `CONTENT_BROKEN`   | `content publish` found failures in its check                                                              | The failures                         |
| `CONTENT_STALE`    | Another content went live since the file was pulled. Pull again                                            | The version it has, and the live one |
| `RULES_NOT_LIVE`   | `content check` or `content publish` ran on rules that players don't have. Run it from the released commit | Both hashes                          |
| `VERSION_REPLACED` | A release or a new key went live during the publish. Run it again                                          | The live version                     |

### The port and the wiring

```ts
// @vers/workshop owns the port. Adapters: Postgres, in the CLI's package, and a fake for tests

interface ContentStore {
  readonly readContent: (version: string | null) => Promise<ContentDocument | 'not-found'>; // null for the live one
  readonly readLive: () => Promise<LiveVersion>;
  readonly publishContent: (
    content: ContentDocument,
    checkedUnder: LiveVersion,
  ) => Promise<
    | { readonly kind: 'published'; readonly version: string }
    | { readonly kind: 'replaced'; readonly live: LiveVersion } // checkedUnder isn't live any more
    | { readonly kind: 'stale'; readonly live: string } // another content went live
  >;
}

// a rules version's number, or today's engine version before that table exists, and its code's hash
type LiveVersion = { readonly id: string; readonly versionHash: string };

// @vers/workshop-cli: no server starts, and nothing listens
const router = createWorkshopRouter({ code, openContentStore }); // code holds the commit and its hashes

const client = createRouterClient(router);
process.exitCode = await runContractCLI({ ...cliConfig, client, version, argv, io });
```

## Constraints

**The packages:**

- The contract is `@vers/contract-workshop`, the core is `@vers/workshop` under `libs/game/`, and
  the CLI is `@vers/workshop-cli` under `apps/`. The root `workshop` script runs the CLI with plain
  `bun`.
- The core has no fight logic, no formula of the game and no number of its own. It calls the rules
  and the engine, and works out averages and margins.
- The core reaches the database through `ContentStore` alone. It imports no `server-only` package
  and nothing from Bun or Node, so a page could call the same router later. A test bundles it.
- The fight commands and `content show` need no database, account or secret.
- `content pull` and `content check` use the read-only 1Password item that the repo's scripts have.
  `content publish` alone opens an item of its own, for a database role that can add a version and
  make it live, and nothing more. The owner makes both, in a vault that no service account can read,
  so each publish waits for the owner's tap.
- Every command comes from the contract, through `@zgeoff/orpc-cli`. Commit the CLI's snapshot, with
  the test that fails when it is stale.

**What it plays:**

- Fight commands play the rules in the working copy, so a changed rule shows before it is released.
  They come from an entry point that only the workshop may import: `@vers/idle-core/workshop` for
  `ticks`, and `@vers/rules-bundle/workshop` for `events`, which pays by the avatar's rules. The
  second also exports what `buildStageInput` calls once it knows the pool and the difficulty, so
  both build a fight by the same code.
- `content check` and `content publish` play what players have: `ticks` until
  [the switch](./README.md#switching-the-game-over), and `events` from then on. They refuse when the
  working copy's version hash isn't the live one.
- Any build may fight, even one that no avatar could have. Whether an avatar may use a build is
  [the avatar's rules'](./avatar-rules.md) to say.
- An unknown ID or an extra field is refused, in the content too, and never replaced by a default.
- Fight `n` of seed `s` uses the first 16 bytes of SHA-256 over `vers/workshop-fight/v1|<s>|<n>` as
  its fight's seed. Fight 417 is then the same in every command.
- Both sides of a comparison play the same seeds. A change to an enemy's or a build's numbers keeps
  the same waves. A change to wave counts, wave sizes or a pool's weights rolls other enemies, so
  its margins are wider.

**What it says:**

- A margin is 1.96 standard errors. For a comparison, take it from the difference in each pair of
  fights. For an hourly figure, which divides two sums, use the delta method. A difference inside
  its margin is `no-clear-change`.
- When every fight ends alike, as at 0% or 100% won, the margin of the share is 300 divided by the
  number of fights, in points. The same goes for a comparison whose pairs all come out alike.
- Every number carries its unit in its name or its description. Life and damage are in points, and
  never in thousandths.
- Each description says what comes back, when to use the command, when to use another and its
  limits. An agent that has never seen vers needs nothing but `bun workshop --help`.
- `ran.input`, given back through `--input-file` with the same content added, gives the same answer
  to the byte wherever `rulesHash` is the same.

## Changing a number in the content

None of this needs a release or a code change. A pulled file names the content that is live, even
when `--version` gave it an older one's numbers.

1. Run `bun workshop content pull > content.json`. Git ignores that file. Copy it first if it holds
   changes you want, because this replaces it.
2. Change the number in the file, such as an enemy's life, and try it with the fight commands.
3. Run `bun workshop content check --content-file content.json`. Within 10 seconds, it prints each
   pool's figures beside the live ones, and every failure.
4. Run `bun workshop content publish --content-file content.json`. The owner approves it in
   1Password. It runs the check again, gives the content the next version number, makes it live and
   prints the number.
5. Reload the game, wait for the map to refresh, and start a fight yourself, because auto-retry
   keeps the old content. The status line then shows the number that the publish printed, such as
   "Content 8". When it shows the older one, stop that fight and start another.

To undo a publish, pull the older version with `--version 7`, then publish that.

**The check:**

- It plays each activity against each enemy pool, at the lowest and the highest difficulty. The
  avatar's level is the difficulty, and both contents use the same 200 seeds.
- A crash, and a fight that ends at the longest time or the event limit, are failures. The check
  then skips the other seeds for that place. Any failure stops the publish.
- Until the switch, it plays today's fight as the activity `map-fight`, whatever activities the
  content has. From the switch, it plays each fight through a start and a close. A refusal by the
  rules, content with no activities, and an opening or closing entry that could be over 32 KiB are
  then failures too.
- A release runs the core's check on the live content, with the rules file that it is about to ship.
  Before the switch, it passes content with no activities.

[Adding a row](./rules-versions.md#how-a-version-is-made) says what happens when two publishes meet.

## Commands that stay out

`game:holds` and `game:decide` belong to [the prover](./proving.md), in a `server-only` package
beside it. They decide what a real player keeps, and no fight command may touch a player. A core
that imported the prover's store could also never run in a page.

## Tests

- **The same answer again:** `ran.input` from each fight command gives the same bytes, and `explain`
  agrees with the end that `play` counted for that fight.
- **The margin:** an equal copy gives `no-clear-change` for every figure, and an enemy with twice
  the life gives a lower `wonPercent`.
- **Each refusal,** through the CLI, with its exit code and the data in the table above.
- **Honest margins:** a build that never wins gives 0% with a margin of 3 points for 100 fights. A
  change that slows every win and loses the slowest one reads as slower.
- **The Postgres store** answers `stale` and `replaced`, and a read-only address can't publish.

## Build steps

1. **The first commands** come with
   [the versions design's first step](./rules-versions.md#build-steps), on `ticks`, with none of the
   fields marked "later". A fight stops at 30 minutes of play, and pays as a defeat there. A start
   costs nothing, and life and damage are whole points. `ticks` shares one sequence of rolls, so
   changing one number moves the rest of a fight's luck, and margins are wider.
2. **The new core** comes with [the engine's third step](./engine.md#build-steps): `events`, the
   avatar's rules and the fields marked "later". An agent can then see what an activity's policy
   pays, and why a build lost, hit by hit. `--engine ticks` still plays what players have.
3. **The switch** removes `ticks` and `--engine`. Add another command only when someone needs it.

## Decisions

- **The workshop is a thin contract, a core and a generated CLI,** built from the first ticket on.
- **Impossible builds are allowed.**
- **The owner approves each publish with a tap,** so no agent publishes alone.

## Designer's calls and assumptions

- **A command takes whole content, and never a path or a version.** A page has no files, and an
  edited file has no version yet. The CLI's `--content-file` reads it.
- **The CLI calls the router in its own process, and a page can come later.** In a trial, the CLI
  ran with no server, and a page in Chromium called the same router inside itself and over HTTP.
- **The check runs from the working copy, and compares hashes.** Turned down: fetching the released
  file, which needs one more way to load rules.
- **A build starts halfway into its level.** At the start of the level, a defeat would cost nothing,
  and `xpPerHour` would flatter a build that loses.
- **1,000 fights by default.** They took 0.4 seconds on the trial engine, and should stay under a
  second. Near an even chance, the margin on the share won is then about 3 points.

## Builder decides

- How the averages are kept as fights are played, and the wording of `--human`.

## Out of scope

- A page, stored drafts and hosting. Copies of `content.json` are the drafts.
- Sweeping a number over a range, and plans for a whole run. An agent loops over `fight compare`.
