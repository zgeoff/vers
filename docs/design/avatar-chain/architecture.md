# How vers fits together

vers is an idle game that a player's own device plays. The device records each choice, a server
plays the fight again, and the game pays XP, items and gold only when the two match. This page says
how the code is divided so that hundreds of agents can build it at once. Where another design
disagrees with it, follow this page.

**No fight has run on this shape yet.** Steps 8 and 9 of
[the build order](./README.md#the-build-order) prove it with one fight, one drop and one sale,
online and then offline. The game that is live today runs on Postgres and stays playable until
[the switch](./switch.md), which moves the accounts over and starts every avatar again.

## Three ways to play

- **Trade** avatars fight offline. They craft online, and see loot once the server has checked it.
- **Self-found** avatars can't trade. Nothing else differs.
- **Completely offline** avatars have no server, and never come online. They craft and loot at once,
  and all their time away counts.

**Whatever you could do alone on a plane runs in all three.** Anything else is online only.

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
| `modules/online`     | The market, guilds, ladders                            | Is fixed tomorrow        | The same, and the kit                     |
| `modules/accounts`   | Sign-in, sessions, signing a player's yes              | Is ordinary              | `libs`                                    |
| `libs`               | Names, exact JSON, hashes and rolls, a yes, the report | Reaches everyone         | `libs`                                    |
| `adapters`           | One outside system each                                | Stays inside it          | The module that declares its port, `libs` |
| `services`, `apps`   | Start-up code. The workshop is an app                  | Stops one service        | Everything but each other                 |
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

An **owner** is a few lines of code that take one avatar's requests in turn, and save before they
answer. An **entry** is one thing that the avatar did, such as starting or finishing a stage of a
fight. To **settle** an entry is to pay for it. The replay service plays the entry again outside the
owner, from the state that the last settled one left (`settled`) and the file of game rules that it
was played under (`rulesFile`). No request waits for a fight. One transaction then pays:

```ts
// modules/play. This entry closes a stage. Any other has no key, no drops and no report
const loot = await keys.readStageKey(avatarID, entry.id); // what its drops are rolled from
if (loot.kind === 'unknown') return loot; // no reply. It waits, and is tried again
const proof = await replay.play({ settled, entry, rulesFile, stageKey: loot.key });
if (proof.kind !== 'proved' && proof.kind !== 'differs') return proof; // it waits too
return owners.run(avatarID, (tx) => {
  if (!tx.play.isNext(entry.id, settled.entryID)) return 'moved'; // settled, or voided by a sign-out
  if (proof.kind === 'differs') return tx.play.hold(entry, proof); // kept, and an agent is told
  tx.play.settle(entry, proof); // the entry, its XP and the level
  const paid = pickPaidDrops(proof.drops, tx.ledger.readAccount(avatarID)); // without lost marks
  const mint: Mint = { kind: 'mint', to: avatarID, ...paid };
  invariant(tx.ledger.submit({ key: entry.id, moves: [mint] }).kind === 'done'); // or undo it all
  tx.reports.add({ entry, figures: proof.figures }); // the game adds the time and the gear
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
ladders and market search read a copy of the file.

## Items and the ledger

A feature sends the ledger a **batch** of **moves**, which all happen or none do. A **hold** keeps
an item for a feature, such as a market listing, and its **terms** say who may buy or borrow it. A
**yes** is a player's signed consent. Here Ada has listed a sword under the hold `listing-44`, and
Bo buys it:

```ts
// ownership/ledger. Each caller's ledger is bound to its name, so no batch names a feature
const sale: Sell = { kind: 'sell', holdID: 'listing-44', itemID: sword, to: bo, price: gold(100) };
await ledger.submit({ key: 'order-81', consents: [bosYes], moves: [sale] });
// → { kind: 'done', moved: [the sword to bo, 100 gold to ada] }
//   | { kind: 'refused', why: 'terms-differ' } | { kind: 'in-use', untilMs } | { kind: 'unknown' }
// libs/ledger-contract
type Move = Burn | Craft | Give | HoldGoods | Lend | Release | Sell; // the game alone also has Mint
type Term = { to: 'anyone' | ReadonlyArray<AvatarID> } & (
  | { kind: 'lend' }
  | { kind: 'sell'; for: Count }
);
// simulation/item. It never changes: a craft burns it and makes another. ItemClass is in libs/names
type Item = {
  id: ItemID; // the items design has what a base and an affix are
  base: Name;
  class: ItemClass;
  affixes: ReadonlyArray<Affix>;
  madeFrom: ReadonlyArray<ItemID>;
};
```

- **An item's ID, a hold's ID and a batch's key are each used once, ever.** A batch that was done
  gets its first answer when it is sent again. One that was refused can be tried again.
- **A sale is one move.** The ledger does both halves, so a gift or a refund is never a payment.
- **Gold, wolf claws and the mark of a hunt are counts,** each a name and a number. The content says
  which of them can be traded. A drop can need a mark, and the core never learns that
  [a quest gave it](./drops.md).
- **New gold comes from a feature's faucet,** which has a limit for each day and states a reason for
  each grant. A shop owns nothing, so it burns what it buys and pays from its faucet.
- **Goods leave a player only on their signed yes,** to that batch or the hold's terms. A yes runs
  out.
- **A feature reads the goods of the player who called it,** and of no other avatar.
- **Nobody wears their own item while it's listed.** A lent item can't be sold or released until its
  loan ends, and a loan can't end while the borrower's device may be playing with the item.
- **An amount is a positive whole number,** and the content sets the most that one party can have.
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
  readonly worn: ReadonlyArray<{ itemID: ItemID; class: ItemClass; lentBy: Lender | null }>;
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

- **A feature never writes a time or what was worn.** It names the report that caused its own, and
  the service copies both, for the same avatar alone. Play settles in the order it was played.
- **An effect acts through one move,** `hurt`, and reads stats of its own.
- **The first engine has one kind of damage, one pool of life and stats that add up.** The game's
  damage model has [a place to go](./engine-effects.md#where-later-mechanics-fit), and nothing of it
  is built. Damage over time isn't a hit.

## Write a feature

Make one folder: an ailment's in `simulation`, a quest's in `solo`. Ship an example that needs it.

```ts
export const bleeding = defineEffect({
  id: 'bleeding',
  stats: ['bleeding/chance', 'bleeding/damage'],
  start: { by: '', tickMilli: 0, ticksLeft: 0 },
  react: (wound, event, view) => {
    if (event.kind === 'woke') return tick(wound, view); // hurts, then asks to wake again
    if (event.kind !== 'hit-finished' || event.hit.to !== view.self) return null;
    const { by } = event.hit; // whoever opened the wound gets the kill
    if (view.roll('open') >= view.readStat(by, 'bleeding/chance')) return null;
    const state = { by, tickMilli: view.readStat(by, 'bleeding/damage'), ticksLeft: 8 };
    return wound.ticksLeft > 0 ? { state } : { state, wakeAfterUs: 500_000 }; // keeps a due tick
  },
});

// contract and rowSchema say what its calls take and what a row of it holds
export const createQuest = ({
  ledger,
}: FeatureDeps): Feature<'quest', QuestRow, typeof contract> => ({
  id: 'quest',
  contract,
  rowSchema,
  faucetPerDay: [{ name: 'gold', amount: 1_000_000 }],
  figures: ['quest/finished'],
  // each report once. A fight that was stored before the player took the quest never counts
  onReport: (report, { rows }) => rows.updateAll((row) => addKills(row, report)),
  calls: {
    claim: async (player, { questID }) => {
      const row = player.rows.read(questID);
      if (row === null || row.kills < 5) return { kind: 'not-finished' };
      return ledger.submit(buildReward(player.avatarID, questID));
    },
  },
});
```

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

**CI plays every solo example both online and offline,** and expects the same rows. It fails when
only one version uses a field or branch of `simulation`, `solo` or a report, outside
[the replay service's own playing](./walls.md#play-both-versions). The owner alone allows another
difference offline.

## When something is missing

1. When only your feature needs it, keep it there.
2. When two features must meet, make a third folder named for both, such as `guild-and-market`.
3. When the core lacks it, change the core in a pull request of its own. One feature that needs it
   is enough. The overseer questions the change, clears it, and asks the owner about each new event,
   ledger move or item field.
4. Until then, leave the behaviour out and say so in the pull request's title. Never fake it.

## Decisions

- **Divide the project by what a mistake costs,** with hard walls, for hundreds of agents.
- **Run plain SQLite on both sides,** with a small owner for each avatar and no hosted database.
- **Keep the loot key roots in a service of their own,** because a leaked one predicts all drops.
- **Keep screens in the web app,** and publish the code and the odds.
- **A player who dies keeps all that the fight paid,** less the usual loss of XP.
- **Keep fight events few.** Saved avatars are disposable until the owner is attached to one.

## Designer's calls and assumptions

- **Five services, each with one way to start, behind one public address.**
- **One file for play and the ledger,** so a fight's XP and item land together.
- **An offline save can be wiped until the owner says that avatars are kept.** Say so on the page of
  the first public offline game. From then on, migrations read every old save.
- **Assumes the parts work together.** Test Safari, two tabs, a real volume and a restore in the
  build order's step 3, before anything is built on them. If one fails, correct this page.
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
