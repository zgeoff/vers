# How vers fits together

Read this page before any other design in this folder. Where one disagrees with it, follow this.

## Three ways to play

- **Trade** avatars fight offline. They craft online, and see loot once the server has checked it.
- **Self-found** avatars can't trade. Nothing else differs.
- **Completely offline** avatars have no server, and never come online. They craft and loot at once.

**Could you do it alone on a plane?** Then it runs in all three. Anything else is online only.

## Areas, by what a mistake costs

| Area                | Owns                                                | A mistake                | May import                                |
| ------------------- | --------------------------------------------------- | ------------------------ | ----------------------------------------- |
| `modules/replayed`  | Fights, hits, stats, the avatar, what an item is    | Breaks old play for good | `replayed`, `libs`                        |
| `modules/ownership` | The ledger: who has each item, all money, all holds | Can't be undone          | `item`, `libs`                            |
| `modules/solo`      | Quests, crafting, a shop, and the kit for features  | Is fixed tomorrow        | `ledger`, `item`, `libs`                  |
| `modules/online`    | The market, guilds, ladders                         | Is fixed tomorrow        | The same, and the kit                     |
| `modules/accounts`  | Sign-in, sessions, signing a player's yes           | Is ordinary              | `libs`                                    |
| `libs`              | Names, a signed yes, the report                     | Reaches everyone         | `libs`                                    |
| `adapters`          | One outside system each                             | Stays inside it          | The module that declares its port, `libs` |
| `services`, `apps`  | Start-up code                                       | Stops one service        | Everything but each other                 |

## The services

```text
ONLINE, five services                           COMPLETELY OFFLINE, one browser app
page: screens, and a worker that plays fights   page: the same screens and fight worker
game: play, loot, ledger ----- game.db          worker: the game's own code ------ game.db
  |-> checker: replays a fight    (no file)       |-> believes the fight it is sent
  |-> features: solo and online -- features.db    |-> worker: solo features alone -- features.db
  |-> accounts ------------------- accounts.db    |-> signer: always yes
  |-> keys: the loot secrets      (no file)       |-> a random key, kept in the save
```

- **Solo features run in the features service,** or in a worker of their own offline. They read
  reports from the game, and pay through the ledger. A quest that loops forever never stops a fight.
- **The checker is handed everything,** the rules file included, and keeps no secret.
- **Only the keys service holds the loot key roots.** It gives the game a key for one stage or one
  craft, so the game never holds a root.
- **Offline runs the same code on SQLite's browser build.** Five things differ: the link to the
  page, the file opener, the checker, the signer, and the loot key, which the save holds.
- **Each service has one way to start.** The web app only serves the page, and holds no data.
- **Screens live in the web app,** in a folder for each feature. A screen imports the design system
  and its feature's contract, never another feature's screens or any server code.

## One owner for each avatar

An owner takes one avatar's requests in turn, and saves before it answers. The checker runs outside
it, so no request waits for a fight. One transaction then pays:

```ts
const stageKey = await keys.readStageKey(avatarID, entry.id);
const proof = await checker.play({ settled, entry, rulesFile, stageKey });
await owners.run(avatarID, (tx) => {
  if (tx.play.lastSettledID !== settled.entryID) return 'moved'; // settled already
  if (proof.kind === 'differs') return tx.play.hold(entry, proof); // kept, and an agent is told
  tx.play.settle(entry, proof); // the entry, its XP and the level
  tx.ledger.submit({ key: entry.id, moves: [{ kind: 'mint', items: proof.items, to: avatar }] });
  tx.reports.add({ entry, figures: proof.figures }); // the game adds the time and the gear
});
```

Nothing runs between two lines of a SQLite transaction, so a sale needs no owner. Each copy of a
service takes the next number when it starts, and every save refuses a copy with an old number.

## Items and the ledger

```ts
// ownership/ledger. Each caller's ledger is bound to its name, so no batch names a feature
const sale = { kind: 'sell', holdID: 'listing-44', itemID: 'sword-7', to: bo, price: gold(100) };
await ledger.submit({ key: 'order-81', consents: [bosYes], moves: [sale] });
// → { kind: 'done', moved: [the sword to bo, 100 gold to ada] }
//   | { kind: 'refused', why: 'terms-differ' } | { kind: 'in-use', untilMs } | { kind: 'unknown' }
type Move = Burn | Craft | Give | HoldGoods | Lend | Release | Sell; // the game alone also has Mint
type Term = { kind: 'lend' | 'sell'; to: 'anyone' | ReadonlyArray<AvatarID>; for?: Money };
// replayed/item. It never changes: a craft burns it and makes another
type Item = { id: ItemID; base: Name; class: ItemClass; affixes: Affix[]; madeFrom: ItemID[] };
```

