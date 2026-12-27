# Items and crafts

An item keeps its original base and affix stats even if the definitions change or are removed.
Fights can drop items. A craft burns one item to make another. Each slot on the base holds at most
one affix. See [drops](./drops.md) for what each enemy can drop and [the ledger](./ledger.md) for
item ownership.

Define the weapon and body armour slots in test content. Replace either slot without changing the
fight engine. See [what comes later](#what-comes-later) for rarities.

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
// simulation/item
const jagged: Item = {
  id: 'e9d1cd37b4763adacf1397e1c65a0cfdf4a1584155eb74d0ba0ceb5c8aae725f',
  base: 'rusty-sword',
  baseLines: [{ stat: 'fight/damage', amount: 2_000 }],
  class: 'sword',
  affixes: [
    { affix: 'sturdy', roll: 858, line: { stat: 'fight/life', amount: 8_730 } },
    { affix: 'jagged', roll: 898, line: { stat: 'bleeding/chance', amount: 94_945 } },
  ],
  madeFrom: ['aaaa…:0:rusty-sword'], // the item that a craft burnt. A drop has an empty list
};
readItemLines(jagged);
// → [{ stat: 'fight/damage', amount: 2_000 },     from the base
//    { stat: 'fight/life', amount: 8_730 },       from sturdy
//    { stat: 'bleeding/chance', amount: 94_945 }] from jagged

interface Item {
  id: ItemID; // the formats design makes it, for a drop and for a craft
  base: Name;
  baseLines: ReadonlyArray<StatLine>;
  class: ItemClass; // copied from the base, so a report can carry it with no content
  affixes: ReadonlyArray<Affix>; // one for each filled slot, in the order that they were rolled or added
  madeFrom: ReadonlyArray<ItemID>;
}
interface Affix {
  affix: Name;
  roll: number; // 0 to 999 in the range at the time of the roll
  line: StatLine;
}

declare function readItemLines(item: Item): ReadonlyArray<StatLine>;
```

Find [the engine's stat line](./engine-effects.md#a-stat-line) in `simulation/stats` and `Name`,
`ItemID` and `ItemClass` in `libs/names`.

### What the content says

```ts
// simulation/item. It is the `items` part of a ContentDocument
const items: ItemContent = {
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
      fits: ['sword'],
      line: { stat: 'bleeding/chance', least: 50_000, most: 100_000 },
    },
    {
      name: 'keen',
      fits: ['sword'],
      line: { stat: 'fight/damage', least: 500, most: 1_000 },
    },
    {
      name: 'sturdy',
      fits: ['sword'],
      line: { stat: 'fight/life', least: 1_000, most: 10_000 },
    },
  ],
  crafts: [
    {
      name: 'crafting/sharpen',
      title: 'Sharpen',
      fits: ['sword'],
      change: { kind: 'add', affixes: ['jagged', 'keen'] },
    },
  ],
};

interface ItemContent {
  bases: ReadonlyArray<BaseContent>;
  affixes: ReadonlyArray<AffixContent>;
  crafts: ReadonlyArray<CraftContent>;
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
  fits: ReadonlyArray<ItemClass>;
  line: { stat: StatName; least: number; most: number };
}
interface CraftContent {
  name: Name; // starts with the folder of the feature that offers it
  title: string;
  fits: ReadonlyArray<ItemClass>;
  change: { kind: 'add'; affixes: ReadonlyArray<Name> }; // one of these, in an empty slot
}
```

### Rolling an item

```ts
// simulation/item. The rules file's rollDrops calls it once for each item that a drop's chance gave
declare function rollItem(input: {
  id: ItemID;
  base: Name; // that the enemy's drop names
  content: ItemContent; // of the version that the stage was played under
  rolls: RollStream; // the drop's, once its chance is drawn
}): Item;
```

It draws from the [roll stream](./formats.md#formats) in this order:

1. How many slots are filled, from 0 to the base's `slots`.
2. For each one, which affix, at equal chances. The choice is from those that fit the class and that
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
// ownership/ledger, one of its ports. Play fills it with the live content and simulation/item's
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

// simulation/item. Null when the craft doesn't exist or doesn't fit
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

- It doesn't fit when the item's class isn't in `fits`, every slot is full, or the item has each
  affix that the craft lists.
- For `add`, copy the base, class and base lines. Copy all existing affixes in order, including
  their names, rolls and lines. Choose from the listed affixes using the drop's selection rules. Use
  live content to resolve only the new affix, then append it.
- Derive the craft key, roll and new item ID from [the burnt item](./formats.md#the-keys). Retrying
  with the same item, craft and revision gives the same result under any batch key.
- The page can show the recipe, the chances and the range before the player says yes. The result
  shows only after the batch is done, because a device never gets the craft key.
- The crafting feature owns each craft's price, and refuses a craft that it has no price for. The
  ledger doesn't check a price: the player's yes names it. A price can be gold, claws or both.
- An online avatar crafts only with a connection, because the ledger is in the game service. The
  offline game runs the same code on its own save.
- Breaking an item down for gold or materials isn't a craft. It is a `burn` and a payment, as a
  shop's purchase is.

**What the content check refuses,** besides a broken shape:

- a name used twice in one list, or an affix or a craft that names a class, an affix or a stat that
  doesn't exist. A class exists when a base has it, and a stat when it is a `StatName`;
- a `slots` outside 0 to 10, a `least` over its `most`, or an amount that isn't a safe integer. An
  affix's range is at most 1,000,000,000,000 wide;
- a craft whose name doesn't start with a solo feature's folder and a `/`.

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
| Craft | `crafting/sharpen` | Sword, adds `jagged` or `keen`                     |

- Wolf 0 drops a rusty sword with 2,000 damage and `sturdy` at 858 for 8,730 life.
- Wolf 7 drops a rusty sword with 2,000 damage and no affixes.
- Change the base to 4,000 damage and remove `sturdy` before sharpening wolf 0's sword.
  [The sharpened sword](#an-item) keeps 2,000 damage and 8,730 life and adds only `jagged`.

## Tests

- `it rolls the worked example's items and its craft`, in every engine that runs the rules file.
- Read two items without loading content. Use the same names and rolls for both items but give them
  different stat IDs and amounts. Check each line in order, including repeated stats.
