# Try content in the workshop

The workshop plays fights with the game's own rules. The owner and agents use it to see what a
number does before players meet it: play a build a thousand times, compare two on the same luck, and
see why one fight was lost. It also publishes the content they settle on. A command line and a page
sit on one core, and give the same answers.

Use the workshop to find out whether content is any good. An agent uses [`bun verify`](./verify.md)
to try what was built, and to break it. The test suite keeps what either one finds.

## Shape

```mermaid
flowchart LR
  O["owner or agent"] --> C["CLI, generated from the contract"]
  O --> W["page on this computer"]
  C -->|a call in the same process| K["modules/workshop"]
  W --> K
  K -->|save and read drafts| F["drafts-disk"]
  K --> R["rules and engine, from the working copy"]
  K -->|pull, check and publish| S["ContentStore port"]
  S --> D["game service, or game.db in memory"]
```

## The commands

```sh
bun workshop content pull > content.json
bun workshop content show --content-file content.json
bun workshop fight play --content-file content.json --build '{"level":5}' --pool woods --difficulty 1
bun workshop fight compare --content-file content.json --second-content-file harder.json \
  --build '{"level":5}' --pool woods --difficulty 1
bun workshop fight explain --content-file content.json --build '{"level":5}' --pool woods \
  --difficulty 1 --seed 1 --fight 417
bun workshop fight sweep --content-file content.json --build '{"level":5}' --pool woods \
  --difficulty 1 --change '{"path":"encounter.archetypes.wolf.baseLife","from":10,"to":30,"steps":5}'
bun workshop draft save --name harder-wolves --content-file content.json
bun workshop content check --content-file content.json
bun workshop content publish --content-file content.json
bun workshop page # opens the page, from this checkout
bun workshop page --live # the same, on the live game
```

The CLI prints JSON, and a table with `--human`. The generator sets the exit codes: 0 for an answer,
1 for a refusal, 2 for bad input, 3 when the game service or 1Password can't be reached and 4 for a
bug.

## Contracts

### The procedures

```ts
// libs/workshop-contract. The CLI's flags, help and exit codes all come from it, and the page calls it

const answer = await workshop.fight.play({ content, build, pool: 'woods', difficulty: 1 });
// → { ran: { … }, figures: { wonPercent: { value: 87.2, margin: 2.1 }, … }, lookAt: { lost: [4, 17, 23], … } }

interface Workshop {
  readonly fight: {
    readonly play: (input: PlayInput) => PlayAnswer;
    readonly compare: (input: CompareInput) => CompareAnswer;
    readonly explain: (input: ExplainInput) => ExplainAnswer;
    readonly sweep: (input: SweepInput) => SweepAnswer;
  };
  readonly draft: {
    readonly list: () => ReadonlyArray<{ name: string; savedAtMs: number }>;
    readonly read: (input: { readonly name: string }) => ContentDocument;
    readonly save: (input: ContentInput & { readonly name: string }) => {
      readonly savedAtMs: number;
    };
    readonly remove: (input: { readonly name: string }) => { readonly kind: 'removed' };
  };
  readonly content: {
    readonly status: (input: WhichGame) => { game: string; contentVersion: string };
    // the version that is live by default
    readonly pull: (input: WhichGame & { readonly contentVersion?: string }) => ContentDocument;
    readonly show: (input: ContentInput) => ShowAnswer;
    readonly check: (input: ContentInput & WhichGame) => CheckAnswer;
    readonly publish: (input: ContentInput & WhichGame) => { game: string; version: string };
  };
}

interface WhichGame {
  readonly live?: boolean; // reaches the live game in place of the one on this computer
}

type ContentInput = { readonly content: ContentDocument };

// what one fight needs, however many are played
interface FightInput extends ContentInput {
  readonly build: WorkshopBuild;
  readonly pool: string; // the enemy pool's ID
  readonly difficulty: number; // a whole number, 1 to 100
  readonly activity?: string; // whose policy sets the encounter and the longest time. The first one by default
  readonly stage?: number; // of the activity's run, counted from 1. 1 by default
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

// one number of the content or the build, over a range. The same luck at each value
interface SweepInput extends PlayInput {
  readonly change: {
    readonly path: string; // 'encounter.archetypes.wolf.baseLife'. A list's member goes by its id or name
    readonly from: number;
    readonly to: number;
    readonly steps: number; // 2 to 20 values, the two ends included
  };
}

interface ExplainInput extends FightInput {
  readonly fight: number; // counted from 0, as the other answers number them
  readonly moments?: number; // how many of the last ones to list: 50 by default, 10,000 at most
}

// the rules give the level's own lines, the starting weapon and its skill
interface WorkshopBuild {
  readonly level: number;
  // how far into the level its XP starts, from 0 to 99. 50 by default. A defeat costs a tenth of the
  // progress it reaches, with the fight's XP added
  readonly intoLevelPercent?: number;
  // the items worn, by the slot's ID, as { weapon: { base: 'rusty-sword', affixes: ['keen'] } }
  readonly worn?: Readonly<Record<string, { base: string; affixes?: ReadonlyArray<string> }>>;
  // added to the rules' own, in each stat's unit, as { stat: 'fight/life', amount: 50_000 }
  readonly lines?: ReadonlyArray<StatLine>;
  readonly skills?: ReadonlyArray<Skill>; // in place of the rules' own
}
```

