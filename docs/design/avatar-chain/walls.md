# Refuse a change that breaks a boundary

Hundreds of agents change vers at once, and nobody reads most of what they write. Each boundary on
[the page](./architecture.md) is therefore a type, a lint rule or a check that fails with a message.
The message names the rule and says what to do instead.

The walls hold for every file in the new folders. They have no list of exceptions, and
[Build steps](#build-steps) says what holds the old packages until the switch.

## Shape

```mermaid
flowchart LR
  P["pull request"] --> L["bun run lint"]
  P --> W["bun run walls"]
  P --> D["each touched feature deleted"]
  P --> V["both versions play the examples"]
  P --> O["overseer: the core check"]
  O -->|"technical contract within the agreed design"| T["technical lead"]
  O -->|"major architecture, weaker wall, game or loss change"| Y["owner's approval"]
```

| Command                           | What it does                                                                             |
| --------------------------------- | ---------------------------------------------------------------------------------------- |
| `bun run lint`                    | Runs the [lint rules](#lint-rules) with the rest of oxlint                               |
| `bun run walls`                   | Runs checks 1 to 8 [below](#checks), and prints each fault with what to do instead       |
| `bun run walls --write`           | Writes the generated lists and `walls.json` again                                        |
| `bun run walls --compare <ref>`   | Prints each change to the core since a commit, and [who clears it](#clear-a-core-change) |
| `bun run walls --delete <folder>` | Runs check 9 for one feature, in a copy of the repo                                      |
| `bun run versions`                | Runs [both versions](#play-both-versions), for every example or the ones named           |

## Core packages and feature folders

A folder in `modules/simulation`, `modules/solo` or `modules/online` is a feature's unless
`walls.json` lists it under `core`. Everything in `libs`, `modules/ownership`, `modules/play`,
`modules/replay` and `modules/keys` is core, and so is the kit, `@vers/feature`. `modules/accounts`
and `modules/device` are neither. [The services design](./services.md) puts the game's own code in
`modules/play`, and [the device's design](./device.md) puts the device's in `modules/device`.

A feature is one folder, plus one folder of screens when a player sees it:

```text
modules/solo/quest/
  src/index.ts       exports one value, createQuest, and nothing else but types
  src/contract.ts    its calls, imported as @vers/quest/contract
  src/examples.ts    its examples, imported as @vers/quest/examples by tests alone
apps/web/src/features/quest/     its screens
```

- An effect's folder in `modules/simulation` has the same shape, with no contract. Export a factory
  that calls [`defineEffect`](./engine-effects.md#an-effect) as the only value from `src/index.ts`.
  Call `examples()` from `src/examples.ts` to build fresh example fights.
- **A feature has no start file.** Its service starts every feature in one loop, over a generated
  list. The service binds `rows` and `ledger` to the folder's name, so no feature's code can hold
  another's rows.
- When a feature needs an outside system, it declares a port, and one adapter fills it. Name the
  adapter `<feature>-<system>`. It imports that feature and `libs` alone, and the generated list
  hands it to that feature. It gets the feature's own settings, and never a file or `rows`.
- Content belongs inside the one value. Nothing would load content exported beside it.

```ts
// the features service, generated. The kit's listFeature refuses an ID that isn't its folder's name
export const features = [listFeature('quest', createQuest), listFeature('shop', createShop)];
```

`bun run walls --write` generates these lists, and nobody edits them:

| List                     | In                                                          | Holds                                                                |
| ------------------------ | ----------------------------------------------------------- | -------------------------------------------------------------------- |
| `createEffects()`        | `modules/simulation/rules`                                  | Every effect in `modules/simulation`                                 |
| `soloFeatures`           | The features service, and the offline app's features worker | Every solo feature                                                   |
| `features`               | The features service                                        | Solo and online features                                             |
| `faucets`, `retired`     | The game service and worker. The kit also gets `retired`    | [Each feature's limit](./features.md), and the names of removed ones |
| `FigureName`, `StatName` | `libs/report`, `modules/simulation/stats`                   | Each name in a folder's `figures` or `stats`                         |
| `screens`                | `apps/web/src/shared`                                       | Each folder of screens                                               |

## Lint rules

Rules 1 to 7 are entries of `zgeoff/import-zones`. It follows relative paths, re-exports, dynamic
imports and type imports, so none of them gets round a rule. Rules 8 to 13 are in vers's own lint
plugin. Lint sees one import at a time, so each folder on the way to a page has a rule of its own.

1. A file imports only what its area's row in
   [the page's table](./architecture.md#areas-by-what-a-mistake-costs) allows. Only the game service
   and `apps/offline` import `modules/play`, except for its `contract.ts`. Only their own services
   import `modules/replay` and `modules/keys`. Only the web app and `apps/offline` import
   `modules/device`. An adapter may also import the module whose port it fills. A file fails when it
   is in none of these areas, nor in `testing/`, `scripts/` or `infra/`. Rules 1 and 5 let code in
   `testing/` import anything, because the simulator starts every service.
2. A feature's folder never imports another feature's folder, whichever area each is in. Only a
   generated list imports every feature.
3. A service imports no app and no other service. An app imports no service. Only the offline app
   imports from another app, and it imports `@vers/web/screens` alone.
4. In a service or an app, only `src/main.ts`, `src/start-*.ts` or a worker's entry file imports an
   adapter.
5. Of the services and apps, only `apps/offline` imports the five adapters under `offline.adapters`
   in `walls.json`. The signer that always says yes can therefore never reach an online service.
6. Only the package that opens files imports `bun:sqlite` or SQLite's browser build.
7. A file in `apps/web/src/features/<a>/` imports from its own folder, `apps/web/src/shared`, the
   design system, `libs` and contracts. `apps/web/src/shared` imports no feature's screens, except
   in the generated `screens` list. In `apps/web`, only the fight worker's folder imports
   `modules/simulation`. That folder and `apps/web/src/shared` alone import `modules/device`. A
   feature's `contract.ts` imports `libs` and listed outside packages alone, not even its own
   folder's code. Otherwise a screen would carry the kit and the ledger into the page. The game's
   own `contract.ts`, in `modules/play`, may also import types from `modules/simulation` and
   `modules/ownership/ledger`.
8. A file in `apps/web/src/features/<a>/` imports no contract but `@vers/<a>/contract`. A folder
   that is named for a group of calls, such as `avatars`, imports the contract that has the group,
   and no other. A feature's screen can therefore never ask accounts for a yes by itself. A zone
   can't compare two folder names, so this rule needs its own code.

   Match the shop contract to `apps/web/src/features/shop` in step 8. Group fight and rewards under
   `apps/web/src/features/avatars` in 8a. Keep check 8 on every screen and contract. Before 9,
   require [core review](#clear-a-core-change) for generating separate lists from that inventory.
   The offline entry exposes only solo screens and the shared `avatars` group. Keep accounts and
   online-only entries in the web build alone. Exclude their imports when generating the offline
   list. Filtering the full list at runtime would still bundle them.

9. In `modules/simulation`, no code uses:
   - `Math.random`, `Date`, `Intl`, `performance`, `crypto` or a timer;
   - `async`, `await`, `Promise` or `fetch`;
   - `localeCompare`, a `toLocale…` method, or `sort` and `toSorted` without a comparator;
   - `WeakRef`, `FinalizationRegistry`, `globalThis`, `eval` or `Function`;
   - arithmetic that `vers/no-unportable-math` refuses. That rule moves here as it stands, and it
     lets `Math.random` through;
   - a `let` or a mutable collection at the top level of a file, which would outlive a fight.
10. A string that starts with `ledger_`, the prefix of each of the ledger's tables, appears only in
    `modules/ownership` and `libs/game-tables`, which holds its migrations.
11. In a feature folder, reject strings equal to another feature's folder name or starting with that
    name followed by `/`. Allow a joint folder to reference the two features it is named for. Allow
    feature names in core packages only in generated lists.
12. A string of the form `<module folder>/<word>` is a `FigureName` or a `StatName`. The type check
    misses a wrong name that sits in a `Set<string>` or a constant typed `string`.
13. In `apps/offline`, each part handed to a start function is an imported name, a call of one, or a
    value under `offline.values` in `walls.json`. An object or a function written there would be a
    difference that nothing counts.

Each rule skips test files, except that rules 1 to 7 hold there too, with `testing/` and `examples`
allowed as well.

## Checks

1. **Lists are fresh.** Each generated list equals what its script writes.
2. **Nothing is left unloaded.** Each folder that isn't core exports exactly one value from
   `src/index.ts`, and is in its area's list. No folder has a name in `retired`.
3. **The core matches `walls.json`,** as [the next section](#wallsjson) says.
4. Require both `a` and `b` for a joint folder `a-and-b`, including test folders. Reserve `-and-`
   for joint folder names.
5. **Outside packages are listed.** A package in `modules` or `libs` depends on no outside package
   but those under `outside` in `walls.json`. Each package that a file imports is in its own
   `package.json`.
6. **A name belongs to its folder.** Each figure and stat that a feature declares starts with its
   folder's name, and each table that a package declares starts with its owner's. Read the tables
   from a database with every migration run.
7. **The server takes choices.** In each contract that a page can call, no part of an input, however
   deep, has a type that is assignable to an item, an affix, an avatar or a save. An avatar is an
   `AvatarCore`, a `SettledState` or an `OpenedAvatar`, and a save is a `SavedFile` or a
   `SavedAvatar`. The compiler compares shapes, so a copy under another name fails too. No part is
   `any`, `unknown` or `Json`, which could hide one, except in four places:
   - an entry's `stated`, which the online game [compares and never pays by](./formats.md);
   - an entry's `body`, which each rules version shapes. The check reads each entry's body type
     through the `Entries` export of `simulation/rules`;
   - the `moves` that a player asks accounts to sign, which only the ledger acts on;
   - a feature call's `input`, which the kit checks against that feature's own contract. This check
     reads that contract too.
8. **Screens match features.** Each folder in `apps/web/src/features` is named for a feature, or for
   a group of calls in the game's or accounts' contract. Each feature's contract has such a folder.
9. [Remove the feature](./features.md#remove-a-feature) in a copy of the repo. Check the generated
   lists, including screens and service registration. Run the type check and the tests of the
   services, apps and core. Fail if unrelated files need edits.
10. **An example needs its feature.** Each effect has an example fight whose end or length differs
    without that effect, and one that differs when each of its stats reads 0. Each solo or online
    feature has an example that writes a row of its own.
11. **Order doesn't matter.** Each example fight gives the same result with `effects` shuffled.
12. **Both versions agree,** as [below](#play-both-versions).
13. **The offline app differs in five adapters and one value,** as [below](#play-both-versions).

| When                                                                     | Which                                                    |
| ------------------------------------------------------------------------ | -------------------------------------------------------- |
| Every pull request                                                       | 1 to 8, 10, 11 and 13, and 9 for each feature it touches |
| One that touches more than docs, `modules/online` and `modules/accounts` | 12 as well                                               |
| A core change, and every night on `main`                                 | All, with 9 for every feature                            |

[Rules versions](./rules-versions.md) owns the two checks on a published rules file: a stored fight
still gives its hash, and the file's own hash never changes.

## Remove the examples

Starting in [step 41](./architecture.md#how-the-rebuild-ends), run check 9 nightly in a fresh copy
of the repo for each example. Use independent test content for the core. After each removal, verify
the updated registration with a clean `bun install --frozen-lockfile`. Start the services, pay XP
for a test fight and check [what still works](./architecture.md#what-the-examples-prove).

- Remove the shop after the first online and offline sales in step 9. Check XP and drops in both
  games. Repeat this check in the nightly run.
- Remove the board. Verify that play still pays XP and quests count kills.
- Remove guilds, including their screens and registration. Have two players trade. Leave the market,
  combat, ledger and avatar lifecycle untouched.
- Remove the market in another copy. Invite a player to a guild and accept the invitation.
- Remove all placeholder items and quests together in a separate copy. Run the core tests unchanged
  and pay for a fight against a replacement enemy.
- In test content alone, replace the weapon and body armour layout with a different set of slots.
  Equip an item in the replacement layout. Check its stored lines in the next fight on the device
  and in replay. Leave the engine, ledger and replay code unchanged.

## walls.json

One committed file at the repo's root holds everything that only a core change may alter:

```json
{
  "core": ["modules/simulation/fight", "modules/simulation/item", "modules/ownership/ledger"],
  "offline": {
    "adapters": ["keys-saved", "link-worker", "replay-trusting", "signer-yes", "sqlite-browser"],
    "values": { "dayLimitMs": null }
  },
  "outside": ["@orpc/contract", "ts-pattern", "zod"],
  "carried": ["@vers/design-system", "@vers/panda-preset", "@vers/styled-system", "@vers/trace"],
  "old": [
    "contracts",
    "services/activity",
    "services/keys-old",
    "services/replay-old",
    "libs/game",
    "apps/web/src/lib"
  ],
  "types": {
    "fight/FightEvent[hit-finished].lostMilli": "number",
    "item/Item.affixes[].roll": "number",
    "item/Item.class": "string",
    "ledger/FeatureLedger.submit(0).moves[]": "Move",
    "ledger/Term[sell].for": "Count",
    "report/FigureName": "generated"
  }
}
```

`types` holds one line for each field that the core exports, so a review reads one line for each
change. Write the lines from the compiler's own view of the type, never from the source text. A
field then shows whichever way it arrives, through `extends`, an `&` or a type that isn't exported.

| In a path           | Means                                              |
| ------------------- | -------------------------------------------------- |
| `.roll`             | A field. It ends in `?` when the field is optional |
| `[healed]`          | The arm of a union whose `kind` is `healed`        |
| `[]`                | Each element of an array                           |
| <code>&#124;</code> | An arm that is an object or array with no `kind`   |
| `(0)`, `()`         | A function's first parameter, and what it returns  |
| `~`                 | What a promise gives                               |

- Cover every export of every core package: types, functions and constants.
- Stop at a type that a core package exports, and write its name. It has lines of its own. Spell out
  any other type in place, down to its last field.
- Write a union of literals in full, sorted, so that a new value of `Refusal` is a change.
- Write `generated` for a generated list. A feature can then add its own figure or stat without a
  core change.
- Fail on `any`, and on a type more than 12 levels deep. Give the deep type a name.
- Leave out the `undefined` that an optional field adds to its own type.
- Read types through TypeScript 7's `typescript/unstable/async`. Its `sync` twin fails on Bun.

## Play both versions

Each solo feature's examples run against the online game and the offline game, on the same luck and
the same clock. Everything they leave behind must be equal.

```ts
// solo/quest, in src/examples.ts
export const examples: ReadonlyArray<SoloExample> = [
  {
    name: 'five wolves pay for the first quest',
    steps: [
      { kind: 'call', feature: 'quest', name: 'take', sent: { questID: 'five-wolves' } },
      { kind: 'fight', activityID: 'map-fight', nodeID: '0_0' },
      { kind: 'pass-time', ms: 60_000 },
      { kind: 'call', feature: 'quest', name: 'claim', sent: { questID: 'five-wolves' } },
    ],
  },
];

// solo/feature. The runner plays the steps in order, for one new avatar. A fight is paid before the
// next step. In `sent`, 'drop-0' stands for the ID of the avatar's first drop, and 'drop-1' the next
interface SoloExample {
  readonly name: string;
  readonly steps: ReadonlyArray<
    | { kind: 'call'; feature: string; name: string; sent: Json } // it fills in `yes` itself
    | { kind: 'fight'; activityID: string; nodeID: string }
    | { kind: 'pass-time'; ms: number }
  >;
}

// testing/versions
compareVersions(await playAll(online), await playAll(offline));
// → [{ kind: 'one-version-only', version: 'offline', branch: 'solo/quest/src/index.ts:14:8:1' }]
interface VersionRun {
  readonly rows: Readonly<Record<string, ReadonlyArray<string>>>; // each table, sorted, as JSON
  readonly passed: ReadonlyArray<string>; // what crossed between parts, in order, as JSON
  readonly branches: ReadonlySet<string>; // file:line:column:arm, for each branch that ran
}
type VersionDifference =
  | { kind: 'rows'; table: string; online: string | null; offline: string | null }
  | { kind: 'passed'; at: number; online: string | null; offline: string | null }
  | { kind: 'one-version-only'; version: 'offline' | 'online'; branch: string };
```

- **Run the real things.** Online is the five services as built. Offline is the built app in
  Chromium with the network off. Hand both the same start time, IDs and stage keys.
- **Compare `rows`** for each table that a module declares. A table of the service's own, such as
  the one that numbers its copies, isn't compared.
- **Compare `passed`:** each report, each batch and its answer, each call's answer, and, for each
  settled entry, what `Replay.play` was sent and the proof it gave. A field that one version always
  leaves empty shows here.
- **Drop two values before comparing,** because they differ by design: the signature inside a yes,
  and `news.timeLeftMs`, which must be a number online and null offline.
- **Compare `branches`** over all examples together, in `modules/simulation`, `modules/solo` and
  `libs/report`. Leave out those that run inside the replay service or the trusting replay adapter,
  because only the service plays a fight again. The
  [shared chains](./rules-versions.md#what-the-shared-chains-prove) test its playing. A branch that
  neither version runs is no fault here.
- Count a `??`, a `?.`, a default value and each side of a condition as a branch. The same build
  step must add the counters to both versions, so that the names agree.
- **Record each request that the offline page makes, and send it to the online game.** The online
  game must refuse every one, and write no row.

**The five adapters.** Take each adapter that `apps/offline` imports and no online service or app
does. That set must equal `offline.adapters` in `walls.json`, with one for each of five parts:
`link`, `sqlite`, `replay`, `signer` and `keys`. An adapter's name starts with its part, and the
signer counts as an adapter, however short it is. The device's two offline ports, its session and
its calls to the game, are the page's end of `link-worker`.

**The one value.** `dayLimitMs` is null offline, so time away never runs out. A start function's
other values must be the same on both sides, and `offline.values` lists each one that isn't. Lint
rule 13 stops a part that has no adapter, and the branches show a part that behaves differently
inside a module.

## Clear a core change

A pull request is a core change when it touches any of these, tests and docs aside:

- a core package, or `walls.json`, but not a generated list;
- the walls themselves: the lint config and plugin, the scripts behind `bun run walls` and
  `bun run versions`, or a workflow.

It adds no file to a feature's folder or its screens. It may edit files that are there, because a
changed type can break them.

The generated effect list includes the matching `workspace:*` dependencies in
`modules/simulation/rules/package.json`. The comparison checks the registered folders, effect list
and stat names in both revisions. Only the exact dependency additions and removals for those folders
count as generated. A stale list, a change to the rest of the manifest or a change the comparison
can't verify needs core clearance.

```ts
// scripts. bun run walls --compare origin/main
// During the rebuild, the lead decides technical contracts even on lines flagged for the owner.
type CoreChange =
  | { kind: 'not-core' }
  | {
      kind: 'core';
      lines: ReadonlyArray<CoreLine>;
      newFeatureFiles: ReadonlyArray<string>; // any entry here fails the check
    };
type CoreLine = { path: string; was: string | null; is: string | null; asks: 'overseer' | 'owner' };
// → { kind: 'core', newFeatureFiles: [], lines: [
//     { path: 'fight/FightEvent[healed].kind', was: null, is: '"healed"', asks: 'owner' }] }
```

1. The overseer is the agent that reviews pull requests for the owner. It runs `main`'s copy of the
   command against the pull request, so that a change can't rewrite the check that judges it.
2. When the answer is `not-core`, it passes the `core` check at once.
3. For a core change, it finds four answers in the pull request, and sends it back without them:
   - which feature needs this;
   - why that feature can't keep it in its own folder, or in a joint one;
   - why no existing field says it already;
   - what it does in the offline game.
4. During the rebuild, the overseer applies
   [the approval rules](./architecture.md#who-decides-during-the-rebuild) to the whole change. The
   lead decides technical contracts within the design even when `asks` is `owner`. The overseer
   sends the owner all changes that need approval in one message.
5. It passes `core`, or refuses it with the reason and the folder where the code belongs. A pass
   covers the diff that it read. After a push that changes a core file, it reads again.

The comparison flags these changes with `asks: 'owner'` and the rest with `asks: 'overseer'`:

- a new arm of `FightEvent`, `Move` or `Term`;
- a new field on `Item` or on an affix;
- any change to `offline` or `KEEPS_AVATARS`, or a new field on `GameParts`;
- a lint rule or a check that is removed, or that refuses less.

**`core` is a status that one GitHub App alone can post.** The ruleset on `main` requires it from
that App. Builders work under the owner's login, so an approval or a label could come from the
builder. Only the overseer holds the App's key.

## Prove each wall

Keep one small planted fault for each lint rule and each check. A test applies it to a copy of the
repo and expects that rule's message. A rule or a check with no planted fault fails the same test.
Plant at least these:

| Planted fault                                                       | Refused by |
| ------------------------------------------------------------------- | ---------- |
| `quest` imports `shop`, by name and by relative path                | Rule 2     |
| The game service imports the signer that always says yes            | Rule 5     |
| `shop`'s screen imports `quest`'s screen, its contract and its code | Rules 7, 8 |
| `quest`'s contract imports `./index`                                | Rule 7     |
| `Date.now()` in an effect, and `Math.random()`                      | Rule 9     |
| `shop` compares `report.stream` with `'quest'`                      | Rule 11    |
| `new Set<string>(['fight/kils'])` in a feature                      | Rule 12    |
| An `untilMs` on a `sell` term, and on an affix                      | Check 3    |
| A new event arm, a new refusal, and an optional field               | Check 3    |
| A field that arrives through `extends`                              | Check 3    |
| Content exported beside `createQuest`                               | Check 2    |
| A call that takes `{ base, affixes }`                               | Check 7    |
| An effect whose example ends the same without it                    | Check 10   |
| A solo feature that branches on a value only the offline game sends | Check 12   |
| A sixth adapter in the offline app, or a second value that differs  | Check 13   |

## What replaces the old boundary rules

These lines of `AGENTS.md` change in the pull request that adds the folders. The owner reads them
before the merge. Keep the old rules until the last legacy package retires.

| Today                                                                 | Becomes                                                                          |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `bun run boundaries` checks tags in each `turbo.json`                 | Delete it, the tags and its CI step. Lint rules 1 to 8 hold every edge           |
| It flags an import that the importer's `package.json` lacks           | Check 5                                                                          |
| Never import a service or an app from a lib, or an app from a service | Lint rules 1 and 3                                                               |
| Import `server-only` only from a service or its like                  | No such tag. A page imports contracts and never server code, by lint rule 7      |
| Run boundaries on a clean tree                                        | Delete it. Oxlint skips ignored output                                           |
| A tool that imports `server-only` code gets its own package           | A tool that starts services goes in `testing/`. Nothing outside tests imports it |

Rewrite the lines of `AGENTS.md` on the folder tree, package names, `createService` and env files
too, because the new folders make them wrong. Add to `AGENTS.md`: the page's table of areas and its
"When something is missing", the shape of a feature's folder, and "Run `bun run walls` before you
push". The rules themselves stay here and in the messages.

## Build steps

1. **With the new folders and services:** add every lint rule, checks 1 to 8 and 13, `--compare`,
   and a planted fault for each. Use a planted feature where a check needs one. Check 7 must pass
   the real `deliver`. Declare the core's types as the designs show them, and let a call that isn't
   built throw. Write the type `ContentDocument` from today's content schema, with `activities`
   added, [`items`](./items.md#what-the-content-says) in place of `loot`, and
   [`counted` and `drops`](./drops.md#what-the-content-says). The code that runs the overseer and
   posts `core` lives in the overseer's own repo. Once it has posted `core` on one pull request,
   make the check required, in a pull request that changes the ruleset in `infra/github.ts`. The
   overseer passes a type that a merged design shows, with no new question to the owner.
2. **With the first effect,** add checks 10 and 11. **With the first solo feature,** add check 9,
   and the half of the runner that plays examples online, which check 10 needs for a feature.
3. **With the offline game,** add the runner's offline half and check 12.
4. **At the switch,** check [remaining callers](./switch.md#retiring-a-path). Remove
   `bun run boundaries`, its tags and CI job only after the last legacy package retires.

- **Legacy folders are listed under `old` in `walls.json`,** and `bun run boundaries` still checks
  them: `contracts/`, today's services, the grouped `libs/<domain>/` packages, and each folder that
  is in `apps/web/src`, `scripts/` and `testing/` today. The walls skip listed folders. The list
  only shrinks. Imports from outside it are limited to the packages under `carried`.
- **New code imports four of today's packages,** listed under `carried`: the design system, its two
  style packages and `@vers/trace`. They move out of their grouped folders at the switch.
- **The telemetry code moves to `adapters/telemetry-otel` in this step:** logging, error reports,
  and the export of traces and metrics, from `@vers/service-runtime` and `@vers/service-utils`.
  Today's services import it from there. A module logs through LogTape and counts through
  `@opentelemetry/api`, both listed under `outside`.
- **When a new package needs a name that is taken, rename the old package and its folder** with
  `-old` at the end. `services/keys` becomes `services/keys-old`, and `services/replay` becomes
  `services/replay-old`. Change the folder and the package wherever today's code names them:
  `deploy.config.ts`, `SERVICE` in the image list of `main.yml`, in `fly.toml` and in the Compose
  files, and imports, such as those of `testing/play-simulator`. The Fly app and the Compose service
  keep their names, and `contracts/replay` stays today's contract. The new code has its final names
  from the start.
- **In `apps/web`, new code goes in `src/features`, `src/shared`, `src/fight` and
  `src/forwarding`.** Keep [preview selection](./web-app.md#constraints) in web startup. Move
  reusable views into checked folders before sharing them. Never extend `old` or `carried` for a
  preview. The web app imports neither the workshop nor testing code. Keep live routes on the
  deployed game until the switch.

## Decisions

- Screens live in the web app, in a folder for each feature.
- The overseer clears [core changes](#clear-a-core-change) after the required approvals.
- Only the owner can allow another offline difference.
- When [check 12 runs](#checks), CI plays every solo example both online and offline.

## Designer's calls and assumptions

- **One feature that needs a core part is enough.** The overseer questions each such part, and no
  check refuses it for having one user.
- **No feature has a start file.** One that did could open another feature's store and pass it in.
- **The offline app imports the web app's screens,** through one entry.
- **`ItemClass` is in `libs`,** beside the IDs, because a report carries it and `libs` imports only
  `libs`.
- **A weakened wall goes to the owner,** because it lets in everything that the wall refused.
- **A feature reads another feature's figures only from a joint folder.** Any feature may read the
  core's.
- **Tested in a sketch:** `import-zones` refused 15 bad imports and passed 6 good ones, but let a
  screen import another feature's contract, so rule 8 exists. A zone needs the folder as well as
  `<folder>/**`, or it misses imports by package name. The compiler's view caught 12 planted changes
  to the core, and ignored a new figure.
- **Assumes that a build step can count branches** the same way in Bun and in Chromium. Try it on
  one example first. If the names disagree, count on the shared modules before either build bundles
  them.

## Accepted risks

- **A branch that no example reaches isn't compared.** A player of one version meets the fault and
  reports it, and the fix adds the example.
- **While the overseer is down, nothing merges.** Every builder notices at once.
- **Until the App exists, a builder can clear its own core change.** `walls.json` in the merged diff
  shows it, and it can be reverted.

## Builder decides

- How the scripts are divided, what each message says, and how a copy of the repo is made.
- The tool that counts branches, and how CI splits the jobs.

## Open questions

- **The owner:** the GitHub App for the overseer, and the change to the ruleset that requires it.
  Until then the overseer posts `core` with the owner's login, and nothing requires it.
