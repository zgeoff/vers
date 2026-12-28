# Who owns what, and how it moves

The ledger is the only record of who has each item, and how much each has of every **counted
thing**, such as gold, wolf claws or the mark of a hunt. The game and every feature send it batches
of moves, and it does all of a batch or none of it. It checks each batch against what the players
agreed to, so a mistake in a feature can't take anyone's goods.

## Shape

```mermaid
flowchart LR
  P["player's page"] -->|"shows the moves, asks for a yes"| A["accounts"]
  P -->|"the signed yes"| F["feature"]
  F -->|"a batch"| L["ledger, in the game service"]
  G["settled play"] -->|"mints"| L
  L -->|"craft key"| K["keys"]
  L -->|"one transaction"| D[("game.db")]
  L -->|"what moved"| F
```

**A sale, from start to end:**

1. Ada lists a sword for 100 gold. Her yes covers a `hold` move with those terms.
2. The market asks the ledger for Bo's sale. Bo's yes covers that one batch.
3. The ledger finds the hold, the price and Bo's gold. It moves the sword and the gold in one
   transaction, and answers with both.
4. The reply gets lost. The market sends the batch again, and gets the first answer.

## Contracts

Features can burn, craft, give, hold one item for sale, release it or sell it. Only play can mint.
Use avatar parties and capped faucets. Keep the wider readonly types for lending and purses until
the step 43 audit. Leave unused calls unimplemented and add no storage for them. Refuse unsupported
moves, terms and parties as `malformed` before any move takes effect.

### Sending a batch

```ts
// ownership/ledger. The caller's name comes with its ledger, so no batch names a feature
const sale: Sell = { kind: 'sell', holdID: 'listing-44', itemID: sword, to: bo, price: gold(100) };
const answer = await ledger.submit({ key: 'order-81', consents: [bosYes], moves: [sale] });
// → { kind: 'done', moved: [
//     { kind: 'item', itemID: sword, from: ada's party, to: bo's party },
//     { kind: 'count', count: gold(100), from: bo's party, to: ada's party }] }

// a shop buys an item for new gold. The player's yes covers both moves
const burn: Burn = { kind: 'burn', from: adasParty, goods: justItem(vest) };
const fromShop: Faucet = { kind: 'faucet', reason: 'bought vest-9' };
const pay: Give = { kind: 'give', from: fromShop, to: adasParty, goods: justGold(20) };
await ledger.submit({ key: 'shop-12', consents: [adasYes], moves: [burn, pay] });
```

```ts
// libs/ledger-contract, as zod schemas. A feature's contract and a page import them, and libs alone
interface Batch {
  key: string; // used once, ever, by this feature
  moves: ReadonlyArray<Move>; // 1 to 100, done in this order. Each sees those before it
  consents: ReadonlyArray<Consent>;
}
type Move = Burn | Craft | Give | HoldGoods | Release | Sell;

type Burn = { kind: 'burn'; from: Party; goods: Goods };
type Craft = {
  kind: 'craft';
  by: AvatarID;
  itemID: ItemID; // had before this batch, and burnt by it
  craft: Name;
  revision: string; // the hash of the content whose recipe the player was shown
};
type Faucet = { kind: 'faucet'; reason: string }; // why it pays: 1 to 200 characters, for an agent to read
type Give = {
  kind: 'give';
  from: Faucet | Party; // a faucet makes new counted things, and no items
  to: Party;
  goods: Goods;
};
type HoldGoods = {
  kind: 'hold';
  holdID: string; // used once, ever, by this feature
  owner: Party;
  itemID: ItemID; // one item for each hold
  terms: ReadonlyArray<Term>; // 0 to 10. They never change: make a new hold, with a new yes
};
type Release = { kind: 'release'; holdID: string }; // back to its owner alone
type Sell = {
  kind: 'sell';
  holdID: string;
  itemID: ItemID; // the hold's item, so that the buyer's yes names it
  to: AvatarID; // who pays, and gets the item
  price: Count; // the same as a term's
};

type Term = {
  kind: 'sell';
  to: 'anyone' | ReadonlyArray<AvatarID>; // 1 to 100 avatars
  for: Count;
};

type Count = { name: Name; amount: number }; // of a counted thing: { name: 'wolf-claw', amount: 5 }
type Goods = { items: ReadonlyArray<ItemID>; counts: ReadonlyArray<Count> };

// libs/names
type AvatarID = string;
type AccountID = string;
type ItemID = string;
type Name = string; // of something in content, such as 'rusty-sword', 'gold' or 'crafting/sharpen'
type Mark = { name: Name; grantID: string }; // a counted thing that a drop needs, as the ledger gave it
type ItemClass = Name; // such as 'sword'. A report carries it, so it's here and not with the item
type Party = { kind: 'avatar'; avatarID: AvatarID };
type Economy = string; // 'trade', or 'own:' and the avatar's ID
```