- Roll an item, then edit the source stat IDs, amounts and ranges in place. Roll again with the same
  draws and check the new values. Remove both definitions. Check that the original item stays the
  same after the edits and after the removals.
- Mint the sword in [ledger storage](./ledger.md#build-steps), reopen the file and read the sword
  without its definitions. Compare the whole item with the item you minted. Repeat after an offline
  update with only the latest content.
- Before removing a stat reader, save an item with the stat ID on a base line and an affix line.
  Remove the ID from `StatName`, then typecheck and load both lines unchanged. Check that the new
  engine ignores both lines, the old stage replays as before and new content rejects the ID.
- Run the sharpening example twice from the same starting state, once per revision. In the second
  run, change the range of `jagged` to 100,000–150,000 before crafting. At roll 898, expect 94,945
  on the appended line in the first run and 144,945 in the second. Check that every other line
  matches across runs. Change the range again and check that both results keep every line. In each
  run, check the burnt item and the new item's `madeFrom` in the ledger.
- `it never gives an item the same affix twice, or more affixes than slots`, over 10,000 drops and
  crafts.
- For `sturdy`, check that rolls 0, 858 and 999 give 1,000, 8,730 and 10,000 life. Check that every
  roll stays within the range.
- `it refuses a craft under an older revision and burns nothing`, even when a restore gave the
  content's number to another recipe
- `it gives the same item when a craft is sent again under another key`
- `it refuses a craft on an item with no empty slot`
- One test for each line of what the content check refuses.

## Build steps

1. **Declare the item** with the folders and walls: `Item`, `Affix`, `ItemContent` and
   `readItemLines` in `simulation/item`. The ledger needs only the types.
2. **Roll items,** with the rules file and [the drops design](./drops.md#build-steps). It takes the
   place of today's `rollItemInDrawOrder1`. Rename the content's `loot` to `items`, and give each
   base a class, its slots and its lines. Add the content check.
3. **Make crafted items.** Fill the ledger's port in play, and test it with one craft that only the
   tests' content has. Until this step, play's adapter answers `does-not-fit`, and no content has a
   craft.
4. **Offer crafts to players,** with the crafting feature, its prices and its screen.

## Decisions

- **Existing equipment keeps its base and affix stats when the definitions change or are removed.**

## Designer's calls and assumptions

- **Crafts live in the content, and the crafting feature holds only their prices.** The game service
  then makes the item from what was published, so a mistake in a feature can't invent one. Adding a
  craft makes a new rules version, which costs each device one small download.
- **The revision covers all item content.** Ask the player to consent again after any change to item
  content.
- **Every affix that fits is as likely as the next.** Weights come once there is something to
  balance.
- **Assumes that one line for each affix is enough.** When an affix first needs two, make `line` a
  list.

## What comes later

Each of these is a core change of its own, when content first needs it.

- **Rarities** add a `rarity` to `Item`, and a list with weights to the content. A unique is then a
  base with a rarity of its own.
- **Weights and groups of affixes** are fields on `AffixContent`. A group keeps two affixes of one
  kind off an item.
- **Another craft,** such as rolling each affix again, is a member of `change` and a branch of
  `craftItem`.

## Builder decides

- How a screen words a stat line, and names inside the package.

## Out of scope

- Which bases, affixes and crafts the game has, their odds and their prices.
- Wearing an item belongs to `avatar-build.md`. Until avatars can equip items, they all fight with
  [the starting weapon](./avatar-rules.md#the-build).
- Drops that depend on the place. They need the place in the input of `rollDrops`, with
  `world-map.md`.
