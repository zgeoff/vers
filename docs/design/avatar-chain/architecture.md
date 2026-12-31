# How vers fits together

The original vers was a strong working prototype of a hard design: an idle game that plays offline
and is still multiplayer. It had gaps. An avatar's gear and build never counted in a fight, because
no single history put a fight, a gear change and a craft in one order. It also couldn't take
hundreds of agents building features side by side.

The rebuild closes those gaps and keeps what works:

- **Keep** the world map, sign-in with its two-factor and step-up checks, the screens and the feel
  of a fight. Their code moves over with its tests.
- **Rebuild** replay, reconciling, the fight engine and one history for each avatar, so that builds
  count.
- **Add** a workshop, so that the owner and agents can try content and prove the core works.
- **Give each thing one obvious place,** with fewer services and rules that hold the boundaries.

The rebuild ends when the owner spends an evening playing with small toy systems, then asks an agent
to rip them out and start on the real ones. Every toy is therefore the smallest thing that proves a
mechanism, and is easy to remove or replace. The owner designs the real game afterwards.

Follow this page wherever the designs disagree. The build order is in
[the build plan](https://github.com/zgeoff/vers/issues/1921), and these docs describe the finished
state.

## The shape

Each layer builds on the ones below it, and a client reaches a server only through a contract.
[The import rules](./walls.md#import-rules) say exactly who may import what.

```text
what people open   apps/web     apps/desktop
the game client    screens, map, fight view
the device         plays, saves and sends, wherever the app runs it
the servers        game     features     replay     keys     accounts
features           shop, quests, crafting, trading, a guild
play               settles fights
ownership          ledger: who has what
rules              rules ─▶ fight, item, effects
shared             the world map, rolls, exact JSON, SQLite

workshop CLI  ──┐
                ├──▶ modules/workshop ──▶ rules     nothing below knows the workshop exists
workshop page ──┘
```

**The game client and the device are two packages, and an app joins them.** `modules/game-client` is
the screens, the map and the fight view, and always runs in a page. `modules/device` plays, saves
and sends, and has no page, React, worker or browser storage in it.

The device and the fight rules never run on the same side as the screens' code, in any app. They
talk only in [plain messages](./device.md#the-interface). A game that keeps this rule can move to a
new shell without a rewrite.

```text
              the screens' side              the device's side
web           the page            ◀──────▶   a worker in the browser
desktop       the web view        ◀──────▶   a Bun program beside it
```

## One game in every app

There are two apps and one game. [The web app](./web-app.md) and [the desktop app](./desktop.md)
both offer the same three ways to play:

- **Trade** avatars fight offline. They craft online, and see loot once the server has checked it.
- **Self-found** avatars can't trade. Nothing else differs.
- **[Completely offline](./offline-game.md)** avatars have no server, and never come online. They
  craft and loot at once, and all their time away counts.

An app picks the parts at start-up. Nothing past start-up asks which app it's in, or whether there
is a server. The differences between the ways to play come from the avatar and its list of features.
A call can go unanswered in any app, and the screen then says so and tries again.

## The folders

The repo keeps its packages in six flat folders. Give a piece of code its own module only when one
of these holds:

- more than one thing runs it;
- it's a feature that the owner would want to rip out;
- a mistake in it can't be undone, which is the ledger alone.

Otherwise make it a folder in the one thing that runs it. A package is named `@vers/` and its
folder's name.

```text
apps/       web  desktop  workshop-cli  workshop-web  operator-cli  umami  bugsink
services/   game  features  replay  keys  accounts
modules/    game-client  device
            rules  fight  effect-bleeding  item  stats  chain  rolls  worldmap
            play  ledger  sqlite  local-game  workshop
            feature  shop  quests  crafting  trading  guild
adapters/   sqlite-bun  sqlite-browser  device-browser  device-desktop
            service-http  device-http  game-http  replay-http  keys-http
            accounts-http  link-worker  drafts-disk  mail-resend
            telemetry-otel  file-copies-litestream
libs/       device-contract  game-contract  ledger-contract  replay-contract
            keys-contract  accounts-contract  feature-contract  shop-contract
            workshop-contract  chain-contract  contract-base
            design-system  panda-preset  styled-system
            caller  canonical-json  report  trace
testing/    core-simulator  play-simulator  foundation  ledger-checks  rules-file
            sqlite-test  device-browser-test  contract-snapshot  test-signer
            qa-account  load-harness  mock-services  service-test-utils
            client-test-utils  test-utils
infra/  scripts/  docs/  patches/  preview/
```

The later steps of [the build plan](https://github.com/zgeoff/vers/issues/1921) add the packages
that the repo doesn't have yet. Here is what the packages with the least obvious names are for.

| Package                       | What it's for                                                      |
| ----------------------------- | ------------------------------------------------------------------ |
| `adapters/link-worker`        | Carries calls between the page and the workers, over message ports |
| `libs/chain-contract`         | The schemas of a chain's entries, steps and content                |
| `testing/foundation`          | Starts the real services together, and runs `bun run walls`        |
| `testing/core-simulator`      | Plays the new game in one process, with failures between saves     |
| `testing/play-simulator`      | Plays the original game at random, until the switch deletes it     |
| `testing/device-browser-test` | Runs the device's store in real browsers                           |
| `testing/contract-snapshot`   | Writes the snapshot that each contract commits                     |
| `testing/service-test-utils`  | Gives a service's tests their callers, tokens and test database    |

Each feature after the shop adds a contract lib of its own. `fight` stays out of `rules` so that an
effect can use it and still be ripped out.

### Where does this live?

| You're adding                                            | Put it in                                                                 | It may import                                   |
| -------------------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------- |
| A quest, a craft, a shop, a guild or a market            | `modules/<name>`                                                          | The feature kit, `item`, its own contract, libs |
| The calls that a page makes to it                        | `libs/<name>-contract`                                                    | Libs                                            |
| Its screen                                               | `modules/game-client/src/<name>`                                          | The shared look, and its own contract           |
| Something that joins two features                        | `modules/<a>-and-<b>`                                                     | The same as a feature, and the two it joins     |
| An effect, such as bleeding                              | `modules/effect-<name>`                                                   | `fight`, libs                                   |
| A kind of encounter                                      | `modules/fight/src/encounters/<kind>`                                     | `fight`, libs                                   |
| An affix, a base, an enemy or a number                   | The content file. No code                                                 | Nothing                                         |
| A new sort of affix, such as one that changes a skill    | `modules/item`                                                            | `stats`, `rolls`, libs                          |
| A map rule, or the map's shape                           | `modules/worldmap`                                                        | Libs                                            |
| How the map looks                                        | `modules/game-client/src/map`                                             | `worldmap`, the shared look                     |
| A workshop command                                       | Its call in `libs/workshop-contract`, and its logic in `modules/workshop` | Rules, libs                                     |
| A command for running the live game, such as `bun holds` | Its call in `libs/game-contract`, and its command in `apps/operator-cli`  | Libs                                            |
| A call to a service                                      | `libs/<service>-contract`                                                 | Libs                                            |
| A table                                                  | The module that owns it. A feature uses the kit's rows and adds no table  | `sqlite`                                        |
| A link to an outside system                              | `adapters/<port>-<system>`                                                | The one module that needs it, libs              |

[Hold the boundaries](./walls.md) has the import rules and the checks.

### Move the original code

When new code needs something that the original has, move it over with its tests. Rewrite it only
when it can't do the job, and say why in the pull request. The original behaviour that a player sees
stays, unless a design here changes it.

## The services

```text
ONLINE, behind one web address                  COMPLETELY OFFLINE, inside the app
page: screens                                   page: the same screens
device's side: plays fights                     device's side: plays fights
  |-> web: passes each call on    (no file)       |-> modules/local-game
        |-> game, features or accounts
game: play, loot, ledger ----- game.db          worker: the game's own code ------ game.db
  |-> replay: plays it again      (no file)       |-> believes the fight it is sent
  |-> keys: the loot secrets      (no file)       |-> a random key, kept in save.db
  |-> accounts: is this session live?             |-> signer: always yes
features: every feature ------ features.db      worker: solo features alone ------ features.db
  |-> game: pays, and reads reports               |-> the game's worker: the same
accounts: sign-in, a yes ----- accounts.db
```

- **The web service is the one public address.** It serves the page and passes each call on to the
  game, features or accounts, which stay on the private network. It holds no data.
- **Features run in the features service,** or in a worker of their own offline. They read reports
  from the game, and pay through the ledger. A quest that loops forever never stops a fight.
- **The game hands the replay service
  [all that a fight needs](./service-calls.md#calls-between-services),** the rules file included.
  The replay service keeps no secret.
- **Only the keys service holds the loot key roots.** It gives the game a key for one stage, one
  craft or one node to reveal, so the game never holds a root.
- **Offline runs the same code on local stand-ins.** [`modules/local-game`](./offline-game.md) holds
  them, and one value differs: offline has no day's limit on play.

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
  const worn = readWorn(settled); // the gear in the build that this stage opened with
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

Checking fights uses the most processor time, and the replay service can run as several copies.
Follow the [Fly measurements and batching rule](./sqlite.md#fly-volume) for saves. If sharing
commits isn't enough, the market can read a copy of the file.

## Items and the ledger

A feature sends the ledger a **batch** of **moves**, which all happen or none do. A **hold** keeps
an item for a feature, such as a market listing, and its **terms** set the buyer and price. A
**yes** is a player's signed consent. Here Ada has listed a sword under the hold `listing-44`, and
Bo buys it:

```ts
// modules/ledger. Each caller's ledger is bound to its name, so no batch names a feature
const sale: Sell = { kind: 'sell', holdID: 'listing-44', itemID: sword, to: bo, price: gold(100) };
await ledger.submit({ key: 'order-81', consents: [bosYes], moves: [sale] });
// → { kind: 'done', moved: [the sword to bo, 100 gold to ada] }
//   | { kind: 'refused', why: 'terms-differ' } | { kind: 'in-use', untilMs } | { kind: 'unknown' }
```

```ts
// modules/item
readItemLines(item); // → stored base lines, then each stored affix line in order

type Item = {
  id: ItemID;
  base: Name;
  baseLines: readonly StatLine[];
  class: ItemClass;
  rarity: Name;
  affixes: readonly Affix[];
  madeFrom: readonly ItemID[];
};
type Affix = { affix: Name; roll: number; line: StatLine };
```

- An item stores its base lines, and each affix line with its roll. A craft copies the lines it
  keeps and resolves only the new one. Nothing reinterprets existing gear when a definition changes
  or goes.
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
// modules/fight
type FightEvent =
  | { kind: 'died'; who: FighterID; by: FighterID }
  | { kind: 'hit-finished'; hit: Hit; lostMilli: number }
  | { kind: 'skill-used'; by: FighterID; skill: string }
  | { kind: 'enemies-arrived'; group: number } // a wave, or the next wolves
  | { kind: 'woke' }; // your own timer went off
```

- A feature report copies the triggering report's avatar, time and gear. Play settles in the order
  the avatar played.
- **An effect acts through one move,** `hurt`, and reads stats of its own.
- **The first engine has one kind of damage, one pool of life and stats that add up.** Defer the
  [full damage model](./engine-effects.md#where-later-mechanics-fit). Damage over time does not
  count as a hit.

## What the toys prove

For each toy, name the mechanism, the smallest playable example and what must still work without it.
Keep placeholder names, numbers and game choices in the feature or the content. A toy can also be
**replaced** by something shaped differently, and nothing else changes.

| Mechanism                             | Smallest example                                                                      | After removal                                            |
| ------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| A fight has more than one shape       | Waves of enemies, and wolves that keep arriving until time runs out                   | The other kind still plays and pays                      |
| Effects react to fight events         | One wolf bleeds                                                                       | Plain hits still land                                    |
| Detail from a fight reaches a screen  | Hit numbers float over the fight                                                      | The fight still draws                                    |
| Build choices reach replay            | Equip a sword and body armour and choose one of two skills, offline and mid-fight     | The starting build still fights and earns XP             |
| A signed batch pays once              | Sell a drop to the shop for gold, online and completely offline                       | Fights still pay XP and mint drops                       |
| Quests read settled reports           | Count 5 kills for one quest and 10 for another                                        | Settlement still writes reports                          |
| Consent covers a whole hand-in        | Turn in 5 settled wolf claws once. Refuse 4 or an unverified drop                     | Other counts still drop and move                         |
| A mark controls a drop                | Take the hunt, then hand in one wolf head and burn the mark with it                   | Ordinary drops still pay                                 |
| A craft replaces an item once         | Pay to add one modifier in an empty slot. Retry the craft                             | Existing gear keeps its stats and can change hands       |
| A run carries progress between stages | Three stages with more wolves each time. Change weapons at a break, on another device | One-stage fights still settle once                       |
| A hold settles competing claims       | List one item at a fixed price, browse and buy it, or withdraw it                     | Guild invitations still work                             |
| A feature works at a set time         | The listing [expires](./features.md#work-at-a-set-time)                               | Rows with no time still work                             |
| Members share state and permissions   | Create a guild, invite, accept or decline, transfer leadership, leave and disband     | Two players still trade                                  |
| The history can be read from outside  | One command [ranks avatars by abandoned fights](./proving.md#the-cheat-detector)      | Nothing in the game changes, because nothing knows of it |

- A break preserves the next stage. An explicit abort ends the run. The next attempt starts at stage
  one. Keep completed rewards and pay each stage once.
- Guilds and the market never import or call each other or share data.

The rebuild closes with a trial and an audit. Fresh agents replace toys with differently shaped
ones. The owner and fresh reviewers then audit the boundaries, names, commands, `AGENTS.md` and
skills, and the findings are fixed before the rebuild ends. The designs then move into the
architecture docs.

## Who decides

The technical lead decides names, boundaries, contracts and core types inside the agreed design,
including each new event, ledger move and item field, and records the decision for the audit. The
owner decides:

- the switch from the old game, and deleting its database, by its exact name;
- each secret, by app and secret name, when it is created;
- spending, and a library that the plan doesn't name;
- a change to the plan's shape, and anything a player would notice that isn't agreed.

## When something is missing

1. When only your feature needs it, keep it there.
2. When two features must interact, put the integration in a third module named for both.
3. When a current example needs a missing mechanism, change the core in a pull request of its own.
   One feature is enough. The lead decides the new event, ledger move or item field.
4. Until then, leave the behaviour out and say so in the pull request's title. Never fake it.

## Decisions

- **There is one game in every app,** and the device never runs on the screens' side.
- **Waves are one kind of encounter,** and the engine never assumes them.
- **Run plain SQLite on both sides,** with a small owner for each avatar and no hosted database for
  play.
- **Keep the loot key roots in a service of their own,** because a leaked one predicts all drops.
- **Each kill pays in full,** when the player leaves too. A defeat costs the usual loss of XP.
- **Keep fight events few.** Saved avatars are disposable until the owner says otherwise.
- **Agents publish content freely** while the owner is still playing with it.

## Designer's calls and assumptions

- **Five private services sit behind the public web service.** Each has one way to start.
- **One file for play and the ledger,** so a fight's XP and item land together.
- **The ledger, `play` and the feature kit write their own SQL,** and only the two SQLite adapters
  open a file. A sale and a fight's pay can then share one transaction, and the same SQL runs in the
  browser.
- **Some departures from the shared architecture rules stay:**
  - An open fight keeps its older rules version, or honest play would earn nothing.
  - `accounts.db` has no event row for each change, because nothing would read one.
  - `service-http` fills no port. It's how a service listens, and only start files use it.
  - `device-browser` and `device-desktop` each fill several ports of one module.
  - vers has no release tool, because it publishes nothing and each push to `main` deploys.
- **Assumes one file can sustain the service's load.** The Fly trials measured individual write
  times. Before the switch, run steady play, a catch-up and trading together on the real machine,
  and measure each save and the wait for pay. When it can't keep up, bring the numbers to the lead
  before going on.

## Accepted risks

- **A deploy stops trading and sign-in for seconds,** and a deploy of the web service stops all
  calls. Fights go on, on the device.
- **A dead disk loses what changed since the last copy.** Devices send play again. A trade is undone
  for both sides, and each player is told once. Every listing closes and every session ends, so
  nothing that a player withdrew comes back.
- **A player can try a fight on their device first,** and start only one that they'd win.
  [The detector](./proving.md#the-cheat-detector) doesn't find it. They never see loot early.
- **A quest can count a fight from just before it was taken,** when the server hadn't stored that
  fight yet. The fight was real.
- **An iPhone may clear a save or freeze play.** Play that was sent is safe, and the page asks to
  keep storage. Nobody has tried one.

## Builder decides

- Names inside a package, and table columns.

## Out of scope

| Left out                                                                                                 | Why                                                                                     |
| -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Real items, enemies, quests, classes, passives, combat numbers, seasons, leaderboards, guild banks, fees | The owner designs the real game after the toys work                                     |
| A phone app                                                                                              | There are two apps. The line between the sides leaves room for one                      |
| Deleting an account, and signing in through another company                                              | Neither exists today, and sign-in is kept as it is                                      |
| Hosting the workshop page                                                                                | It runs from the repo, for the owner and agents                                         |
| Notifications outside the screen                                                                         | No feature needs one                                                                    |
| Playing stages again to find picked fights, and acting on a report                                       | There are no players to catch. The history keeps what it would need                     |
| Workshop plans for a whole run                                                                           | Single fights are enough to tune the toys                                               |
| Signed installers and their certificates                                                                 | They cost money, and only the owner installs the app                                    |
| Keeping old saves through a change of format                                                             | vers has no players. A changed format [wipes avatars](./switch.md#wiping-saved-avatars) |
