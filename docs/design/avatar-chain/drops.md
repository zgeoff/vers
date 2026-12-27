# What a fight drops

Each enemy in the content has a list of what it can drop. A drop is an item, or a number of a
**counted thing**, such as two wolf claws. One can need a **mark**: a counted thing that the avatar
must have, such as the mark of a wolf hunt. Read here how the drops roll, how a fight learns of a
mark, and how a quest uses both. [The ledger](./ledger.md) keeps every item and every count.

## Shape

```mermaid
flowchart LR
  Q["quest"] -->|"gives a mark"| L["ledger"]
  L -->|"news: the marks it has"| D["device"]
  D -->|"a start names them"| R["replay: rollDrops"]
  C["content: each enemy's drops"] --> R
  R -->|"drops, each with the mark it needs"| S["the game settles the fight"]
  L -->|"is the mark still there?"| S
  S -->|"one mint"| L
```

## Contracts

Every field is readonly in the code. The sketches leave the word out.

### What the content says

```ts
// simulation/item. Two more parts of a ContentDocument, beside `items`
const counted: ReadonlyArray<CountedContent> = [
  { name: 'gold', title: 'Gold', trades: true, most: 1_000_000_000_000 },
  { name: 'wolf-claw', title: 'Wolf claw', trades: true, most: 1_000_000 },
  { name: 'wolf-head', title: 'Wolf head', trades: false, most: 1 },
  { name: 'wolf-hunt', title: 'Wolf hunt', trades: false, most: 1 },
];
const drops: ReadonlyArray<EnemyDrops> = [
  {
    enemy: 'wolf',
    gives: [
      { kind: 'count', name: 'wolf-claw', chance: 500_000, least: 1, most: 2, needs: null },
      { kind: 'item', name: 'rusty-sword', chance: 100_000, needs: null },
      { kind: 'count', name: 'wolf-head', chance: 250_000, least: 1, most: 1, needs: 'wolf-hunt' },
    ],
  },
];

interface CountedContent {
  name: Name;
  title: string; // what a player reads
  trades: boolean; // whether it can go to another avatar, in a gift, a sale or a purse
  most: number; // that one avatar or purse can have, from 1 to 1,000,000,000,000
}
interface EnemyDrops {
  enemy: string; // an EnemySetup's kind
  gives: ReadonlyArray<EnemyDrop>; // each rolls by itself
}
type EnemyDrop = {
  name: Name; // of a base or a counted thing. An enemy lists each name once
  chance: number; // in millionths, from 1 to 1,000,000
  needs: Name | null; // a mark
} & ({ kind: 'item' } | { kind: 'count'; least: number; most: number });
```