### What the ledger answers

```ts
// libs/ledger-contract
type LedgerAnswer =
  | { kind: 'done'; moved: ReadonlyArray<Moved> }
  | { kind: 'in-use'; untilMs: number } // it works later: send it again then
  | { kind: 'refused'; why: Refusal }
  | { kind: 'unknown' }; // no reply came. Send the same batch again

// what the ledger did, in the order of the moves. Show a player this, never what was asked for
type Moved =
  | { kind: 'item'; itemID: ItemID; from: Party | null; to: Party | null }
  | { kind: 'count'; count: Count; from: Party | null; to: Party | null }
  | { kind: 'held' | 'released'; holdID: string; itemID: ItemID };
```

A null `from` means new, and a null `to` means burnt. These refusals apply to the examples.

| Refusal            | When                                                                                          |
| ------------------ | --------------------------------------------------------------------------------------------- |
| `already-theirs`   | A gift or a sale to the party that owns the goods                                             |
| `cannot-trade`     | The thing doesn't trade, and a gift or a price names it                                       |
| `craft-changed`    | The craft revision differs from live content. Show the current recipe again                   |
| `held`             | The item is under a hold. Release it first                                                    |
| `hold-ended`       | This feature's hold was sold or released                                                      |
| `id-used`          | An item or a hold had this ID before                                                          |
| `key-used`         | This feature did a different batch under this key                                             |
| `malformed`        | A field is missing, unknown or out of range, or goods name nothing or one thing twice         |
| `no-consent`       | An avatar that loses or holds goods gave no yes to this batch, or it ran out. Ask for another |
| `no-such-craft`    | Content has no such craft, or it doesn't fit the item                                         |
| `no-such-hold`     | This feature never made that hold                                                             |
| `no-such-party`    | The avatar isn't in the ledger or was deleted                                                 |
| `no-such-thing`    | The live content has no counted thing by that name. A burn never gets this                    |
| `not-yours`        | The party doesn't have the item                                                               |
| `other-economy`    | The two sides are in different economies                                                      |
| `over-daily-limit` | The feature's faucet has too little left today                                                |
| `terms-differ`     | No term allows this avatar, this price or this item                                           |
| `too-little`       | The party has too little of a counted thing                                                   |
| `too-much`         | A balance would pass the thing's `most`                                                       |

### Reading

```ts
// ownership/ledger. What a feature gets. None of it says what an avatar has
interface FeatureLedger {
  submit(batch: Batch): Promise<LedgerAnswer>;
  readHold(holdID: string): Promise<Hold | null>; // this feature's own, ended ones included
  listHolds(afterID: string | null): Promise<ReadonlyArray<Hold>>; // its open ones, 500 at most
  // 500 at most. It leaves out an ID that no item has, and gives a burnt item as it was
  readItems(itemIDs: ReadonlyArray<ItemID>): Promise<ReadonlyArray<Item>>;
}

// bound to the calling avatar. Report handlers receive rows only
interface AvatarLedger {
  readAccount(): Promise<Account>;
  // owned items, held ones included. In order of item ID, 500 at most
  listGear(afterID: ItemID | null): Promise<ReadonlyArray<GearRow>>;
}

interface Hold {
  holdID: string;
  owner: Party;
  economy: Economy; // on reads, the ledger supplies the owner's economy for listing recovery
  itemID: ItemID;
  terms: ReadonlyArray<Term>;
  lentTo: null;
  endedAtMs: number | null;
}
interface Account {
  economy: Economy;
  counts: ReadonlyArray<HeldCount>; // those above 0, sorted by name
  changeNumber: number; // goes up by one with each batch that changes what these two reads give
}
// grantID is random, and new each time that the balance goes up from 0. A mark is proved by it
type HeldCount = Count & { grantID: string };
type GearRow = { item: Item } & (
  | { kind: 'free' }
  | { kind: 'held'; feature: string; holdID: string; lentTo: null }
);
```