`StatLine` and `Skill` are [the engine's](./engine-effects.md#contracts).

### The answers

```ts
// libs/workshop-contract

// in every fight answer: all that it takes to get the same answer again
interface Ran {
  readonly command: string; // 'fight play'
  // the whole input without the content, with its defaults filled in
  readonly input: Json;
  readonly rulesHash: string; // of the built rules and engine that played, uncommitted changes included
  readonly commit: string | null; // null when the working copy has changes of its own
  readonly contentHashes: ReadonlyArray<string>; // SHA-256 of each side's JSON, with its keys sorted
}

// the true value lies within the margin of this one, about 95 times in 100. When the fights are too few
// or too alike to give a margin, there is no value either
type Estimate =
  | { readonly value: number; readonly margin: number }
  | { readonly value: null; readonly reason: string }; // 'under two fights were won'

interface Figures {
  readonly wonPercent: Estimate;
  readonly secondsToWin: Estimate; // of the fights won
  readonly lifeLeftPercent: Estimate; // the same
  // of the time charged, with the start's cost. A defeat's loss of XP counts
  readonly xpPerHour: Estimate;
  readonly dropsPerHour: Estimate; // of items and counted things, by their chances, with no mark
  readonly damagePerFight: ReadonlyArray<DamageDone<Estimate>>;
}

interface DamageDone<Points> {
  readonly by: string; // 'avatar', or an enemy's kind. The rest is damage to the other side
  readonly from: string; // the skill of a hit, or the effect that hurt
  readonly points: Points; // the life that it took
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
  // on every side, secondsToWin and lifeLeftPercent count only the fights that both sides won
  readonly first: Figures;
  readonly second: Figures;
  readonly bothWon: number;
  // second minus first
  readonly changes: ReadonlyArray<{
    readonly figure: string;
    readonly difference: Estimate;
    readonly verdict: 'higher' | 'lower' | 'no-clear-change' | 'too-little-to-say';
  }>;
  // fights that only one side won: how many, and up to five to explain
  readonly onlyFirstWon: SomeFights;
  readonly onlySecondWon: SomeFights;
}

interface SweepAnswer {
  readonly ran: Ran;
  readonly points: ReadonlyArray<{ readonly value: number; readonly figures: Figures }>; // in order
}

type SomeFights = { readonly count: number; readonly fights: ReadonlyArray<number> };

interface ExplainAnswer {
  readonly ran: Ran;
  readonly end: 'death' | 'event-limit' | 'time-limit' | 'won';
  readonly seconds: number;
  readonly lifeLeft: number;
  readonly arrivals: ReadonlyArray<{ group: number; atSeconds: number; lifeLeft: number }>;
  readonly damage: ReadonlyArray<DamageDone<number>>;
  // the last of what the engine tells a listener, in points and seconds
  readonly moments: ReadonlyArray<ExplainedMoment>;
  readonly momentsLeftOut: number;
}

interface ShowAnswer {
  readonly activities: ReadonlyArray<string>;
  readonly pools: ReadonlyArray<{ id: string; enemies: ReadonlyArray<PoolEnemy> }>;
  // what each slot takes
  readonly slots: ReadonlyArray<{ id: string; title: string; items: ReadonlyArray<SlotItem> }>;
}

interface SlotItem {
  readonly name: string; // its base
  readonly title: string;
  readonly mostAffixes: number;
  readonly affixes: ReadonlyArray<{ name: string; title: string }>; // the ones that fit it
}

interface PoolEnemy {
  readonly enemy: ContentDocument['encounter']['archetypes'][number]; // as the content writes it
  readonly weight: number;
  readonly alsoIn: ReadonlyArray<string>; // the other pools that a change to this enemy moves
}

interface CheckAnswer {
  readonly game: string; // the game whose live content it compared with, such as "the live game"
  readonly rulesHash: string;
  readonly isLive: boolean; // whether players have these rules
  readonly failures: ReadonlyArray<{ where: Place | null; reason: string }>; // null for the whole content
  // the place whose share won moved most comes first
  readonly places: ReadonlyArray<{
    readonly where: Place;
    readonly live: Figures | null; // null when that content has no such place, or fails there
    readonly checked: Figures | null; // the same
    readonly wonChange: Estimate | null; // null when either side is
  }>;
}

type Place = { activity: string; stage: number; pool: string; difficulty: number };
```

### The refusals

Each one is a typed error of its procedure, with a message that says what to change.

| Code               | When                                                                                       | Data                                 |
| ------------------ | ------------------------------------------------------------------------------------------ | ------------------------------------ |
| `POOL_UNKNOWN`     | The content has no such pool                                                               | The IDs of the pools                 |
| `ACTIVITY_UNKNOWN` | The content has activities, and not this one                                               | The IDs of the activities            |
| `STAGE_UNKNOWN`    | The activity's run has fewer stages                                                        | How many it has                      |
| `FIGHT_REFUSED`    | An enemy or the build has numbers that the engine can't play, such as life under one point | The reason                           |
| `SIDES_EQUAL`      | `fight compare` got no second content or build                                             | None                                 |
| `CHANGE_UNKNOWN`   | `fight sweep` got a path that isn't a number in the content or the build                   | The closest paths                    |
| `DRAFT_UNKNOWN`    | No draft has that name                                                                     | The names of the drafts              |
| `VERSION_UNKNOWN`  | `content pull` asked for a version that was never published                                | The live version                     |
| `CONTENT_BROKEN`   | `content publish` found failures in its check                                              | The failures                         |
| `CONTENT_STALE`    | Another content went live since the file was pulled. Pull again                            | The version it has, and the live one |
| `VERSION_REPLACED` | A release went live during the publish. Run it again                                       | The live version                     |

### The port and the wiring

```ts
// modules/workshop declares both ports. A small client of libs/game-contract in each app fills this one,
// and a test fills it with the game's own code on SQLite in memory

interface ContentStore {
  readonly readContent: (version: string | null) => Promise<ContentAnswer>; // null for the live one
  readonly readLive: () => Promise<LiveVersion>;
  readonly publishContent: (
    content: ContentDocument, // its contentVersion names the content that was live at the pull
    checkedAgainst: number, // the live rules version that the check used
  ) => Promise<PublishAnswer>;
}

type ContentAnswer =
  | { readonly kind: 'found'; readonly content: ContentDocument }
  | { readonly kind: 'not-found' };

type PublishAnswer =
  | { readonly kind: 'published'; readonly version: string }
  | { readonly kind: 'replaced'; readonly live: LiveVersion } // not what was checked
  | { readonly kind: 'stale'; readonly live: string }; // another content went live

interface LiveVersion {
  readonly number: number;
  readonly fileHash: string;
  readonly contentVersion: string;
}

// adapters/drafts-disk fills it, with one JSON file for each draft in a folder that Git ignores
interface Drafts {
  readonly list: () => Promise<ReadonlyArray<SavedDraft>>;
  readonly read: (name: string) => Promise<Record<string, unknown> | null>;
  readonly write: (name: string, content: ContentDocument) => Promise<SavedDraft>;
  readonly remove: (name: string) => Promise<void>;
}

type SavedDraft = { readonly name: string; readonly savedAtMs: number };

// startWorkshop, in modules/workshop, wires the parts for both apps. Each app passes its own adapters
// code holds the commit and the hash of the rules that the fight commands play, readFileHash gives the
// hash of the file that this checkout would release, and loadRulesFile loads a game's file by its
// hash. game and liveGame each hold a name, a ContentStore and a read of the game's rules files
const router = createWorkshopRouter({
  code,
  drafts,
  game,
  liveGame,
  readFileHash,
  loadRulesFile,
  writeNote,
});

// apps/workshop-cli
const client = createRouterClient(router);
process.exitCode = await runContractCLI({ ...cliConfig, client, version, argv, io });
```

The game service has a command for each of the three calls. In one transaction, `publishContent`
answers `stale` when the document's `contentVersion` isn't the live one. It answers `replaced` when
`checkedAgainst` isn't. Otherwise it adds a rules version, and the content's next number, with
[`addVersion`](./rules-versions.md#the-tables).

## Constraints

**The packages:**

- `modules/workshop` holds the core, and `libs/workshop-contract` the calls. `apps/workshop-cli` and
  `apps/workshop-web` are two thin apps on top. Nothing in the game knows that the workshop exists.
- The core has no fight logic, and none of the game's formulas or numbers. It calls the rules and
  the engine, and works out averages and margins.
- The core reaches the content through `ContentStore` and drafts through `Drafts`. It imports
  nothing from Bun or Node, so that the page can run it.
- The fight commands and `content show` need no service, account or secret.
- The other content commands use a game in the `.workshop` folder on this computer. Add `--live` to
  reach the live game. `bun workshop page --live` opens the page on it.
- With `--live`, the program calls the game as [`operator`](./service-calls.md#constraints), so
  agents publish freely. At the first call, it reads the operator's key from 1Password with `op`,
  keeps it in memory and opens the game's private port with `flyctl`. It closes the port when it
  ends.
- Each pull, check and publish names the game that it reaches on stderr, for a refusal too. Each
  check and publish names it in its answer as well.
- Every command comes from the contract, through `@zgeoff/orpc-cli`. Commit the CLI's snapshot, with
  the test that fails when it is stale.

**What it plays:**

- Fight commands play the rules in the working copy, so a changed rule shows before it is released.
  They use the general parts that `modules/rules` exports: `buildEncounter`, which `buildStageInput`
  also calls, and `createStage` with a listener.
- `content check` plays the rules in the working copy, released or not.
- `content publish` checks the new content on the released file that players have, from any
  checkout, and writes only when it passes. It plays none of the live content.
- Any build may fight, even one that no avatar could have. Whether an avatar may use a build is
  [the avatar's rules'](./avatar-rules.md) to say.
- A build's worn items take their lines from the content, so a change to a base or an affix changes
  the fight. An affix counts at the middle of its range, rounded down.
- A build may wear any base that its slot takes, with any affixes of the content. An item that the
  slot doesn't take is refused, because the game would take it off. The page offers only the affixes
  that fit an item, up to the most that it can have.
- An unknown ID or an extra field is refused, in the content too, and never replaced by a default.
- Fight `n` of seed `s` uses the first 16 bytes of SHA-256 over `vers/workshop-fight/v1|<s>|<n>` as
  its fight's seed. Fight 417 is then the same in every command.
- Both sides of a comparison play the same seeds. A change to an enemy's or a build's numbers keeps
  the same enemies. A change to how many enemies come or to a pool's weights rolls other ones, so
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
- Every number in an answer carries its unit in its name or its description. Life and damage are in
  points, and never in thousandths. Only the amount of a stat line is in the stat's own unit.
- In each command's description, say what comes back, when to use it, when to use another and its
  limits. An agent that has never seen vers needs nothing but `bun workshop --help`.
- `ran.input`, given back through `--input-file` with the same content added, gives the same figures
  wherever `rulesHash` is the same.

## The page

The page is for tuning by hand. It runs from the repo on this computer, and shows the same answers
as the CLI.

- Edit a draft's numbers in a form, and see the figures beside the live content's within a second or
  two.
- Pick a number and a range, and see each figure as a line over that range, with its margin.
- Watch one fight play, and step through its moments.
- Save, name, open and delete drafts. The CLI reads the same ones.
- Dress the avatar in real items, so that a change to a sword changes the fight.
- Publish, with the check's answer shown first. Each answer says which game it came from.

`apps/workshop-web` serves the page from a small local server that listens on this computer alone.
Fights run in a worker in the page. The server fills the ports for drafts and content.

## Changing the content

None of this needs a release or a code change. Sign in with `op` and `fly auth login` first. To try
the steps on the game on this computer, leave out `--live`. A pulled file's `contentVersion` names
the content that is live, even when `--content-version` gave it an older one's numbers. A publish
can therefore undo a change, and never overwrites one that the file's author didn't see.

1. If `content.json` holds changes that you want, copy it, because the next command replaces it. Run
   `bun workshop content pull --live > content.json`. Git ignores that file.
2. Change the number in the file, such as an enemy's life, and try it with the fight commands.
3. Run `bun workshop content check --live --content-file content.json`. Expect: each pool's figures
   beside the live ones, every failure, and whether the rules in the working copy are live.
4. Run `bun workshop content publish --live --content-file content.json`. The command checks the
   file on what players have and makes it live under the next version number. Expect: the number,
   and "the live game".
5. Reload the game, wait for the map to refresh, and start a fight. Each start uses the newest
   version that the device can start with. Open the Game tab of the settings. Expect: the number
   that the publish printed, such as "Content 8". When the tab shows an older one, check the
   connection, then stop that fight and start another.

To change content together with the rules that it needs, edit the repo's content instead.
[The next release](./rules-versions.md#content-in-a-release) puts the change into the live content
and keeps what was published.

### Publishing

The game and the workshop read one kind of content file, and content is apart from what tests
record. To undo a publish on the live game, pull the older version with `--live` and
`--content-version 7`, then publish that file with `--live`. When two publishes meet,
[the first one wins](./rules-versions.md#how-a-version-is-made).

**The check:**

- It plays each stage of each activity against each enemy pool, at the lowest and the highest
  difficulty. The avatar's level is the difficulty, and both contents use the same 200 seeds.
- A crash is a failure, and so is a fight that ends at the longest time or the event limit. The
  check then gives no figures for that place.
- It plays each fight through a start and a close. A refusal by the rules is a failure. So is an
  opening or closing entry that could be over 32 KiB, and so is content with no activities.
- It refuses [what the items design lists](./items.md#constraints).
- A release plays the same starts and closes on the content that the game will have, with the rules
  file that it is about to ship. It plays none of the fights behind the figures, and uses no code of
  the workshop's.

## Commands that stay out

`bun holds` and `bun fights` are in [`apps/operator-cli`](./proving.md#held-avatars), because no
workshop command may touch a player.

## Tests

- Give `ran.input` from each fight command back, and expect the same figures. Expect `explain` to
  agree with the end that `play` counted for that fight.
- Compare content with an equal copy, and expect no change. Double an enemy's life, and expect a
  lower `wonPercent`.
- Play a build that never wins 100 times, and expect 0% with a margin of 3 points. Slow every win
  and lose the slowest one, and expect both `secondsToWin` and its change to read as slower.
- Reach each refusal through the CLI, and check its exit code and its data.
- Publish from a checkout ahead of the live version. Run the port's tests on the game's own code:
  `replaced`, and `stale` for a file pulled before another publish and checked after it.
- Wear a sword, double its damage, and expect a higher `wonPercent`. Publish a change to a sword
  from the page, and expect it on the next sword that drops.
- Sweep a wolf's life upwards, and expect `wonPercent` to fall. Expect each point to equal `play`
  with that value. Save a draft from the page, and read it from the CLI.
- Explain a fight that was lost, and add up what its moments say the avatar lost and recovered.
  Expect the life it had at the end.

## Decisions

- **The workshop CLI and page call the same core.**
- **Impossible builds are allowed, and so is a check on unreleased rules.**
- **A publish checks on what players have.**

## Designer's calls and assumptions

- **Every command that plays, checks or publishes takes whole content,** because an edited file has
  no version yet.
- **Both apps call the router in their own process.** In a trial, the CLI ran with no server, and a
  page in Chromium called the same router inside itself.
- **A build starts halfway into its level.** At the start of the level, a defeat would cost nothing,
  and `xpPerHour` would flatter a build that loses.
- **1,000 fights by default.** Near an even chance, the share won then has a margin of 3 points.
- **A build's extra strength is stat lines,** as gear and passives are. The workshop can then try
  whatever an item can do to a fight, before the item exists. For an item that the content has, use
  `worn` instead.

## Builder decides

- How the averages are kept as fights are played, and the wording of `--human`.

## Out of scope

- Hosting the page, and plans for a whole run.