- **An ID is used once, ever:** an item's, a hold's or a batch's key. The same batch sent again gets
  the first answer, and a different one under its key is refused.
- **A sale is one move.** The ledger does both halves, so a gift or a refund is never a payment.
- **Goods leave a player only on their signed yes,** to that batch or the hold's terms. It runs out.
- **A lent item can't be sold or released until its loan ends,** and a loan can't end while the
  borrower's device may be playing with the item.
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
  readonly figures: ReadonlyArray<{ name: FigureName; subject: string; amount: number }>;
  readonly worn: ReadonlyArray<{ itemID: ItemID; class: ItemClass; lentBy: Lender | null }>;
}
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
- **`FigureName` lists every figure,** so a misspelt one fails the type check.
- **A hit takes the steps of the [damage model](../../game-design/attributes-damage-model.md),** and
  a feature can change one. Skills state a delivery and a damage type. Damage over time isn't a hit.

## Write a feature

Make one folder: an ailment's in `replayed`, a quest's in `solo`. Ship an example that needs it.

```ts
export const bleeding = defineEffect({
  id: 'bleeding',
  stats: ['bleeding/chance', 'bleeding/damage'],
  start: { ticksLeft: 0 },
  react: (wound, event, view) => {
    if (event.kind === 'woke') return tick(wound, view); // hurts, then asks to wake again
    if (event.kind !== 'hit-finished' || event.hit.to !== view.self) return null;
    const chance = view.readStat(event.hit.by, 'bleeding/chance');
    return view.roll('open') < chance ? { state: { ticksLeft: 8 }, wakeAfterUs: 500_000 } : null;
  },
});

export const createQuest = ({ rows, ledger }: QuestDeps): Feature<'quest'> => ({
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

| Wall                                                  | Held by                                                          |
| ----------------------------------------------------- | ---------------------------------------------------------------- |
| Imports follow the table, never across features       | Lint                                                             |
| Replayed code has no clock, wait or random call       | Lint                                                             |
| Only the ledger writes ownership                      | Lint, and one package that opens each file. SQLite has no logins |
| A feature sees only its own state and rows            | Type                                                             |
| A quest can't stop a fight, or a replay read a secret | Separate services                                                |
| The server takes choices, never results               | Check: no call's input holds an item, an avatar or a save        |
| Any feature can go, and none is left unloaded         | Check: CI deletes each in turn, and a script lists every folder  |
| The core doesn't grow unseen                          | Check: `walls.json` lists its public types, down to each field   |

**CI plays every solo example both online and offline,** and expects the same rows. It fails when
only one version uses a field or branch of `replayed`, `solo` or a report. The owner alone allows a
sixth difference offline.

## When something is missing

1. When only your feature needs it, keep it there.
2. When two features must meet, make a third folder named for both, such as `guild-and-market`.
3. When the core lacks it, change the core in a pull request of its own. The overseer clears it, and
   asks the owner about each new event, ledger move or item field.
4. Until then, leave the behaviour out and say so in the pull request's title. Never fake it.

## Decisions

- **Divide the project by what a mistake costs,** with hard walls, for hundreds of agents.
- **Run plain SQLite on both sides,** with a small owner for each avatar and no hosted platform.
- **Offer three ways to play,** with public code and odds. Neither online way crafts offline.
- **Keep the loot key roots in a service of their own,** as today. A leaked root predicts every
  later drop.
- **Keep screens in the web app,** and not in the feature's folder.
- **Keep fight events few.** Saved avatars are disposable until the owner is attached to one.

## Designer's calls and assumptions

- **Five services, and one file for play and the ledger,** so a fight's XP and item land together.
- **Solo features stay out of the game service,** where one loop would stop every fight.
- **Offline saves are never wiped once players have them,** so migrations read every old save.
- **Assumes the parts work together.** No fight has run on this shape. Test Safari, two tabs, a real
  volume and a restore first. If one fails, correct this page.

## Accepted risks

- **A deploy stops trading and sign-in for a moment.** Fights go on, on the device.
- **A dead disk loses about a second.** Devices send play again. A trade is undone for both sides.

## Builder decides

- Names inside a package, table columns, and how the services call each other.

## Open questions

None.
