# How vers fits together

Read this page before any other design in this folder. Where one disagrees with it, follow this.

## Three ways to play

- **Trade** avatars fight offline. They craft online, and see loot once the server has checked it.
- **Self-found** avatars can't trade. Nothing else differs.
- **Completely offline** avatars have no server, and never come online. They craft and loot at once,
  and all their time away counts.

**Could you do it alone on a plane?** Then it runs in all three. Anything else is online only.

## Areas, by what a mistake costs

| Area                | Owns                                                | A mistake                | May import                                |
| ------------------- | --------------------------------------------------- | ------------------------ | ----------------------------------------- |
| `modules/replayed`  | Fights, hits, stats, the avatar, what an item is    | Breaks old play for good | `replayed`, `libs`                        |
| `modules/ownership` | The ledger: who has each item, all money, all holds | Can't be undone          | `item`, `libs`                            |
| `modules/play`      | The game's own code: play, pay and reports          | Stops every player's pay | `replayed`, `ledger`, `libs`              |
| `modules/device`    | Playing, saving and sending on the device           | Loses unsent play        | `replayed`, play's contract, `libs`       |
| `modules/solo`      | Quests, crafting, a shop, and the kit for features  | Is fixed tomorrow        | `ledger`, `item`, `libs`                  |
| `modules/online`    | The market, guilds, ladders                         | Is fixed tomorrow        | The same, and the kit                     |
| `modules/accounts`  | Sign-in, sessions, signing a player's yes           | Is ordinary              | `libs`                                    |
| `libs`              | Names, item classes, a signed yes, the report       | Reaches everyone         | `libs`                                    |
| `adapters`          | One outside system each                             | Stays inside it          | The module that declares its port, `libs` |
| `services`, `apps`  | Start-up code. The workshop is an app               | Stops one service        | Everything but each other                 |
| `testing`           | The simulator of `bun verify`, and other test tools | Lets a fault through     | Everything, and only tests import it      |

## The services

```text
ONLINE, behind one web address                  COMPLETELY OFFLINE, one browser app
page: screens, and a worker that plays fights   page: the same screens and fight worker
  |-> web: passes each call on    (no file)       |-> calls the two workers itself
        |-> game, features or accounts
game: play, loot, ledger ----- game.db          worker: the game's own code ------ game.db
  |-> checker: replays a fight    (no file)       |-> believes the fight it is sent
  |-> keys: the loot secrets      (no file)       |-> a random key, kept in save.db
features: solo and online ---- features.db      worker: solo features alone ------ features.db
  |-> game: pays, and reads reports               |-> the game's worker: the same
accounts: sign-in, a yes ----- accounts.db      signer: always yes
  |-> game: whose avatar is it?
```

- **The web service is the one public address.** It serves the page and passes each call on to the
  game, features or accounts, which stay on the private network. It holds no data.
- **Solo features run in the features service,** or in a worker of their own offline. They read
  reports from the game, and pay through the ledger. A quest that loops forever never stops a fight.
- **The checker is handed everything,** the rules file included, and keeps no secret.
- **Only the keys service holds the loot key roots.** It gives the game a key for one stage, one
  craft or one node to reveal, so the game never holds a root.
- **Offline runs the same code on SQLite's browser build.** Five adapters differ (page link, file
  opener, checker, signer, loot key), and one value: the day's limit on play, which is none.
- **Screens live in the web app,** in a folder for each feature. A screen imports the design system
  and its feature's contract, never another feature's screens or any server code. The offline app
  shows the same ones, through the one import allowed between apps, `@vers/web/screens`.

## One owner for each avatar

An owner takes one avatar's requests in turn, and saves before it answers. The checker runs outside
it, so no request waits for a fight. One transaction then pays:

```ts
// modules/play. This entry closes a stage. Any other has no key, no items and no report
const stageKey = await keys.readStageKey(avatarID, entry.id);
const proof = await checker.play({ settled, entry, rulesFile, stageKey });
if (proof.kind !== 'proved' && proof.kind !== 'differs') return proof; // it waits, and is tried again
return owners.run(avatarID, (tx) => {
  if (!tx.play.isNext(entry.id, settled.entryID)) return 'moved'; // settled, or voided by a sign-out
  if (proof.kind === 'differs') return tx.play.hold(entry, proof); // kept, and an agent is told
  tx.play.settle(entry, proof); // the entry, its XP and the level
  const mint: Mint = { kind: 'mint', items: proof.items, to: avatarID };
  invariant(tx.ledger.submit({ key: entry.id, moves: [mint] }).kind === 'done'); // or undo it all
  tx.reports.add({ entry, figures: proof.figures }); // the game adds the time and the gear
  return 'settled';
});
```

**Only a match pays.** A busy, stopped or silent checker makes the fight wait, and play goes on.
Nothing runs between two lines of a SQLite transaction, so a sale needs no owner. Each copy of a
service takes the next number when it starts, and every save refuses a copy with an old number.

## Items and the ledger

```ts
// ownership/ledger. Each caller's ledger is bound to its name, so no batch names a feature
const sale: Sell = { kind: 'sell', holdID: 'listing-44', itemID: sword, to: bo, price: gold(100) };
await ledger.submit({ key: 'order-81', consents: [bosYes], moves: [sale] });
// → { kind: 'done', moved: [the sword to bo, 100 gold to ada] }
//   | { kind: 'refused', why: 'terms-differ' } | { kind: 'in-use', untilMs } | { kind: 'unknown' }
type Move = Burn | Craft | Give | HoldGoods | Lend | Release | Sell; // the game alone also has Mint
type Term = { to: 'anyone' | ReadonlyArray<AvatarID> } & (
  | { kind: 'lend' }
  | { kind: 'sell'; for: Money }
);
// replayed/item. It never changes: a craft burns it and makes another. ItemClass is in libs/names
type Item = { id: ItemID; base: Name; class: ItemClass; affixes: Affix[]; madeFrom: ItemID[] };
```

