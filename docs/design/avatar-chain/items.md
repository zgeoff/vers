# Items and crafts

An item is a base with a few slots, and each slot can hold one rolled affix. An item never changes.
A fight drops one, and a craft burns one to make another. Read here what an item holds, how the
content describes items, and how both rolls work. Read [the drops design](./drops.md) for which
enemy gives what, and [the ledger](./ledger.md) for who has an item.

The first content has one weapon and one body armour, with placeholder stats.
[What comes later](#what-comes-later) says where rarities and the rest go.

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
  class: 'sword',
  affixes: [
    { affix: 'sturdy', roll: 858 },
    { affix: 'jagged', roll: 898 },
  ],
  madeFrom: ['aaaa…:0:rusty-sword'], // the item that a craft burnt. A drop has an empty list
};
readItemLines(jagged, items);
// → [{ stat: 'fight/damage', amount: 2_000 },     from the base
//    { stat: 'fight/life', amount: 8_730 },       from sturdy
//    { stat: 'bleeding/chance', amount: 94_945 }] from jagged

interface Item {
  id: ItemID; // the formats design makes it, for a drop and for a craft
  base: Name;
  class: ItemClass; // copied from the base, so a report can carry it with no content
  affixes: ReadonlyArray<Affix>; // one for each filled slot, in the order that they were rolled or added
  madeFrom: ReadonlyArray<ItemID>;
}
interface Affix {
  affix: Name;
  roll: number; // 0 to 999: how far along the affix's range, in the content that reads it
}

declare function readItemLines(item: Item, content: ItemContent): ReadonlyArray<StatLine>;
```

`StatLine` is [the engine's](./engine-effects.md#a-stat-line). `Name`, `ItemID` and `ItemClass` are
in `libs/names`.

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
  lines: ReadonlyArray<StatLine>; // the same on every copy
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

A **revision** is [the hash](./formats.md#formats) of the `items` part of the content, which holds
all that a craft reads. After a restore, a version number could be given to a second recipe, but a
hash can't match another recipe. A publish that changes the items between the player's yes and the
batch therefore refuses the craft and burns nothing, and the page shows the recipe again. The saved
batch names the revision, so anyone can later work out why a craft made what it made.

## Constraints

**An item:**

- Its fields never change once it's made. A feature keeps anything else that it knows about an item
  in its own rows, under the item's ID.
- `readItemLines` gives the base's lines, then one line for each affix, in the item's order.
- An affix's amount is `least + roll × (most − least) ÷ 999`, to the nearest whole number. Work the
  second part out as `⌊(2 × roll × (most − least) + 999) ÷ 1,998⌋`.
- Changing a number in the content changes every item that has it. A fight reads the content of its
  own rules version, so an old fight still plays the same.
- A base or an affix that the content no longer has gives no lines, and never throws. The item
  stays, and can be sold, listed and burnt. Screens show its name in place of a title.
- An affix that the content no longer has still fills its slot.

**A craft:**

- It doesn't fit when the item's class isn't in `fits`, every slot is full, or the item has each
  affix that the craft lists.
- `add` chooses as a drop does, from the affixes that it lists, and puts the new one last. The new
  item keeps the base and the class.
- Its key, its roll and its ID come from [the burnt item](./formats.md#the-keys). Trying again with
  the same item and craft gives the same result, under any key and any revision with the same
  recipe.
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

- Wolf 0 drops a rusty sword with `sturdy` at 858, which gives 8,730 life.
- Wolf 7 drops a rusty sword with no affixes.
- Sharpening wolf 0's sword makes the item at the top of [An item](#an-item).

## Tests

- `it rolls the worked example's items and its craft`, in every engine that runs the rules file.
- `it gives no lines for an affix that the content dropped, and still loads the item`
- `it never gives an item the same affix twice, or more affixes than slots`, over 10,000 drops and
  crafts.
- `it reaches both ends of an affix's range, and nothing outside it`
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

## Designer's calls and assumptions

- **An item stores where each affix landed in its range, and not the amount.** One changed number in
  the content then corrects every item, and an item never needs rewriting. Turned down: storing the
  amount, which would keep an overpowered old item for good.
- **Crafts live in the content, and the crafting feature holds only their prices.** The game service
  then makes the item from what was published, so a mistake in a feature can't invent one. Adding a
  craft makes a new rules version, which costs each device one small download.
- **The revision is a hash of all the items' content.** Turned down: a hash of each recipe, which
  would spare a player one more yes when another item was changed in the same minutes.
- **Every affix that fits is as likely as the next.** Weights come once there is something to
  balance.
- **Assumes that one line for each affix is enough.** When an affix first needs two, make `line` a
  list.

## Accepted risks

- **A player's item can get weaker when the owner publishes a change.** They see the new numbers on
  the item, and another publish puts it back.
- **Reusing an affix's name for something else changes old items that had the affix.** Their owners
  see a stat that they didn't roll. Give one of the two another name.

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
- Wearing an item belongs to `avatar-build.md`. An avatar has one slot for a weapon and one for a
  body armour. Until then, every avatar fights with
  [the starting weapon](./avatar-rules.md#the-build).
- Drops that depend on the place. They need the place in the input of `rollDrops`, with
  `world-map.md`.

## Open questions

- **For the owner: may a published change alter items that players already have?** Until the owner
  says no, it does.