A mark is any counted thing that a drop needs. Nothing else sets it apart. In a start, it comes with
the [`grantID`](./ledger.md#reading) that the ledger gave the avatar's balance of it, so that nobody
can name a mark before they have it. Neither the ledger nor the simulation knows what a quest is, or
that one gave the mark.

### Rolling them

```ts
// simulation/item. The rules file's rollDrops gives these to the game with the proof
type Drop = {
  needs: Mark | null; // as the start named it
} & ({ kind: 'item'; item: Item } | { kind: 'count'; count: Count });

// modules/play. In the transaction that settles the fight. It leaves out each drop whose mark,
// with that grantID, the avatar no longer has. It adds up the counts of one name
declare function pickPaidDrops(
  drops: ReadonlyArray<Drop>,
  account: Account,
): { items: ReadonlyArray<Item>; counts: ReadonlyArray<Count> };
```

### The wolf hunt

```ts
// solo/quest. The hunt pays 100 gold for one wolf head

// take: the mark comes from the quest's faucet, so it needs no yes
await ledger.submit({
  key: `wolf-hunt:${avatarID}:take`,
  consents: [],
  moves: [
    { kind: 'give', from: faucet('took wolf-hunt'), to: player, goods: justCount('wolf-hunt') },
  ],
});

// hand in: the head and the mark burn, and the gold is paid, all or none. It needs the player's yes
const handIn: Ask = {
  key: `wolf-hunt:${avatarID}:hand-in`,
  moves: [
    {
      kind: 'burn',
      from: player,
      goods: { items: [], counts: [oneOf('wolf-head'), oneOf('wolf-hunt')] },
    },
    { kind: 'give', from: faucet('paid wolf-hunt'), to: player, goods: justGold(100) },
  ],
};
await submitWithYes(ledger, handIn, yes);
// → { kind: 'done', moved: […] } | { kind: 'refused', why: 'too-little' }, when there's no head yet
```

A quest for five claws has no mark. Its hand-in burns five claws in the same way.

## Constraints

**Rolling:**

- Each enemy of a cleared wave rolls its own list, once. The enemies of a stage are numbered from 0,
  in the order of the stage's [`drops`](./engine.md#the-stage): every enemy of the first kind, then
  the next.
- Each line has [a roll of its own](./formats.md#formats), named by the enemy's number and the
  line's name. Draw from 0 to 999,999, and the line gives something when that is below its `chance`.
  Then draw how many, from `least` to `most`, or [roll the item](./items.md#rolling-an-item).
- Adding or taking out a line therefore never moves the luck of another.
- An enemy with no list drops nothing.
- A line whose mark the start didn't name gives nothing.
- When a drop pays an item, pass its stored lines to the ledger unchanged, even if the live content
  has since removed its base or an affix.

**A mark:**

- A device names in each start the marks of its last [news](./delivery.md#delivering). The game puts
  there each counted thing that the avatar has and that a drop needs in any version that still takes
  play, sorted by name, each with its `grantID`. A version ignores a mark that none of its drops
  needs.
- [The rule](./avatar-rules.md) copies the marks to the open stage, and refuses over 20, one named
  twice, or a list out of order. It can't tell whether the avatar has them.
- A marked drop pays only when the start named the mark, and the avatar's balance of it still has
  the same `grantID` in the transaction that settles the fight. A guessed or an older one gives
  nothing.
- A missing mark never refuses, holds or delays a fight. The XP and every other drop are paid.
- The fight itself, its steps and its result are the same with a mark and without. The device never
  learns what dropped until it is paid.

**A counted thing:**

- A close mints its items and its counts in one [batch](./ledger.md#what-the-games-own-code-gets).
- A mint adds up to the thing's `most`, and leaves out the rest. A full pocket therefore never stops
  a fight's pay.
- A thing that the live content no longer has isn't minted. An avatar keeps what it has of it, and
  can only burn it.

**What the content check refuses,** besides a broken shape:

- a name used twice among the counted things and the bases, or one used twice in an enemy's list;
- a line, an enemy or a `needs` that names nothing;
- a `least` below 1 or over its `most`, or a `most` over the thing's own or over 1,000,000;
- a mark that trades, or a drop with a mark that is an item or that trades;
- over 20 different marks, counted over every version that still takes play;
- a counted thing whose `trades`, or the mark that its drops need, differs from any earlier content.
  Give the new one another name, because players may have some of the old;
- a document that lacks a thing which [a feature's faucet](./features.md#a-feature) makes. Take the
  feature out first, and then its content.

## What happens when

| Case                                                               | What the player gets                                                                                                      |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| They take the hunt while a fight runs                              | That fight gives no head, because its start didn't name the mark. The next one can. A build changes in the same way       |
| They hand in while fights wait to be proved                        | Those fights pay everything but a head. The mark is gone                                                                  |
| They take the hunt online, then play with no connection            | Each start names the mark, because the device saved the news. The heads are paid once the fights are sent                 |
| Two wolves of one hunt would each give a head                      | One head. A wolf head's `most` is 1, and handing in burns the head and the mark together, so none is left for a next hunt |
| They play completely offline                                       | The same. The game's worker gives the news, and checks the mark when it settles                                           |
| They take the hunt, and a fight starts before the news of it comes | That fight gives no head. The quest's screen says that the hunt has begun once the saved news holds the mark              |
| They take the hunt and lose the connection before the news comes   | The fights give no head until the device is connected and has asked again. The quest's screen says so                     |

A page that gets `done` from a feature's call has the device
[ask for news at once](./device.md#playing), so a fight that starts after the reply names a new
mark.

## Worked example

Take [the items' list](./items.md#worked-example), the content above with `leather-vest` beside the
sword at the same chance, and the keys in [the formats' examples](./formats.md#examples).

| Wolf | Without the mark                          | What the mark adds |
| ---- | ----------------------------------------- | ------------------ |
| 0    | 2 claws, and a sword with `sturdy` at 858 | Nothing            |
| 1, 2 | Nothing                                   | Nothing            |
| 3    | 1 claw                                    | A head             |
| 4    | 2 claws, and a vest with `sturdy` at 112  | A head             |
| 5    | 2 claws, and a vest with `sturdy` at 126  | Nothing            |

A fight with all six wolves therefore pays 7 claws, a sword, two vests and one head. The sword
stores 2,000 damage and 8,730 life. Each vest stores 5,000 life from its base and a separate line
from `sturdy`, worth 2,009 life for wolf 4 and 2,135 for wolf 5.

## Tests

- `it rolls the worked example`, in every engine that runs the rules file.
- When testing replay, change the base and affix stats after the stage closes but before proof.
  Repeat with both definitions removed. Compare the items in the proof and the ledger with the
  worked example under the stage's version, including each stat ID, amount and roll.
- One test for each row of [the cases](#what-happens-when), online and offline.
- `it pays a fight whole but for the head when the mark is burnt between the proof and the pay`
- `it gives no head to a start that names a mark the avatar never had, or an earlier hunt's`
- `it names the mark in the first start after the news`, with the reply to the take delayed past an
  automatic start, and with the connection lost right after the take.
- `it leaves no head and no mark after a hand-in that meets a fight being paid`, with the two in
  each order.
- `it keeps every other drop the same when a line is added`
- Take the wolf, its drops, the counted things but for gold, and all four quests out of a copy of
  the repo, and put one other enemy in. Every core test passes with no change to the core. In
  [the simulator](./verify.md), a new avatar then fights the other enemy, and is paid.
- One test for each line of what the content check refuses.

## Build steps

1. **Roll drops,** with [the rules file](./rules-versions.md#build-steps): the two content lists,
   their check, `rollDrops` and the marks in a start. The first content has a claw, a sword and a
   vest, and no mark.
2. **Pay them,** with [the first settled fight](./proving.md#build-steps): `pickPaidDrops`, the
   counts in a mint, and the marks in the news.
3. **Add the four quests,** with the tests of the cases above. The two that count kills
   [read reports](./reports.md#reading-one), and the other two take claws and a head.

## Decisions

- **One enemy, a wolf, and four quests are enough to test this:** kill 5, hand in 5 claws, kill 10,
  and hand in a head that drops only while its quest is active. All of it is a placeholder, and
  taking it out is a test. Each quest is done once, and none can be given up.

## Designer's calls and assumptions

- **A mark is proved by an ID that the ledger makes, and not by a time.** A device can claim any
  time, and can't guess the ID.
- **Claws and marks are counts in the ledger, as gold is.** A quest then takes claws in the batch
  that pays for them, and nothing new keeps a mark.
- **A wolf head is a count too.** An item would need a base, a class and slots that a head has no
  use for.
- **The mark is checked when the fight is paid, and not when it's sent.** Then nothing about a quest
  can stop play from landing.
- **A mark that is gone pays nothing, even for a fight that was played while it was there.** The
  other way round needs a record of when each mark came and went, and leaves heads over after the
  hunt.

## Accepted risks

- **A changed device can use up time from before the hunt on fights that name its mark.** It can
  make those fights only once the ledger has given the mark, and within
  [the account's time](./delivery.md#constraints). It gains one head a little sooner, and the head
  can't be traded.
- **A player who hands in early loses the heads of fights still being checked.** The hunt had no
  more use for them.

## Builder decides

- The chances and numbers above, which are placeholders.

## Out of scope

- Drops that depend on the place, which `world-map.md` designs.
- Which quests the game has, and where their content lives, which belongs to `content.md`.