- **An ID is used once, ever:** an item's, a hold's or a batch's key. A batch that was done gets its
  first answer when it is sent again. One that was refused can be tried again.
- **A sale is one move.** The ledger does both halves, so a gift or a refund is never a payment. A
  shop owns nothing, so it burns what it buys and pays with new gold.
- **Goods leave a player only on their signed yes,** to that batch or the hold's terms. It runs out.
- **Nobody wears their own item while it's listed.** A lent item can't be sold or released until its
  loan ends, and a loan can't end while the borrower's device may be playing with the item.
- **An amount is a positive whole number.** The ledger refuses a balance over 1,000,000,000,000, and
  stops each feature at its limit for the day.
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
// replayed/fight
type FightEvent =
  | { kind: 'died'; who: FighterID; by: FighterID }
  | { kind: 'hit-finished'; hit: Hit; end: 'avoided' | 'intercepted' | 'landed'; dealt: Damage }
  | { kind: 'skill-used'; by: FighterID; skill: string }
  | { kind: 'wave-started'; wave: number }
  | { kind: 'woke' }; // your own timer went off
```

- **A feature never writes a time or what was worn.** It names the report that caused its own, and
  the service copies both, for the same avatar alone. Play settles in the order it was played.
- **An effect acts through two moves,** `hurt` and `recover`, and through lines on its own stats.
- **A hit takes the steps of the [damage model](../../game-design/attributes-damage-model.md),** and
  an effect can change one. An avoided hit deals nothing, and an intercepted one may still hurt.
  Damage over time isn't a hit.

## Write a feature

Make one folder: an ailment's in `replayed`, a quest's in `solo`. Ship an example that needs it.

```ts
export const bleeding = defineEffect({
  id: 'bleeding',
  stats: ['bleeding/chance', 'bleeding/damage'],
  start: { by: '', tickMilli: 0, ticksLeft: 0 },
  react: (wound, event, view) => {
    if (event.kind === 'woke') return tick(wound, view); // hurts, then asks to wake again
    if (event.kind !== 'hit-finished' || event.end === 'avoided') return null;
    if (event.hit.to !== view.self) return null;
    const { by } = event.hit; // whoever opened the wound gets the kill
    if (view.roll('open') >= view.readStat(by, 'bleeding/chance')) return null;
    const state = { by, tickMilli: view.readStat(by, 'bleeding/damage'), ticksLeft: 8 };
    return wound.ticksLeft > 0 ? { state } : { state, wakeAfterUs: 500_000 }; // keeps a due tick
  },
});

export const createQuest = ({ rows, ledger }: FeatureDeps<QuestRow>): Feature<'quest'> => ({
  id: 'quest',
  // counts a report once, and only when it was played after the player took the quest
  onReport: (report) => rows.update(report.avatarID, (row) => addKills(row, report)),
  calls: {
    claim: async (player, questID) => {
      const row = await rows.readFinished(player, questID);
      return row === null ? { kind: 'not-finished' } : ledger.submit(buildReward(player, row));
    },
  },
});
```

## What holds each wall

| Wall                                                  | Held by                                                                                                                    |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Imports follow the table, never across features       | Lint                                                                                                                       |
| Replayed code has no clock, wait or random call       | Lint                                                                                                                       |
| Only the ledger writes ownership                      | Lint, and one package that opens each file. SQLite has no logins                                                           |
| A feature sees only its own state and rows            | Type                                                                                                                       |
| A quest can't stop a fight, or a replay read a secret | Separate services                                                                                                          |
| The server takes choices, never results               | Check: no call's input holds an item, an avatar or a save. A played entry states its result, and the game never pays by it |
| Any feature can go, and none is left unloaded         | Check: CI deletes each in turn, and a script lists every folder                                                            |
| The core doesn't grow unseen                          | Check: `walls.json` lists its public types, down to each field                                                             |

**CI plays every solo example both online and offline,** and expects the same rows. It fails when
only one version uses a field or branch of `replayed`, `solo` or a report. The owner alone allows
another difference offline.

## When something is missing

1. When only your feature needs it, keep it there.
2. When two features must meet, make a third folder named for both, such as `guild-and-market`.
3. When the core lacks it, change the core in a pull request of its own. One feature that needs it
   is enough. The overseer questions the change, clears it, and asks the owner about each new event,
   ledger move or item field.
4. Until then, leave the behaviour out and say so in the pull request's title. Never fake it.

## Decisions

- **Divide the project by what a mistake costs,** with hard walls, for hundreds of agents.
- **Run plain SQLite on both sides,** with a small owner for each avatar and no hosted platform.
- **Keep the loot key roots in a service of their own,** because a leaked one predicts all drops.
- **Keep screens in the web app,** and publish the code and the odds.
- **A player who dies keeps all that the fight paid,** less the usual loss of XP.
- **Keep fight events few.** Saved avatars are disposable until the owner is attached to one.

## Designer's calls and assumptions

- **Five services, each with one way to start, behind one public address.**
- **One file for play and the ledger,** so a fight's XP and item land together.
- **Offline saves are never wiped once players have them,** so migrations read every old save.
- **Assumes the parts work together.** No fight has run on this shape. Test Safari, two tabs, a real
  volume and a restore first. If one fails, correct this page.

## Accepted risks

- **A deploy stops trading and sign-in for a moment,** and the web service's stops all calls. Fights
  go on, on the device.
- **A dead disk loses about a second.** Devices send play again. A trade is undone for both sides.

## Builder decides

- Names inside a package, and table columns.
