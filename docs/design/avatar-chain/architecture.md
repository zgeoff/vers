# How vers fits together

The player's device plays the game and records each choice. Online, the [server](#the-services)
replays each fight and pays only for a match. Build the mechanisms and tools that keep play
reproducible, ownership exact and features independent. Follow this page wherever the designs
disagree.

## Bring the game into vers

Start [the web preview](./web-app.md) with fight 14 in step 22a after 6 and 18. Keep the same web
app through settlement, offline play and [the switch](./switch.md). Build the preview independently
of storage and the hardware trials.

Start the ledger in step 7 after the [Fly trials](./sqlite.md#fly-volume) in step 3. Keep step 3
open until the Safari trials pass on both Mac and iPhone. The owner authorized steps 7, 8 and 8a
while the Safari trials are pending. If a trial result contradicts the design, stop work that
depends on that part of the design.

For each affected player flow, use its design to compare the current and replacement behaviour and
tests. Keep existing player decisions. Identify the requirement behind each change and any effect on
players. Moving [accounts](./accounts.md) to one service and SQLite preserves sign-in and recovery.
The player token and signed yes cover game calls and consent.

## What the examples prove

For each feature, name the mechanism, the smallest playable example and what must still work without
it. Keep placeholder names, numbers and game choices in the feature or replaceable content. Add core
code only when a current example needs it. Keep existing core types and operations until the owner
audits them, even when an example leaves them unused.

| Mechanism                             | Smallest example                                                                                           | After removal                                                                |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Effects react to fight events         | Make one wolf bleed. Add another ailment independently in step 10.                                         | Each effect works without the other. Plain hits still land.                  |
| A signed batch pays once              | Sell a drop to the shop for gold online and completely offline.                                            | Fights still pay XP and mint drops.                                          |
| Content sets skill timing and damage  | Give a fighter two skills that take turns and a wolf one of them.                                          | A fighter with one skill still attacks on time.                              |
| Build choices reach replay            | In step 29, equip a sword and body armour, choose one skill and change gear offline mid-fight.             | The starting build still fights and earns XP.                                |
| A craft replaces an item once         | Pay to add one modifier in an empty slot. Retry the craft.                                                 | Existing gear keeps its stats and can change hands.                          |
| Quests read settled reports           | Count 5 kills for one quest and 10 for another.                                                            | Settlement still writes reports.                                             |
| Consent covers a whole hand-in        | Turn in 5 settled wolf claws once. Refuse 4 or an unverified drop.                                         | Other counts still drop and move.                                            |
| A mark controls a drop                | Take the hunt, then hand in one wolf head and burn the mark with it.                                       | Ordinary drops still pay.                                                    |
| A run carries progress between stages | Step 33 adds three stages with more wolves each time. Change weapons at a break. Resume on another device. | One-stage fights still settle once.                                          |
| Players transfer ownership by consent | Give another player one settled item. Refuse self-found avatars and unsettled loot.                        | The shop still buys items.                                                   |
| A hold settles competing claims       | List one item at a fixed price, browse and buy it, or withdraw it unsold.                                  | Guild invitations still work.                                                |
| Members share state and permissions   | Create a guild, invite, decline or accept, list members, transfer leadership, leave and disband.           | Two players still trade. Combat and avatar creation and deletion still work. |
| Reports reproduce a ranking           | Rebuild one [XP board](./reports.md#the-xp-trial) from the trial's captured play reports.                  | XP still settles and quests still count kills.                               |

- Define the weapon and body armour slots in replaceable content. Keep layout and fit rules outside
  the fight engine, ledger and replay. Both sides use the chosen skill and
  [stored stat lines](#items-and-the-ledger) from the next stage.
- A break preserves the next stage. An explicit abort ends the run. The next attempt starts at stage
  one. Keep completed rewards and pay each stage once.
- Use the kit's [shared rows](./features.md#shared-rows-online) for listings in step 35. Reuse the
  same interface for separate guild rows in step 36. Guilds and the market never import or call each
  other or share data.

## How the rebuild ends

- In step 38, test [two economies](./avatars.md#its-economy) in fixtures only. Browse their listings
  and scores through the usual calls. Settle late play in the first economy after the second has
  scored. Check that items, gold, listings and scores stay in their own economy.
- In step 41, run the [removal checks](./walls.md#remove-the-examples) nightly. Remove guilds and
  the market separately, test a different slot layout and run a fight without placeholder items or
  quests.
- In step 42, set twenty briefs and their acceptance cases before assigning one to each fresh agent.
  Build in parallel from the same revision. At most two features may need a change to that core.
  Count each dependent feature once, even when several share one change. Test all twenty together.
  Independently check each brief against a shortcut, such as retaining leader powers after transfer.
- After all other steps, fold the built designs into the architecture docs in step 43. Fresh
  reviewers and the owner audit the architecture, boundaries, names, tools, commands, calls,
  AGENTS.md, skills and speculative machinery against the trials. Fix silent loss of play, duplicate
  pay and security faults. Open an issue for every other finding.

The owner designs the game by playing it after the audit. Defer the final combat model, gear layout,
progression, content and economy. Guild banks, loans, joint guild and market features, more boards,
player-facing seasons and rollovers have no build step.

## Three ways to play

- **Trade** avatars fight offline. They craft online, and see loot once the server has checked it.
- **Self-found** avatars can't trade. Nothing else differs.
- **Completely offline** avatars have no server, and never come online. They craft and loot at once,
  and all their time away counts.

Solo features run in all three modes. In the online game, calls to the features service need a
connection.

## Areas, by what a mistake costs

| Area                 | Owns                                                   | A mistake                | May import                                |
| -------------------- | ------------------------------------------------------ | ------------------------ | ----------------------------------------- |
| `modules/simulation` | Fights, hits, stats, the avatar, what an item is       | Breaks old play for good | `simulation`, `libs`                      |
| `modules/ownership`  | The ledger: every item, every counted thing, all holds | Can't be undone          | `item`, `libs`                            |
| `modules/play`       | The game's own code: play, pay and reports             | Stops every player's pay | `simulation`, `ledger`, `libs`            |
| `modules/replay`     | Playing a fight again, in a thread that can be ended   | Stops all pay online     | `simulation`, `libs`                      |
| `modules/keys`       | Making a loot key from the root                        | Gives away later drops   | `libs`                                    |
| `modules/device`     | Playing, saving and sending on the device              | Loses unsent play        | `simulation`, `libs`                      |
| `modules/solo`       | Quests, crafting, a shop, and the kit for features     | Is fixed tomorrow        | `ledger`, `item`, `libs`                  |
| `modules/online`     | The market, guilds and one XP board                    | Is fixed tomorrow        | `ledger`, `item`, `libs`, the kit         |
| `modules/accounts`   | Sign-in, sessions, signing a player's yes              | Is ordinary              | `libs`                                    |
| `libs`               | Names, exact JSON, hashes and rolls, a yes, the report | Reaches everyone         | `libs`                                    |
| `adapters`           | One outside system each                                | Stays inside it          | The module that declares its port, `libs` |
| `services`, `apps`   | Start-up code. The workshop is an app                  | Stops one service        | See [import rules](./walls.md#lint-rules) |
| `testing`            | The simulator of `bun verify`, and other test tools    | Lets a fault through     | Everything, and only tests import it      |

A **feature** is one folder that adds to the game, such as quests. The **kit** is the package that
every solo or online feature is built on. The **ledger** is the one record of who owns what. Any
area but `simulation`, `ownership` and `libs` may also import the types in the game's `contract.ts`.

## The services

```text
ONLINE, behind one web address                  COMPLETELY OFFLINE, one browser app
page: screens, and a worker that plays fights   page: the same screens and fight worker
  |-> web: passes each call on    (no file)       |-> calls the two workers itself
        |-> game, features or accounts
game: play, loot, ledger ----- game.db          worker: the game's own code ------ game.db
  |-> replay: plays it again      (no file)       |-> believes the fight it is sent
  |-> keys: the loot secrets      (no file)       |-> a random key, kept in save.db
  |-> accounts: is this session live?             |-> signer: always yes
features: solo and online ---- features.db      worker: solo features alone ------ features.db
  |-> game: pays, and reads reports               |-> the game's worker: the same
accounts: sign-in, a yes ----- accounts.db
  |-> game: whose avatar is it?
```

- **The web service is the one public address.** It serves the page and passes each call on to the
  game, features or accounts, which stay on the private network. It holds no data.
- **Solo features run in the features service,** or in a worker of their own offline. They read
  reports from the game, and pay through the ledger. A quest that loops forever never stops a fight.
- **The game hands the replay service
  [all that a fight needs](./service-calls.md#calls-between-services),** the rules file included.
  The replay service keeps no secret.
- **Only the keys service holds the loot key roots.** It gives the game a key for one stage, one
  craft or one node to reveal, so the game never holds a root.
- **Offline runs the same code on SQLite's browser build.** Five adapters differ (page link, file
  opener, trusting replay, signer, loot key), and so does one value: offline has no day's limit on
  play.
- **Screens live in the web app,** in a folder for each feature. A screen imports the design system
  and its feature's contract, never another feature's screens or any server code. The offline app
  shows the same ones, through the one import allowed between apps, `@vers/web/screens`.

## One owner for each avatar

An **owner** processes one avatar's requests in order and saves each change before replying. An
**entry** is one thing that the avatar did, such as starting or finishing a stage of a fight. To
**settle** an entry is to pay for it. The replay service plays the entry again outside the owner,
from the state that the last settled one left (`settled`) and the file of game rules that it was
played under (`rulesFile`). No request waits for a fight. One transaction then pays:

```ts
// modules/play. This entry closes a stage. Any other has no key, no drops and no report
const loot = await keys.readStageKey(avatarID, entry.id); // what its drops are rolled from
if (loot.kind === 'unknown') return loot; // no reply. It waits, and is tried again
const proof = await replay.play({ settled, entry, rulesFile, stageKey: loot.key });
if (proof.kind !== 'proved' && proof.kind !== 'differs') return proof; // it waits too
return owners.run(avatarID, (tx) => {
  if (!tx.play.isNext(entry.id, settled.entryID)) return 'moved'; // settled, or voided by a sign-out
  if (proof.kind === 'differs') return tx.play.hold(entry, proof); // kept, and an agent is told
  const fault = checkReportFigures(proof.figures);
  if (fault) return tx.play.hold(entry, fault); // keep the entry unpaid for repair
  const worn = readWorn(settled); // gear at stage open, empty until step 29
  tx.play.settle(entry, proof); // the entry, its XP and the level
  const paid = pickPaidDrops(proof.drops, tx.ledger.readAccount(avatarID)); // without lost marks
  const mint: Mint = { kind: 'mint', to: avatarID, ...paid };
  invariant(tx.ledger.submit({ key: entry.id, moves: [mint] }).kind === 'done'); // or undo it all
  tx.reports.add({ entry, figures: proof.figures, worn }); // the game adds time and settled XP
  return 'settled';
});
```

- **Only a match pays.** A busy, stopped or silent replay service makes the fight wait, and play
  goes on.
- **A fight that differs holds the avatar's pay,** and all that it plays later waits too. It means a
  bug in vers, so an agent is told, fixes it, and pays everything with
  [`bun holds retry`](./proving.md#held-avatars). The player sees that the fight is being checked.
- **A sale needs no owner,** because nothing runs between two lines of a SQLite transaction.
- **An old copy of a service can't save.** Each copy takes the next number when it starts, and every
  save checks it.

**One file is enough until late.** Checking fights uses the most processor time, and the replay
service can run as several copies. Saves are the next limit: one desktop PC does about 200 a second
when each is forced to the disk. Past that, saves share one write. When that isn't enough either,
the XP board and market can read a copy of the file.

## Items and the ledger

A feature sends the ledger a **batch** of **moves**, which all happen or none do. A **hold** keeps
an item for a feature, such as a market listing, and its **terms** set the buyer and price. A
**yes** is a player's signed consent. Here Ada has listed a sword under the hold `listing-44`, and
Bo buys it:

```ts
// ownership/ledger. Each caller's ledger is bound to its name, so no batch names a feature
const sale: Sell = { kind: 'sell', holdID: 'listing-44', itemID: sword, to: bo, price: gold(100) };
await ledger.submit({ key: 'order-81', consents: [bosYes], moves: [sale] });
// → { kind: 'done', moved: [the sword to bo, 100 gold to ada] }
//   | { kind: 'refused', why: 'terms-differ' } | { kind: 'in-use', untilMs } | { kind: 'unknown' }
```

```ts
// simulation/item
readItemLines(item); // → stored base lines, then each stored affix line in order

type Item = {
  id: ItemID;
  base: Name;
  baseLines: readonly StatLine[];
  class: ItemClass;
  affixes: readonly Affix[];
  madeFrom: readonly ItemID[];
};
type Affix = { affix: Name; roll: number; line: StatLine };
```

- **In step 6**, store the base lines and each resolved affix line with its roll before the ledger
  first saves items. Follow the [stored format rules](./switch.md#wiping-saved-avatars) for a change
  to existing saves. A craft copies the lines it keeps and resolves only the new modifier. Never
  reinterpret existing equipment when a definition changes or disappears.
- The ledger reserves each item ID, hold ID and completed batch key permanently. Resending a
  completed batch returns its recorded reply. A refused batch can be retried.
- A [market sale](./ledger.md) uses one `sell` move for both halves. A [shop sale](./features.md)
  uses `burn` and `give` in one atomic batch.
- Gold, wolf claws and hunt marks are counts with a name and an amount. Content sets which counts
  can be traded. A drop can require a mark regardless of which feature [granted it](./drops.md).
- A feature's faucet grants new gold up to its daily limit. Each grant records a reason. The shop
  burns the items it buys and pays from its faucet because it holds no inventory.
- **Goods leave a player only on their signed yes,** to that batch or the hold's terms. Consent
  expires.
- **Only the caller's inventory is available to a feature call.** A report handler gets rows for the
  reported avatar.
- **A listed item can't be worn.** A purchase transfers it, and withdrawal releases it to the
  seller.
- **An amount is a positive whole number,** and content sets each party's maximum balance.
- **A self-found avatar has an economy of its own,** and no move crosses economies.

## Reports, and the five fight events

```ts
// libs/report
interface Report {
  readonly stream: string; // 'play', or the feature's folder
  readonly avatarID: AvatarID;
  readonly number: number; // 1, 2, 3… for each stream and avatar
  readonly playedAtMs: number; // never before the last report's, or after the play arrived
  readonly figures: ReadonlyArray<Figure>;
  readonly worn: ReadonlyArray<Worn>; // gear at stage start, as in the reports design
}
type Figure = { name: FigureName; subject: string; amount: number }; // a misspelt name won't compile
// simulation/fight
type FightEvent =
  | { kind: 'died'; who: FighterID; by: FighterID }
  | { kind: 'hit-finished'; hit: Hit; lostMilli: number }
  | { kind: 'skill-used'; by: FighterID; skill: string }
  | { kind: 'wave-started'; wave: number }
  | { kind: 'woke' }; // your own timer went off
```

- A feature report copies the triggering report's avatar, time and gear. Play settles in the order
  the avatar played.
- **An effect acts through one move,** `hurt`, and reads stats of its own.
- **The first engine has one kind of damage, one pool of life and stats that add up.** Defer the
  [full damage model](./engine-effects.md#where-later-mechanics-fit). Damage over time does not
  count as a hit.

## Write a feature

Keep an [effect](./engine-effects.md#an-effect) in simulation. For a
[solo or online feature](./features.md), keep the calls and examples in its folder and the screens
in the web app. Ship an example whose expected outcome depends on the feature.

## What holds each wall

| Wall                                                               | Held by                                                                                                                           |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| Imports follow the table, never across features                    | Lint                                                                                                                              |
| Simulation code has no clock, wait or random call                  | Lint                                                                                                                              |
| Only the ledger writes ownership                                   | Lint, and one package that opens each file. SQLite has no logins                                                                  |
| A feature sees only its own state and rows                         | Type                                                                                                                              |
| A quest can't stop a fight, and the replay service keeps no secret | Separate services                                                                                                                 |
| The server never takes a result on the page's word                 | Check: no call's input holds an item, an avatar or a save. A played entry states its result, and the online game never pays by it |
| Any feature can go, and none is left unloaded                      | Check: CI deletes each in turn, and a script lists every folder                                                                   |
| The core doesn't grow unseen                                       | Check: `walls.json` lists its public types, down to each field                                                                    |

**[Check 12](./walls.md#checks) plays every solo example online and offline** and expects the same
rows. It fails when only one version uses a field or branch of `simulation`, `solo` or a report,
outside [the replay service's own playing](./walls.md#play-both-versions). The owner alone allows
another difference offline.

## Who decides during the rebuild

The technical lead decides names, implementation and contracts within the agreed design, including
calls, replies, events, ledger moves and item fields. Record those decisions for the step 43 audit.
Get the owner's approval for major architecture changes, weaker walls, game design and any change to
what players can lose.

## When something is missing

1. When only your feature needs it, keep it there.
2. When two features must interact, put the integration in a third folder named for both.
3. When a current example needs a missing mechanism, change the core in a pull request of its own.
   One feature is enough. The overseer
   [reviews and clears the change](./walls.md#clear-a-core-change).
4. Until then, leave the behaviour out and say so in the pull request's title. Never fake it.

## Decisions

- **Divide the project by what a mistake costs,** with hard walls, for hundreds of agents.
- **Run plain SQLite on both sides,** with a small owner for each avatar and no hosted database.
- **Keep the loot key roots in a service of their own,** because a leaked one predicts all drops.
- **Keep screens in the web app,** and publish the code and the odds.
- **A player who dies keeps all that the fight paid,** less the usual loss of XP.
- **Keep fight events few.** Saved avatars are disposable until the owner is attached to one.

## Designer's calls and assumptions

- **Five private services sit behind the public web service.** Each has one way to start.
- **One file for play and the ledger,** so a fight's XP and item land together.
- **An offline save can be wiped until the owner says that avatars are kept.** Say so on the page of
  the first public offline game. From then on, migrations read every old save.
- **Assumes the parts work together.** Test Safari, two tabs, a real volume and a restore in the
  build order's step 3. If a trial fails, correct this page.
- **Assumes that one file is enough.** The figure for saves is from one PC. Step 3 measures a
  volume.

## Accepted risks

- **A deploy stops trading and sign-in for a moment,** and a deploy of the web service stops all
  calls. Fights go on, on the device.
- **A dead disk loses about a second.** Devices send play again. A trade is undone for both sides,
  and each player is told once. Every listing closes and every session ends, so nothing that a
  player withdrew comes back.
- **A player can try a fight on their device first,** and start only one that they'd win.
  [The detector's comparison](./proving.md#constraints) shows it in their record. They never see
  loot early.
- **A quest can count a fight from just before it was taken,** when the server hadn't stored that
  fight yet. The fight was real.

## Builder decides

- Names inside a package, and table columns.