Read the report for gear worn during a stage. On a player's page, call the game's
[`readGoods`](./delivery.md#what-the-device-reads) for current holdings.

### What the game's own code gets

```ts
// ownership/ledger. Used inside the owner's transaction, so nothing here waits
interface LedgerTransaction {
  addAvatar(avatarID: AvatarID, economy: Economy): void; // once, when the avatar is made
  endAvatar(avatarID: AvatarID): void; // when it is deleted. Its goods stay where they are
  // the same reads as an AvatarLedger's
  readAccount(avatarID: AvatarID): Account;
  listGear(avatarID: AvatarID, afterID: ItemID | null): ReadonlyArray<GearRow>;
  // the entry's ID is the key. Empty lists are fine
  submit(batch: MintBatch): Exclude<LedgerAnswer, { kind: 'unknown' }>;
  // what the batch with this key made, burnt items too. Null when no batch has it
  readBatch(key: string): { items: ReadonlyArray<Item>; counts: ReadonlyArray<Count> } | null;
  // null unless this avatar may wear the item
  readRight(avatarID: AvatarID, itemID: ItemID): { item: Item; lentBy: null } | null;
}
type MintBatch = { key: string; moves: ReadonlyArray<Mint> };
type Mint = {
  kind: 'mint';
  to: AvatarID;
  items: ReadonlyArray<Item>;
  counts: ReadonlyArray<Count>; // each up to its `most`. The rest is left out
};

// ownership/ledger. Ports that the game's start-up code fills
interface LedgerPorts {
  // the rows among these that a device may be playing with. Play fills it
  readInUse(itemIDs: ReadonlyArray<ItemID>): ReadonlyArray<{ itemID: ItemID; untilMs: number }>;
  readCraftKey(avatarID: AvatarID, itemID: ItemID): Promise<KeyAnswer>; // from the keys service
  createGrantID(): string; // 16 random bytes, as 32 hex characters
  readCounted(name: Name): CountedContent | null; // in the live content. Play fills it
  makeCrafted: MakeCrafted; // the items design's. It makes the new item from the live content
  isSigned(consent: Consent, text: string): Promise<boolean>; // offline it always says yes
}
// each feature that may call, with the most that its faucet makes of each counted thing in a day
type FeatureLimits = Readonly<Record<string, ReadonlyArray<Count>>>;
```

For each generated `retired` name, let the kit open the feature's ledger with no faucet allowance.
Allow only hold reads and release batches under that name. Refuse other moves as `malformed`.

### A player's yes

```ts
// libs/consent
interface Consent {
  by: AvatarID;
  untilMs: number;
  signature: string; // over writeYes's text
}
// canonical JSON of all five. The accounts service signs it, and the ledger makes it again to check
declare function writeYes(yes: {
  by: AvatarID;
  feature: string;
  key: string;
  moves: Json; // the batch's
  untilMs: number;
}): string;
```

A feature sends its page the key and the moves. The page shows the player those moves, gets the yes,
and hands it back to the feature, which submits the same key and moves.
[The accounts design](./accounts.md) settles who may sign and how long a yes lasts.
[The formats](./formats.md) settle canonical JSON, which is in `libs/canonical-json`.

### The tables

```sql
-- game.db. Only the ledger's package writes them. A party is stored as text.
CREATE TABLE ledger_avatars (avatar_id TEXT PRIMARY KEY, economy TEXT NOT NULL,
  change_number INTEGER NOT NULL DEFAULT 0, ended_at_ms INTEGER) STRICT;
CREATE TABLE ledger_items (id TEXT PRIMARY KEY, item TEXT NOT NULL,
  owner TEXT) STRICT;                        -- null once burnt. The row stays, so the ID stays used
CREATE TABLE ledger_balances (owner TEXT NOT NULL, name TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount BETWEEN 0 AND 1000000000000),
  grant_id TEXT NOT NULL, PRIMARY KEY (owner, name)) STRICT;
CREATE TABLE ledger_holds (feature TEXT NOT NULL, id TEXT NOT NULL,
  item_id TEXT NOT NULL REFERENCES ledger_items (id), owner TEXT NOT NULL, terms TEXT NOT NULL,
  ended_at_ms INTEGER, PRIMARY KEY (feature, id)) STRICT;
CREATE UNIQUE INDEX ledger_holds_open ON ledger_holds (item_id) WHERE ended_at_ms IS NULL;
CREATE TABLE ledger_batches (feature TEXT NOT NULL, key TEXT NOT NULL, moves TEXT NOT NULL,
  consents TEXT NOT NULL, moved TEXT NOT NULL, done_at_ms INTEGER NOT NULL,
  PRIMARY KEY (feature, key)) STRICT;        -- the record of all that happened. Kept for good
CREATE TABLE ledger_faucets (feature TEXT NOT NULL, name TEXT NOT NULL,
  day INTEGER NOT NULL, made INTEGER NOT NULL, PRIMARY KEY (feature, name, day)) STRICT;
```

## Constraints

**Checking a batch**

- Check the batch shape, key, consents, moves and item use in that order. Return the first refusal.
  Return `in-use` only after all other checks pass.
- For each move, check the parties, hold or item, ownership, state, terms, economies, counted things
  and limit in that order.
- Read signatures and craft keys before the transaction. Inside it, check the batch key, consent
  expiry and all remaining rules. Return `unknown` if reading a craft key fails.
- Only a `done` answer uses up a key, a hold's ID or an item's ID, and only `done` writes anything.
  A quest refused by today's limit can then send the same batch tomorrow.
- Treat a batch as a repeat when its key and the canonical JSON of its moves match, even if the
  consents differ or have expired.
- A batch with a field that the ledger doesn't know is `malformed`, at any depth.
- Use one function to decide a batch from ledger state, the time and port results. Call it from the
  tests and both versions of the game.

**Consent**

- Require consent from the avatar in `burn.from`, `give.from`, `craft.by`, `hold.owner` and
  `sell.to`. A `release` returns the item to its owner and needs no new yes.
- The owner's yes to a `hold` is a yes to its terms, until the hold ends or a restore empties them.

**Holds**

- The owner takes the item off before listing it. The owner keeps the item until the sale.
- Only the feature that made the hold can sell or release it. A sale and a withdrawal compete for
  the same open hold. Only one can succeed. A later attempt with a different key gets `hold-ended`.
- The ledger refuses a hold that names an unknown avatar or one in another economy.
- `burn`, `give`, `craft` and `hold` answer `in-use` for a free item that its owner's device may be
  playing with.
- `readRight` returns null for a held item and for an item the avatar doesn't own.
- Play sets each `untilMs` and refuses a stage opened under a right that has ended.

**Counted things**

- Define each counted thing in [content](./drops.md#what-the-content-says), including gold. Set
  whether it `trades` and the `most` a party can hold.
- One that doesn't trade never moves between two parties. A faucet or a mint makes it for an avatar,
  and only a burn takes it away. Every other move that names it is `cannot-trade`.
- An amount is a whole number from 1 to 1,000,000,000,000. A thing's `most` also holds halfway
  through a batch.
- A `give` that would pass the `most` is `too-much`. A `mint` fills up to it, and `moved` says what
  was added.
- A balance keeps its `grantID` while it is above 0. One that goes up from 0 gets a new one, even in
  the middle of a batch.
- One that the live content no longer has can be burnt, and nothing else. A `mint` leaves it out.
  When the content lowers a `most`, whoever has more keeps it, and gets no more.

**Items, days and economies**

- A day runs from midnight to midnight UTC. A limit covers all the players of a feature together.
- A feature with no entry in `FeatureLimits` can't call the ledger: opening its ledger throws. One
  with an empty entry can move goods and make none. The features service refuses to start when one
  of its features has no entry.
- A move that names a deleted avatar is `no-such-party`. Two moves still work on a hold that it
  owned: a `sell`, which pays the deleted avatar, and a `release`.
- An avatar's economy never changes. A self-found avatar and a completely offline one each have
  their own.
- Only the game's own process can mint. The network contract has no `mint`.
- When a mint answers anything but `done`, settling throws and the whole transaction is undone. No
  XP is paid without its item, and an alert is raised.
- A craft makes one item, with `madeFrom` set to the burnt one. [The items design](./items.md) makes
  it from the burnt item, so sending the craft under a new key can't roll again. A craft of an item
  that the same batch brought in is refused with `not-yours`, because the craft key is read before
  the batch starts.

**After a restore,** and before the game starts, [`onRestore`](./sqlite.md#the-tables-of-one-file)
runs one statement that empties the terms of every open hold that an avatar owns. A player may have
withdrawn a listing in the time that was lost, and nobody can know. The feature releases each hold
with empty terms. A listing then needs a new yes.

**Metrics:** count each answer by feature and refusal, and what each faucet makes, by name. Alert on
every `over-daily-limit`, because it means that a limit is too low or a feature pays too much.

## Tests

Write each of these before the rule it covers.

| Without the rule                                                         | Test                                                                              |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| Two mints under two keys gave one item two owners                        | `it refuses to mint an item ID that was ever used`                                |
| Gold vanished when a balance passed the largest exact number             | `it refuses a gift over the most and moves nothing`                               |
| A player listed a sword while fighting with it                           | `it refuses a hold while the item is in use`                                      |
| A full pocket of claws stopped an avatar's pay                           | `it mints up to the most and leaves out the rest`                                 |
| A device named the mark of a hunt that hadn't begun                      | `it gives a new grant ID each time a balance leaves zero`                         |
| A quest's mark was sold to another player                                | `it refuses to trade a thing that does not trade`                                 |
| Taking claws out of the content stopped old fights from being paid       | `it leaves out a minted thing that the content dropped`                           |
| A day's limit never came back                                            | `it gives a feature its whole limit on the next day`                              |
| A seller wore a listed sword                                             | `it gives nobody the right to wear a held item`                                   |
| A price of −100 paid for a second item                                   | `it refuses an amount that is not a whole number above zero`                      |
| A bidder's own gold came back, and it counted as payment for their sword | `it never counts a refund as payment for a held item`                             |
| A gift crossed economies                                                 | `it refuses the whole batch when a gift crosses economies`                        |
| A gift to oneself was listed as a change of owner                        | `it refuses goods to the party that has them`                                     |
| A deadline added to a sale term was ignored                              | `it refuses a field it does not know, inside a term too`                          |
| A buyer paid after the seller withdrew                                   | `it leaves the item with the seller and the gold with the buyer after withdrawal` |
| Nobody could craft, because only play could make an item                 | `it burns one item and makes one from content`                                    |
| A player was told 300 gold and paid 200                                  | `it refuses a changed amount under a used key`                                    |
| A feature relied on an order of moves that nothing promised              | `it lets a move use what an earlier move in the batch did`                        |
| A hold's ID was used again                                               | `it refuses a hold ID that ended`                                                 |
| An ineligible buyer paid the right price                                 | `it sells only to the avatars that a term names`                                  |
| An old yes still worked after the player withdrew                        | `it refuses a yes that ran out`                                                   |
| A restore brought back a listing that its owner had withdrawn            | `it sells nothing from a hold that was open at a restore`                         |
| A gift to an avatar that was just deleted was lost                       | `it refuses goods to a deleted avatar`                                            |
| A deleted avatar's listing couldn't be bought                            | `it pays a deleted seller for a listing`                                          |
| A recipe changed between the yes and the craft                           | `it refuses a craft under an older revision`                                      |
| A player's own listed sword vanished from their inventory                | `it lists an owner's held items`                                                  |

Send 10,000 batches over 100 seeds. After each batch, check these invariants.

- Each item has one owner or is burnt, and has one open hold at most.
- For each counted thing, total balances equal faucet grants and mints minus burns. A balance never
  rises past its `most`. A balance above a lowered limit can only fall or stay unchanged.
- A thing that doesn't trade is with the avatar that it was made for.
- Nobody lost goods without their live yes to that batch or a term of an open hold.
- A refusal changes nothing. A repeated batch returns the recorded reply if it already completed.

Put these checks in a package in `testing/` so [the blast](./verify.md) can run them too. The
batches mix sales, gifts and refunds in one batch, with several counted things, bad prices, used
IDs, two economies, two features, held and worn items, and the turn of a day. Draw most items,
owners and holds from those that exist, and require 1,500 batches to succeed, because a run of
mostly refused batches doesn't catch a missing rule. Then take out each rule in turn, and check that
the run or a named test fails each time.

## Build steps

1. **Decide.** Write the deciding function and the tests above on plain values. Until
   [the items design](./items.md) is built, stand-ins fill `makeCrafted` and `readCounted`.
2. **Store.** Add the tables and the package that reads and writes them, in the caller's
   transaction. Run the same tests and the random run on SQLite in Bun and in a browser.
3. **Serve.** Add the network contract and the feature's side of it. Kill the game before and after
   a save, and send the batch again. Expect: one move, and one answer.

## Designer's calls and assumptions

- **Gold, claws and marks are one kind of thing: a name and a number.** The ledger then needs no
  code for the next one, and a player hands in claws in the batch that pays for them.
- **A refusal doesn't use up its key.** A feature can then retry a reward under one key for good.
- **A held item can't be worn by its owner.** Every listed item can then be bought at once.
- **One hold has one item.** No feature sells a bundle yet.
- **A shop's purchase is a burn and a payment from its faucet,** because a shop owns nothing.
- **Keep every completed batch in `game.db` for the trial.** A mint and a feature batch each take
  one row, however many moves they contain. Refusals and repeats add none.

### A year of batches

In the step 7 trial, we used Bun SQLite's `dbstat` to measure the space used by 1,000 mints of each
kind. The averages include the pages for `ledger_batches` and its key index. They exclude the
separate item and balance rows.

| Mint                                | Bytes per batch | GB per year at one batch per minute |
| ----------------------------------- | --------------- | ----------------------------------- |
| One gold                            | 373             | 0.20                                |
| One gold and a sword with one affix | 733             | 0.39                                |

In step 24, measure the mix of mints and signed feature batches across the whole file. For each
kind, multiply the average bytes per batch by the average daily count from observed play and by 365.
Add the results.

If the total exceeds 10 GB per year, archive old batch rows in a separate file. Keep their keys in
`game.db` permanently so a retry can never pay twice.

## Accepted risks

- **A copy of a refused batch can arrive late and succeed,** until its yes runs out. The player
  asked for exactly that, and sees it in their goods.
- **A buggy feature can spend its day's limit.** Below the limit, nothing raises an alert. A graph
  shows what each faucet makes, and each grant keeps its reason in `ledger_batches`, so an agent can
  find the bad ones. A migration takes back what each player still has, and never takes a balance
  below zero. Gold that was already spent is lost to vers, and whoever got it in a trade keeps it.

## Builder decides

- How a party is written as text, the other indexes, and the metric names.

## Out of scope

- Orders, fees and transfers between economies. The market example sells one named item at a fixed
  price.
- See [feature removal](./features.md#remove-a-feature) for releasing a deleted feature's holds.

## Open questions

None.
