# Items and crafts

An item keeps its original base and affix stats even if the definitions change or are removed.
Fights can drop items. A craft burns one item to make another. Each slot on the base holds at most
one affix, and the drop's **rarity** sets the range for its affix count. See [drops](./drops.md) for
what each enemy can drop and [the ledger](./ledger.md) for item ownership.

The live content also lists [the slots that an avatar wears gear in](./avatar-build.md#constraints),
such as weapon and body armour. Add, rename or remove one without a code change.

## Shape

```mermaid
flowchart LR
  C["item content"] --> R["rollItem"]
  S["a drop that hit"] --> R
  R --> I["Item"]
  I --> L["ledger: who has it"]
  L -->|"item and craft"| F["craftItem"]
  C --> F
  K["craft key"] --> F
  F -->|"another Item"| L
  I --> T["readItemLines: stats for a fight"]
```

A fight's drops roll inside [the rules file](./rules-versions.md#the-rules-file), under the version
that the fight was played on. A craft runs in the game service on the live content, and the replay
service never plays it.

## Contracts

Every field is readonly in the code. The sketches leave the word out.

### An item

```ts
// modules/item
const jagged: Item = {
  id: 'f1e1b7e575e360e5c86a86ff9975968d7f98190d61410a6d9cb419944a96d34c',
  base: 'rusty-sword',
  baseLines: [{ stat: 'fight/damage', amount: 2_000 }],
  class: 'sword',
  rarity: 'magic',
  affixes: [
    { affix: 'keen', roll: 477, line: { stat: 'fight/damage', amount: 739 } },
    { affix: 'jagged', roll: 8, line: { stat: 'bleeding/chance', amount: 50_400 } },
  ],
  madeFrom: ['aaaa…:7:rusty-sword'], // the item that a craft burnt. A drop has an empty list
};
readItemLines(jagged);
// → [{ stat: 'fight/damage', amount: 2_000 },     from the base
//    { stat: 'fight/damage', amount: 739 },       from keen
//    { stat: 'bleeding/chance', amount: 50_400 }] from jagged

interface Item {
  id: ItemID; // the formats design makes it, for a drop and for a craft
  base: Name;
  baseLines: ReadonlyArray<StatLine>;
  class: ItemClass; // copied from the base, so a report can carry it with no content
  rarity: Name; // as it dropped. A craft never changes it
  slots: number; // copied from the base, so an item still crafts after its base is retired
  affixes: ReadonlyArray<Affix>; // one for each filled slot, in the order that they were rolled or added
  madeFrom: ReadonlyArray<ItemID>;
}
interface Affix {
  affix: Name;
  group: Name; // copied from the content, so a retired affix still blocks its group
  roll: number; // 0 to 999 in the range at the time of the roll
  line: StatLine;
}

declare function readItemLines(item: Item): ReadonlyArray<StatLine>;
```

Find [the engine's stat line](./engine-effects.md#a-stat-line) in `modules/stats` and `Name`,
`ItemID` and `ItemClass` in `libs/ledger-contract`.

`jagged` gives a chance to bleed, and no damage. The damage of each tick is `bleeding/damage`, one
of [the avatar's own lines](./avatar-rules.md#the-build) in the content.

### What the content says

```ts
// modules/item. It is the `items` part of a ContentDocument
const items: ItemContent = {
  rarities: [
    { name: 'common', title: 'Common', weight: 70, least: 0, most: 0 },
    { name: 'magic', title: 'Magic', weight: 25, least: 1, most: 2 },
    { name: 'rare', title: 'Rare', weight: 5, least: 2, most: 2 },
  ],
  bases: [
    {
      name: 'rusty-sword',
      title: 'Rusty sword',
      class: 'sword',
      slots: 2,
      lines: [{ stat: 'fight/damage', amount: 2_000 }],
    },
  ],
  affixes: [
    {
      name: 'jagged',
      title: 'Jagged',
      group: 'bleeding',
      weight: 1,
      fits: ['sword'],
      line: { stat: 'bleeding/chance', least: 50_000, most: 100_000 },
    },
    {
      name: 'keen',
      title: 'Keen',
      group: 'damage',
      weight: 1,
      fits: ['sword'],
      line: { stat: 'fight/damage', least: 500, most: 1_000 },
    },
    {
      name: 'sturdy',
      title: 'Sturdy',
      group: 'life',
      weight: 1,
      fits: ['sword', 'body-armour'],
      line: { stat: 'fight/life', least: 1_000, most: 10_000 },
    },
  ],
  crafts: [
    {
      name: 'crafting/sharpen',
      title: 'Sharpen',
      fits: ['sword'],
      price: [{ name: 'gold', amount: 50 }],
      change: { kind: 'add', affixes: ['jagged', 'keen'] },
    },
  ],
};

interface ItemContent {
  rarities: ReadonlyArray<RarityContent>;
  bases: ReadonlyArray<BaseContent>;
  affixes: ReadonlyArray<AffixContent>;
  crafts: ReadonlyArray<CraftContent>;
}
interface RarityContent {
  name: Name;
  title: string;
  weight: number; // a whole number from 1. The chance is its share of the total
  least: number; // the fewest and the most affixes that an item of this rarity drops with
  most: number;
}
interface BaseContent {
  name: Name;
  title: string; // what a player reads
  class: ItemClass;
  slots: number; // 0 to 10: the most affixes that a copy can have
  lines: ReadonlyArray<StatLine>; // copy these when the item drops
}
interface AffixContent {
  name: Name;
  title: string;
  group: Name; // an item never has two affixes of one group
  weight: number; // as a rarity's
  fits: ReadonlyArray<ItemClass>;
  line: { stat: StatName; least: number; most: number };
}
interface CraftContent {
  name: Name; // starts with the folder of the feature that offers it
  title: string;
  fits: ReadonlyArray<ItemClass>;
  price: ReadonlyArray<Count>; // at least one counted thing, such as gold or claws
  change: { kind: 'add'; affixes: ReadonlyArray<Name> }; // one of these, in an empty slot
}
```

### The words for an item

```ts
// modules/rules. The `stats` part of a ContentDocument, beside `items`
const stats: ReadonlyArray<StatContent> = [
  { name: 'fight/damage', title: 'damage', unit: 'points' },
  { name: 'fight/life', title: 'life', unit: 'points' },
  { name: 'bleeding/chance', title: 'bleeding chance', unit: 'chance' },
];

interface StatContent {
  name: StatName;
  title: string;
  unit: 'chance' | 'points'; // a chance reads as whole percent, and the rest as whole points
}
```

Every screen names a reward, or an item from the game's list, by its rarity and base. It gives each
line in the same words, such as "Keen: +1 damage". Each stat's title is in the content, so the game
client names no effect.

### Rolling an item

```ts
// modules/item. The rules file's rollDrops calls it once for each item that a drop's chance gave
declare function rollItem(input: {
  id: ItemID;
  base: Name; // that the enemy's drop names
  content: ItemContent; // of the version that the stage was played under
  rolls: RollStream; // the drop's, once its chance is drawn
}): Item;
```

It draws from the [roll stream](./formats.md#formats) in this order:

1. Its rarity, by weight, in the order of the content's list.
2. How many affixes, from the rarity's `least` to its `most`. A base with fewer `slots` caps it.
3. For each one, which affix, by weight. The choice is from those that fit the class and whose group
   the item lacks, sorted by name. Then its `roll`, from 0 to 999.

It stops early when no affix is left to choose. Changing this order changes the rules file, so old
play still rolls in the old order.

Copy the base lines and resolve each affix once using the stage's content. Store each line's stat ID
and amount in a fresh object and put the lines in a fresh array. For each new affix, round
`least + roll × (most − least) ÷ 999` to the nearest whole number. Compute the amount to add to
`least` as `⌊(2 × roll × (most − least) + 999) ÷ 1,998⌋`.

### Making a crafted item

```ts
// the crafting feature, for a craft that costs 50 gold. The player's yes covers both moves
const pay: Burn = { kind: 'burn', from: adasParty, goods: justGold(50) };
const craft: Craft = {
  kind: 'craft',
  by: ada,
  itemID: sword,
  craft: 'crafting/sharpen',
  revision: 'c41b…', // the hash of the content whose recipe the player saw
};
await ledger.submit({ key: 'craft-9', consents: [adasYes], moves: [pay, craft] });
// → { kind: 'done', moved: [50 gold burnt, the old sword burnt, the new sword to ada] }
//   | { kind: 'refused', why: 'craft-changed' } | { kind: 'refused', why: 'no-such-craft' }
```

```ts
// modules/ledger, one of its ports. Play fills it with the live content and modules/item's
// craftItem. The ledger calls it inside the transaction, so it never waits
type MakeCrafted = (input: {
  item: Item; // that the ledger holds, and burns
  craft: Name;
  revision: string;
  craftKey: Uint8Array; // read before the transaction
}) =>
  | { kind: 'changed' } // the revision isn't the live content's. The ledger refuses with craft-changed
  | { kind: 'does-not-fit' } // no such craft, or not for this item. It refuses with no-such-craft
  | { kind: 'made'; item: Item };

// modules/item. Null when the craft doesn't exist or doesn't fit
declare function craftItem(input: {
  item: Item;
  craft: Name;
  content: ItemContent;
  craftKey: Uint8Array;
}): Item | null;
```

A **revision** is [the hash](./formats.md#formats) of the `items` part of the content. A restore can
reuse a version number for a different recipe. The hash identifies the content the player saw. If a
publish changes item content after the player consents and before the ledger runs the batch, the
ledger refuses the craft and burns nothing. The page shows the recipe again. Use the saved batch's
revision to check which recipe produced the result.

## Constraints

**An item:**

- Its fields never change once it's made. A feature keeps anything else that it knows about an item
  in its own rows, under the item's ID.
- Copy the stored base lines first in `readItemLines(item)`, then the stored affix lines in order.
  Keep the original names and rolls for audit. Never look up content or a version to recover stats.
- Keep the stored lines when a base or affix definition is removed. Keep the affix in its slot. If a
  title is missing, show the stored name.
- When the [engine](./engine-effects.md#a-stat-line) stops reading a stat, keep its line on the
  item. The engine ignores that line. Never reuse the old stat ID for a different stat.
- Before retiring the first stat, make the stored line type and save reader accept its ID after
  removal from the generated `StatName` list. Allow only active stats in new content.

**A craft:**

- It doesn't fit when the item's class isn't in `fits`, every slot is full, or the item has an affix
  from the group of each affix that the craft lists.
- For `add`, copy the base, class, rarity, slots and base lines. Copy all existing affixes in order,
  including their names, groups, rolls and lines. Choose from the listed affixes using the drop's
  selection rules. Use live content to resolve only the new affix, then append it.
- Derive the craft key, roll and new item ID from [the burnt item](./formats.md#the-keys). Retrying
  with the same item, craft and revision gives the same result under any batch key.
- The page can show the recipe, the chances and the range before the player says yes. The result
  shows only after the batch is done, because a device never gets the craft key.
- Read each price from the live recipe, and put it in the batch as a `burn` beside the craft. The
  ledger doesn't check the burn against the recipe, because the player says yes to both moves. The
  revision covers the price, so a player never pays a price that they didn't see.
- An online avatar crafts only with a connection, because the ledger is in the game service. The
  offline game runs the same code on its own save.
- Breaking an item down for gold or materials isn't a craft. It is a `burn` and a payment, as a
  shop's purchase is.

**What the content check refuses,** besides a broken shape:

- a name used twice in one list, or an affix or a craft that names a class, an affix or a stat that
  doesn't exist. A class exists when a base has it, and a stat when it is a `StatName`;
- a stat that a base, an affix or an empty slot gives and `stats` doesn't title;
- a rarity or an affix whose `weight` isn't a whole number from 1, or a rarity whose `least` is over
  its `most`;
- a `slots` outside 0 to 10, a `least` over its `most`, or an amount that isn't a safe integer. An
  affix's range is at most 1,000,000,000,000 wide;
- a craft whose name doesn't start with a feature's folder and a `/`, or whose feature needs a
  server;
- a craft with no price, or a price that names a counted thing twice, names one that the content
  lacks, or asks for more of it than an avatar can hold.

## Worked example

Take the whole list below, the drops in [the drops design](./drops.md#worked-example), and the keys
in [the formats' examples](./formats.md#examples).

| Kind  | Name               | Values                                             |
| ----- | ------------------ | -------------------------------------------------- |
| Base  | `rusty-sword`      | Class `sword`, 2 slots, 2,000 `fight/damage`       |
| Base  | `leather-vest`     | Class `body-armour`, 2 slots, 5,000 `fight/life`   |
| Affix | `jagged`           | Sword, 50,000 to 100,000 `bleeding/chance`         |
| Affix | `keen`             | Sword, 500 to 1,000 `fight/damage`                 |
| Affix | `sturdy`           | Sword or body armour, 1,000 to 10,000 `fight/life` |
| Craft | `crafting/sharpen` | Sword, 50 gold, adds `jagged` or `keen`            |

- Wolf 0 drops a common rusty sword with 2,000 damage and no affixes.
- Wolf 7 drops a magic one with `keen` at 477, for 739 more damage.
- Change the base to 4,000 damage, and take `keen` out of the affixes and the recipe, before
  sharpening wolf 7's sword. [The sharpened sword](#an-item) keeps 2,000 damage and 739 more, and
  adds only `jagged`.

## Tests

- `it rolls the worked example's items and its craft`, in every engine that runs the rules file.
- Read two items without loading content. Use the same names and rolls for both items but give them
  different stat IDs and amounts. Check each line in order, including repeated stats.
- Roll an item, then edit the source stat IDs, amounts and ranges in place. Roll again with the same
  draws and check the new values. Remove both definitions. Check that the original item stays the
  same after the edits and after the removals.
- Mint the sword in [ledger storage](./ledger.md#the-tables), reopen the file and read the sword
  without its definitions. Compare the whole item with the item you minted. Repeat after an offline
  update with only the latest content.
- Before removing a stat reader, save an item with the stat ID on a base line and an affix line.
  Remove the ID from `StatName`, then typecheck and load both lines unchanged. Check that the new
  engine ignores both lines, the old stage replays as before and new content rejects the ID.
- Run the sharpening example twice from the same starting state, once per revision. In the second
  run, change the range of `jagged` to 100,000–150,000 before crafting. At roll 8, expect 50,400 on
  the appended line in the first run and 100,400 in the second. Check that every other line matches
  across runs. Change the range again and check that both results keep every line. In each run,
  check the burnt item and the new item's `madeFrom` in the ledger.
- `it never gives an item two affixes of one group, or more affixes than slots`, over 10,000 drops
  and crafts.
- For `sturdy`, check that rolls 0, 858 and 999 give 1,000, 8,730 and 10,000 life. Check that every
  roll stays within the range.
- `it refuses a craft under an older revision and burns nothing`, even when a restore gave the
  content's number to another recipe
- `it gives the same item when a craft is sent again under another key`
- `it refuses a craft on an item with no empty slot`
- One test for each line of what the content check refuses.

## Decisions

- **Existing equipment keeps its base and affix stats when the definitions change or are removed.**

## Designer's calls and assumptions

- **Crafts and their prices live in the content.** The game service then makes the item from what
  was published, so a mistake in a feature can't invent one. The workshop can change a price without
  a release. Changing a recipe makes a new rules version, which costs each device one small
  download.
- **The revision covers all item content.** Ask the player to consent again after any change to item
  content.
- **The content sets the rarities, weights and groups** that pick an item's rarity and affixes. The
  base comes from the enemy's drop, and a roll is a share from 0 to 999 of the affix's range. A
  share of drops is easier to tune than a chance for each affix.
- **Assumes that one line for each affix is enough.** When an affix first needs two, make `line` a
  list.

## Builder decides

- How a screen words a stat line, and names inside the package.

## Out of scope

- Which bases, affixes and crafts the game has, their odds and their prices.
- Wearing an item, which is in [the avatar's gear](./avatar-build.md).
- A unique, which can be a base with a rarity of its own, and another kind of craft, which is a
  member of `change` and a branch of `craftItem`. The owner designs both.
