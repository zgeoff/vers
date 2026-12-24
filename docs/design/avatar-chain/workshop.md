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
  // how far into the level its XP starts, from 0 to 99. 50 by default. A defeat costs a tenth of the
  // progress it reaches, with the fight's XP added
  readonly intoLevelPercent?: number;
  readonly maxLife?: number;
  readonly weapon?: { minDamage: number; maxDamage: number; usesPerSecond: number };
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

// the true value lies within the margin of this one, about 95 times in 100. When the fights are too few
// or too alike to give a margin, there is no value either
type Figure =
  | { readonly value: number; readonly margin: number }
  | { readonly value: null; readonly reason: string }; // 'under two fights were won'

interface Figures {
  readonly wonPercent: Figure;
  readonly secondsToWin: Figure; // of the fights won
  readonly lifeLeftPercent: Figure; // the same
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
  // on every side, secondsToWin and lifeLeftPercent count only the fights that both sides won
  readonly first: Figures;
  readonly second: Figures;
  readonly bothWon: number;
  // second minus first
  readonly changes: ReadonlyArray<{
    readonly figure: string;
    readonly difference: Figure;
    readonly verdict: 'higher' | 'lower' | 'no-clear-change' | 'too-little-to-say';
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
  readonly played: ReadonlyArray<{ rulesHash: string; engine: Engine; isLive: boolean }>; // rules, live or not
  readonly failures: ReadonlyArray<{ where: Place | null; reason: string }>; // null for the whole content
  // the place whose share won moved most comes first
  readonly places: ReadonlyArray<{
    readonly where: Place;
    readonly live: Figures | null; // null when that content has no such place, or fails there
    readonly checked: Figures | null; // the same
    readonly wonChange: Figure | null; // null when either side is
  }>;
}

type Place = { rulesHash: string; activity: string; pool: string; difficulty: number };
```

### The refusals

Each one is a typed error of its procedure, with a message that says what to change.

| Code               | When                                                                                             | Data                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| `POOL_UNKNOWN`     | The content has no such pool                                                                     | The IDs of the pools                                         |
| `ACTIVITY_UNKNOWN` | The content has activities, and not this one                                                     | The IDs of the activities                                    |
| `FIGHT_REFUSED`    | An enemy or the build has numbers that the engine can't play, such as life under one point       | The reason                                                   |
| `SIDES_EQUAL`      | `fight compare` got no second content or build                                                   | None                                                         |
| `VERSION_UNKNOWN`  | `content pull` asked for a version that was never published                                      | The live version                                             |
| `CONTENT_BROKEN`   | `content publish` found failures in its check                                                    | The failures                                                 |
| `CONTENT_STALE`    | Another content went live since the file was pulled. Pull again                                  | The version it has, and the live one                         |
| `RULES_NOT_LIVE`   | `content publish` ran from a checkout whose rules aren't the live ones, before rules files exist | The commands that publish the same file from the live commit |
| `VERSION_REPLACED` | A release or a new key went live during the publish. Run it again                                | The live versions                                            |

### The port and the wiring

```ts
// @vers/workshop owns the port. Adapters: Postgres, in the CLI's package, and a fake for tests

interface ContentStore {
  readonly readContent: (version: string | null) => Promise<ContentDocument | 'not-found'>; // null for the live one
  readonly readLive: () => Promise<ReadonlyArray<LiveVersion>>; // two from versions step 6 to the switch
  readonly publishContent: (
    content: ContentDocument,
    checkedUnder: ReadonlyArray<LiveVersion>,
  ) => Promise<
    | { readonly kind: 'published'; readonly version: string }
    | { readonly kind: 'replaced'; readonly live: ReadonlyArray<LiveVersion> } // not what was checked
    | { readonly kind: 'stale'; readonly live: string } // another content went live
  >;
}

// today's row in sim_versions, and the live row of rules_versions
type LiveVersion = { readonly id: string; readonly fileHash: string };

// @vers/workshop-cli: no server starts, and nothing listens
// code holds the commit and its hashes, and loadRulesFile fetches a released file by its hash
const router = createWorkshopRouter({ code, loadRulesFile, openContentStore });
const client = createRouterClient(router);
process.exitCode = await runContractCLI({ ...cliConfig, client, version, argv, io });
```

## Constraints

**The packages:**

- The packages are the contract, `@vers/contract-workshop`, the core, `@vers/workshop` in
  `libs/game/`, and the CLI, `@vers/workshop-cli` in `apps/`. The root `workshop` script runs the
  CLI.
- The core has no fight logic, and none of the game's formulas or numbers. It calls the rules and
  the engine, and works out averages and margins.
- The core reaches the database through `ContentStore` alone. It imports no `server-only` package
  and nothing from Bun or Node, so a page could call it later. A test bundles it.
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
- `content check` plays the rules in the working copy, released or not: today's, and from
  [versions step 6](./rules-versions.md#build-steps) the avatar's rules too. From the switch, only
  the avatar's rules are left.
- `content publish` runs the same check on every live version, and writes only when all of them
  pass. From versions step 4, it plays their released files, so it works from any checkout.
- Before that step, `content publish` refuses from a checkout whose rules aren't live. It reads the
  live commit from the web app's `/health`. It then prints the commands that make a worktree at that
  commit, install it, publish the same file by its full path and remove the worktree.
- Any build may fight, even one that no avatar could have. Whether an avatar may use a build is
  [the avatar's rules'](./avatar-rules.md) to say.
- An unknown ID or an extra field is refused, in the content too, and never replaced by a default.
- Fight `n` of seed `s` uses the first 16 bytes of SHA-256 over `vers/workshop-fight/v1|<s>|<n>` as
  its fight's seed. Fight 417 is then the same in every command.
- Both sides of a comparison play the same seeds. A change to an enemy's or a build's numbers keeps
  the same waves. A change to wave counts, wave sizes or a pool's weights rolls other enemies, so
  its margins are usually wider.

**What it says:**

- A margin is 1.96 standard errors. For a comparison, take it from the difference in each pair of
  fights. For an hourly figure, which divides two sums, use the delta method. A difference inside
  its margin is `no-clear-change`.
- When every fight or every pair ends alike, as at 0% or 100% won, the margin of the share is 300
  divided by their number, in points. When nothing dropped, the margin of `dropsPerHour` is three
  drops over the hours played.
- Any other figure has no value when it rests on under two fights, or when every fight gave the
  same. Its change is then `too-little-to-say`, or `no-clear-change` when every pair was equal.
- Every number carries its unit in its name or its description. Life and damage are in points, and
  never in thousandths.
- In each command's description, say what comes back, when to use it, when to use another and its
  limits. An agent that has never seen vers needs nothing but `bun workshop --help`.
- `ran.input`, given back through `--input-file` with the same content added, gives the same figures
  wherever `rulesHash` is the same.

## Changing a number in the content

None of this needs a release or a code change. A pulled file names the content that is live, even
when `--version` gave it an older one's numbers.

1. Run `bun workshop content pull > content.json`. Git ignores that file. Copy it first if it holds
   changes you want, because this replaces it.
2. Change the number in the file, such as an enemy's life, and try it with the fight commands.
3. Run `bun workshop content check --content-file content.json`. Within 10 seconds, it prints each
   pool's figures beside the live ones, every failure, and whether its rules are live.
4. Run `bun workshop content publish --content-file content.json`. The owner approves it in
   1Password. It checks the file on what players have, makes it live under the next version number
   and prints the number. When it refuses because of the checkout, run the commands it prints.
5. Reload the game, wait for the map to refresh, and start a fight yourself, because auto-retry
   keeps the old content. The status line then shows the number that the publish printed, such as
   "Content 8". When it shows the older one, stop that fight and start another.

To undo a publish, pull the older version with `--version 7`, then publish that. When two publishes
meet, [the first one wins](./rules-versions.md#how-a-version-is-made).

**The check:**

- It plays each activity against each enemy pool, at the lowest and the highest difficulty. The
  avatar's level is the difficulty, and both contents use the same 200 seeds.
- A crash is a failure, and so is a fight that ends at the longest time or the event limit. The
  check then gives no figures for that place.
- With today's rules, it plays today's fight as the activity `map-fight`, whatever activities the
  content has. With the avatar's rules, it plays each fight through a start and a close. A refusal
  by the rules, and an opening or closing entry that could be over 32 KiB, are then failures too. So
  is content with no activities, once the switch is done.
- A release runs the core's check on the live content, with the rules file that it is about to ship.

## Commands that stay out

`bun holds` has [a contract and a CLI of its own](./proving.md#deciding-about-a-held-avatar), both
`server-only`. It decides what a real player keeps, and no workshop command may touch a player.

## Tests

- Give `ran.input` from each fight command back, and expect the same figures. Expect `explain` to
  agree with the end that `play` counted for that fight.
- Compare content with an equal copy, and expect no change. Double an enemy's life, and expect a
  lower `wonPercent`.
- Play a build that never wins 100 times, and expect 0% with a margin of 3 points. Slow every win
  and lose the slowest one, and expect both `secondsToWin` and its change to read as slower.
- Reach each refusal through the CLI, and check its exit code and its data.
- Publish with one live version and with two, from a checkout ahead of them. Expect the Postgres
  store to answer `stale` and `replaced`, and a read-only address to be refused.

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
- **Impossible builds are allowed, and so is a check on unreleased rules.**
- **A publish checks on what players have, and waits for the owner's tap,** so no agent publishes
  alone.

## Designer's calls and assumptions

- **Every command but `content pull` takes whole content.** A page has no files, and an edited file
  has no version yet. The CLI's `--content-file` reads it.
- **The CLI calls the router in its own process, and a page can come later.** In a trial, the CLI
  ran with no server, and a page in Chromium called the same router inside itself and over HTTP.
- **A build starts halfway into its level.** At the start of the level, a defeat would cost nothing,
  and `xpPerHour` would flatter a build that loses.
- **1,000 fights by default.** They took 0.4 seconds on the trial engine. Near an even chance, they
  give the share won a margin of about 3 points.

## Builder decides

- How the averages are kept as fights are played, and the wording of `--human`.

## Out of scope

- A page, stored drafts, hosting, sweeps of one number over a range, and plans for a whole run.
