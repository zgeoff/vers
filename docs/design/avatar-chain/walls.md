# Refuse a change that breaks a boundary

Hundreds of agents change vers at once, and nobody reads most of what they write. Each boundary on
[the page](./architecture.md) is therefore a type, a lint rule or a check that fails with a message.
The message names the rule and says what to do instead. The shared tooling holds most of them, and
vers adds only the few checks that no shared one covers.

Read this doc when a rule refuses your change, or before you change a rule.
[Where does this live?](./architecture.md#where-does-this-live) says where new code goes.

## Shape

```mermaid
flowchart LR
  P["pull request"] --> L["bun run lint: imports, luck and clocks"]
  P --> W["bun run walls: lists, public names, inputs"]
  P --> C["contract snapshots"]
  P --> E["examples, as ordinary tests"]
  N["every night"] --> D["each feature deleted"]
```

| Command                                     | What it does                                                                                                 |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `bun run lint`                              | Runs the [import rules](#import-rules) and the rules for the fight's code                                    |
| `bunx turbo boundaries`                     | Refuses an import that the importer's `package.json` doesn't declare                                         |
| `bun run walls`                             | Runs [vers's own checks](#the-checks-that-vers-keeps)                                                        |
| `bun run walls --write`                     | Writes the generated lists, the packages that need each feature or effect, and `walls.json`                  |
| `bun run walls --delete <name>…`            | [Removes each feature or effect named](#take-each-feature-out) from one copy of the repo, and tests the copy |
| `bun run walls --delete <name>… --journeys` | Plays the copy in a browser, in the app's window and on the workshop page too                                |
| `bun run walls --delete <name>… --apply`    | Removes them from your working copy, and lists the content lines still to edit                               |
| `bun run walls --add-kind`                  | [Adds a kind of fight](#add-a-kind-of-fight) to a copy of the repo, and pays for such a fight                |

## Import rules

Lint holds these through `zgeoff/import-zones`. It follows relative paths, re-exports, dynamic
imports and type imports, so none of them gets round a rule.

| Rule                                                                                               | The mistake it stops                                                      |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| A module imports modules and libs, and a lib imports only libs                                     | Fight code that knows about a server                                      |
| Only the ledger changes who owns something, and only `modules/play` imports it                     | Two copies of one sword                                                   |
| One package talks to each outside system                                                           | A second way to write the save                                            |
| An app never imports another app                                                                   | A workshop page that stops with its CLI                                   |
| A service never imports another service                                                            | One change that breaks two servers                                        |
| `modules/game-client` imports no app, service, adapter, router, server code, device or fight rules | A game that runs only inside the web app, or fights on the screens' side  |
| The device and the rules import no browser code, React or game client                              | A game that can play only inside a browser                                |
| A feature never imports or names another feature, except in a module named for both                | A guild that is tangled into everything                                   |
| Nothing in the game imports the workshop                                                           | Tools shipped to players                                                  |
| No service imports `modules/local-game`, and in an app only a start file does                      | A server that believes any fight, or a screen that asks which app it's in |

These entries refine them:

- A feature's screen, in `modules/game-client/src/<name>`, imports its own contract, the shared look
  and libs. It never imports the game's or the accounts service's contract, so it can't ask for a
  yes by itself. The server checks every call too.
- In an app or a service, only a start file or a worker's entry file imports an adapter. Only the
  start file for the device's side imports `modules/device`.
- An adapter imports the one module whose port it fills, and libs.
- Only `testing/` and test files import from `testing/`, except that `testing/` may import anything.
- A module's test files and `test-utils/` import a SQLite adapter to open a file. They can't get it
  from `testing/sqlite-test`, which imports each module that owns tables.
- A type check with no browser types and no Bun types covers the device and the rules.
- [Checks 9 and 10](#the-checks-that-vers-keeps) stop a guild tied into the shop with no import to
  show it.
- Only a generated list, a file in `testing/` or a module that joins two features imports a feature
  or an effect. The tests of the core import neither.
- From the core, a feature imports only the kit and `item`, and an effect only `fight`. Lint takes
  each module that `.oxlintrc.json` doesn't list as core for a feature or an effect.

`zgeoff/no-unported-call` stays on for apps and services. Give no package a `turbo.json` tag. Turbo
counts test dependencies and follows every chain, so it would refuse a module whose tests use a real
database.

Each rule is an entry of `zgeoff/import-zones` in [`.oxlintrc.json`](../../../.oxlintrc.json). An
adapter or a lib that is in no zone fails lint, so add each new one to the zone that says what it
may import.

## The fight's code

Keep the following out of every package in [the rules file](./rules-versions.md#constraints). Each
can make replay diverge and leave the fight unpaid. Enforce the list with one lint rule.

- `Math.random`, `Date`, `Intl`, `performance`, `crypto` or a timer;
- `async`, `await`, `Promise` or `fetch`;
- `localeCompare`, a `toLocale…` method, or `sort` and `toSorted` without a comparator;
- `WeakRef`, `FinalizationRegistry`, `globalThis`, `eval` or `Function`;
- maths that differs between JavaScript engines;
- a `let` or a mutable collection at the top level of a file, which would outlive a fight.

## The checks that vers keeps

1. **The generated lists are fresh,** and each feature and effect is in its list. This stops a
   feature that nobody loads.
2. **The core's public names match `walls.json`.** The file at the repo's root lists the name of
   each export of `fight`, `item`, `ledger`, `play`, `feature`, `rules`, `stats` and `report`. A new
   name then shows in the diff, and stops a quiet change that every feature comes to depend on.
3. **The server takes choices, never state.** In each contract that a page can call, no part of an
   input, however deep, has a type that fits an item, an affix, an avatar or a save. No part is
   `any`, `unknown` or `Json`, which could hide one, except in four places: an entry's `stated` and
   its `body`, the `moves` that a player asks to have signed, and a feature call's `input`. The
   workshop's own calls are left out, because they carry the content that a designer wrote.
4. **Only the ledger names its tables.** A string with a `ledger_` name in it appears only in
   `modules/ledger`, in a test and in `testing/`.
5. **An example needs its feature.** Each effect has an example fight whose end or length differs
   without that effect, and one that differs when each of its stats reads 0. Each feature has an
   example that writes one of its rows, the avatar's or a shared one.
6. **Order doesn't matter.** Each example fight gives the same result with the effects shuffled.
7. **Online and offline agree,** as [below](#play-both-ways).
8. **Each feature comes out cleanly,** as [below](#take-each-feature-out).
9. **Nothing outside the workshop names it.** No file in `apps`, `modules`, `services`, `libs`,
   `adapters` or `testing` holds the word or has it in its path. The workshop's own packages are
   left out: `apps/workshop-*`, `modules/workshop`, `libs/workshop-contract` and
   `adapters/drafts-*`. So is the list of what [`bun verify`](./verify.md) can check. This stops an
   export that only the workshop calls, and a release check that runs it. The import rules don't see
   either one.
10. **Only its own folders name a feature or an effect.** No other TypeScript file under the `src`
    of an app, a module, a service, a lib or an adapter holds the name, in a string, an identifier
    or a comment. The generated lists and the tests are left out. The check also reads the suites
    that play the game in a browser or a window, in `apps/*/e2e`, `testing/device-suite` and
    `testing/device-browser-test`, because a test there that presses a feature's button fails
    without the feature. The game client may not name a kind of fight either, because the content
    gives its title.
11. **Only the content names a gear slot.** No other TypeScript file under the `src` of an app, a
    module, a service, a lib or an adapter names a slot of the starting content. Tests and
    migrations are left out. So are the shop, which prices an item by its class, and the engine's
    example fight, which names a skill.

Checks 1 to 6 and 9 to 11 run in `bun run walls` on every pull request. Each contract lib commits a
snapshot of its calls, and CI fails when the snapshot is stale.

### Generated lists

`bun run walls --write` writes these from the folders, and nobody edits them. It refuses a folder
whose name doesn't match its ID. List each module that is no feature and no effect under `core` in
`walls.json`.

| List                     | In                             | Holds                                                                        |
| ------------------------ | ------------------------------ | ---------------------------------------------------------------------------- |
| `createEffects()`        | `modules/rules`                | Every `effect-<name>`                                                        |
| `features`               | The features service           | Every feature                                                                |
| `soloFeatures`           | `modules/local-game`           | Every feature without the `online` tag                                       |
| `soloFeatureNames`       | `modules/rules`                | Every feature without the `online` tag, whose recipes the content may hold   |
| `faucets`                | The game                       | [Each feature's limit](./features.md#constraints)                            |
| `retired`                | The game                       | Each name in `removals` that has no feature now                              |
| `removals`               | `modules/feature`              | [How many times](./features.md#remove-a-feature) a feature of each name went |
| `FigureName`, `StatName` | `libs/report`, `modules/stats` | Each name in a feature's `figures` or an effect's `stats`                    |
| `screens`                | `modules/game-client`          | Each feature's screen                                                        |
| `onlineScreens`          | `modules/game-client`          | The features whose screens need a server                                     |

### Play both ways

The simulator plays each solo feature's examples against the online services and against
[the local game](./offline-game.md), on the same luck and the same clock.

```ts
// modules/quests, in src/examples.ts
export const examples: ReadonlyArray<FeatureExample> = [
  {
    name: 'Five wolves pay once',
    steps: [
      { kind: 'call', feature: 'quests', name: 'take', sent: { questID: 'five-wolves' } },
      { kind: 'fight', activityID: 'map-fight', nodeID: '0_0' },
      { kind: 'call', feature: 'quests', name: 'claim', sent: { questID: 'five-wolves' } },
    ],
  },
];
```

- Compare each row of every table that a module declares, and all that crossed between the parts:
  each report, each batch and its answer, and each call's answer.
- Exclude the signature inside a yes and the time left from the comparison. The time left is null
  offline.
- Send each request that the offline game made to the online one. It must refuse every one, and
  write no row.

## Take each feature out

Every night, CI [removes each feature](./features.md#remove-a-feature) and each effect, each in its
own job and copy of the repo. It installs from a clean lockfile, records the example fights again,
checks the generated lists, runs the type check and every `bun test` suite, and pays for a test
fight. Then it runs the simulator's guards, and plays what is left in Chromium, in the desktop app's
window on Linux and on the workshop page. It fails when another feature or the core needs an edit.
When you ask for it, the command removes the feature or effect from your working copy, and lists the
content lines still to edit.

Without `--journeys` the command plays nothing on a screen, leaves out the
[simulator's guards](./tests.md#how-to-prove-that-a-guard-matters), and says so. With it, run the
command on Linux with a display, and install Chromium and what the `removal` job of
[`main.yml`](../../../.github/workflows/main.yml) installs. To prove that two features don't need
each other, name both, such as `bun run walls --delete guild trading`.

The tests need Docker, and the command starts the database that they use.

- Remove the shop. Fights still pay XP and drops, online and offline.
- Remove the guild. Two players still trade.
- Remove the market. A player still joins a guild.
- Remove every toy item and quest together, and pay for a fight against a replacement enemy.
- Add a helmet slot and two ring slots in test content, and take the body armour slot away. Only the
  content changes. The gear counts in the next fight on the device and in replay.

Check [the table of toys](./architecture.md#what-the-toys-prove) for what else must work after each
removal.

## Add a kind of fight

Every night, CI adds
[a kind of fight that only tests have](../../../modules/fight/src/test-utils/ambush/index.ts) to a
copy of the repo. Adding it changes two files: one line in
[the list of kinds](./engine.md#kinds-of-encounter), and one activity in the content. CI then runs
the type check and the walls, plays a fight of that kind, replays it and pays for it. CI fails when
one of these steps needs a change to any other file.

## Prove each rule

Keep one small planted fault for each rule and each check. A test applies it to a copy of the repo
and expects that rule's message.
[The import-fault test](../../../scripts/src/lint/read-import-faults.test.ts) fails when an import
rule has no planted fault.

| Planted fault                                         | Refused by              |
| ----------------------------------------------------- | ----------------------- |
| `quests` imports `shop`, by name and by relative path | The rule on features    |
| The game service imports `local-game`                 | The rule on local parts |
| A screen imports `modules/device`                     | The rule on the client  |
| The shop's screen imports the accounts contract       | The entry for screens   |
| `Date.now()` in an effect, and `Math.random()`        | The rule on the fight   |
| `play` imports `quests`, and an effect `stats`        | The entries for the kit |
| `shop` compares `report.stream` with `'quests'`       | Check 10                |
| A call that takes `{ base, affixes }`                 | Check 3                 |
| An effect whose example ends the same without it      | Check 5                 |
| `build.weapon` in the device's code                   | Check 11                |
| A release check that runs `bun workshop`              | Check 9                 |

## Clear a core change

When you change `fight`, `item`, `stats`, `ledger`, `play`, `feature`, `report` or a rule on this
page, keep the feature in a separate pull request.

The lead decides it. A rule that comes to refuse less is a core change too.

## Decisions

- **Apply the import rules to every file without exception.**
- **Offline differs from online only in what `modules/local-game` holds.**

## Designer's calls and assumptions

- **One feature that needs a core part is enough.** No check refuses it for having one user.
- **No feature has a start file.** One that did could open another feature's store and pass it in.
- **`walls.json` lists names, never types.** Contract snapshots cover the calls, and the type check
  covers the rest.

## Accepted risks

- **A difference that no example reaches isn't compared.** A player of one way to play meets the
  fault, and the fix adds the example.

## Builder decides

- How the scripts are divided, what each message says, and how a copy of the repo is made.
