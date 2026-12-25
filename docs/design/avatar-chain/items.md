# Items, drops and crafts

An item is a base, a rarity and a few rolled affixes, and it never changes. A fight drops one, and a
craft burns one to make another. Read here what an item holds, how the content describes items, and
how both rolls work. Read [the ledger](./ledger.md) for who has an item.

## Shape

```mermaid
flowchart LR
  C["item content"] --> R["rollItem"]
  S["a drop's roll"] --> R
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
  id: 'ee9828916a956c8e7420786b7c03f10fea930f36ca685f722f9965a1c02fc8f0',
  base: 'rusty-sword',
  class: 'sword',
  rarity: 'magic',
  affixes: [{ affix: 'jagged', roll: 487 }],
  madeFrom: ['aaaa…:0'], // the item that a craft burnt. A drop has an empty list
};
readItemLines(jagged, items);
// → [{ stat: 'fight/max-damage', how: 'flat', amount: 2_000 },   from the base
//    { stat: 'bleeding/chance', how: 'flat', amount: 74_350 }]   from the affix

interface Item {
  id: ItemID; // the formats design makes it, for a drop and for a craft
  base: Name;
  class: ItemClass; // copied from the base, so a report can carry it with no content
  rarity: Name;
  affixes: ReadonlyArray<Affix>; // in the order that they were rolled or added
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
  rarities: [
    { name: 'common', title: 'Common', weight: 70, least: 0, most: 0 },
    { name: 'magic', title: 'Magic', weight: 25, least: 1, most: 2 },
  ],
  bases: [
    {
      name: 'rusty-sword',
      title: 'Rusty sword',
      class: 'sword',
      rarities: ['common', 'magic'],
      weight: 60,
      lines: [{ stat: 'fight/max-damage', how: 'flat', amount: 2_000 }],
    },
  ],
  affixes: [
    {
      name: 'jagged',
      group: 'bleeding',
      fits: ['sword'],
      weight: 1,
      line: { stat: 'bleeding/chance', how: 'flat', least: 50_000, most: 100_000 },
    },
  ],
  crafts: [
    {
      name: 'crafting/sharpen',
      title: 'Sharpen',
      fits: ['sword'],
      rarities: [
        { from: 'common', to: 'magic' },
        { from: 'magic', to: 'magic' },
      ],
      change: { kind: 'add', affixes: ['jagged'] },
    },
  ],
};

interface ItemContent {
  rarities: ReadonlyArray<RarityContent>; // from the plainest up. Screens use this order
  bases: ReadonlyArray<BaseContent>;
  affixes: ReadonlyArray<AffixContent>;
  crafts: ReadonlyArray<CraftContent>;
}
interface RarityContent {
  name: Name;
  title: string; // what a player reads
  weight: number; // its share of drops
  least: number; // how many affixes a drop gets
  most: number; // the same, and the most that a craft may leave
}
interface BaseContent {
  name: Name;
  title: string;
  class: ItemClass;
  rarities: ReadonlyArray<Name>; // that it drops in. A unique lists one of its own
  weight: number;
  lines: ReadonlyArray<StatLine>; // the same on every copy
}
interface AffixContent {
  name: Name;
  group: Name; // an item has at most one affix of a group
  fits: ReadonlyArray<ItemClass>;
  weight: number;
  line: { stat: StatName; how: StatLine['how']; least: number; most: number };
}
interface CraftContent {
  name: Name; // starts with the folder of the feature that offers it
  title: string;
  fits: ReadonlyArray<ItemClass>;
  rarities: ReadonlyArray<{ from: Name; to: Name }>; // that it works on, and what it makes of each
  change:
    | { kind: 'add'; affixes: ReadonlyArray<Name> } // one of these, by weight
    | { kind: 'reroll' }; // the same affixes, each with a new roll
}
```

A unique is a base whose only rarity is `unique`, and that rarity rolls no affixes. Its lines are
what make it unique, and they can use any effect's stats.

### Rolling a drop

```ts
// simulation/item. The rules file's rollDrops calls it once for each drop
declare function rollItem(input: {
  id: ItemID;
  content: ItemContent; // of the version that the stage was played under
  roll: Uint8Array; // the drop's 32 bytes
}): Item;
```

It draws from the [roll stream](./formats.md#formats) in this order:

1. The rarity, by weight, in the content's order.
2. The base, by weight, from those that list the rarity, in the content's order.
3. How many affixes, from the rarity's `least` to its `most`.
4. For each affix, which one, by weight. The choice is from those that fit the class and whose group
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
- An affix's amount is `least + ⌊roll × (most − least + 1) ÷ 1,000⌋`, in whole numbers.
- Changing a number in the content changes every item that has it. A fight reads the content of its
  own rules version, so an old fight still plays the same.
- A base or an affix that the content no longer has gives no lines, and never throws. The item
  stays, and can be sold, listed and burnt. Screens show its name in place of a title.
- An affix that the content no longer has fills no group. It still counts toward `most`.

**A craft:**

- It doesn't fit when the item's class isn't in `fits`, its rarity isn't a `from`, or nothing would
  change: an `add` with no affix left to choose or no room under the new rarity's `most`, or a
  `reroll` of an item with no affixes.
- `add` chooses as a drop does, from the affixes that it lists, and puts the new one last. `reroll`
  draws one roll for each affix, in the item's order.
- The new item keeps the base and the class, and takes the `to` rarity.
- Its key, its roll and its ID come from [the burnt item](./formats.md#the-keys). Trying again with
  the same item and craft gives the same result, under any key and any revision with the same
  recipe.
- The page can show the recipe, the chances and the range before the player says yes. The result
  shows only after the batch is done, because a device never gets the craft key.
- The crafting feature owns each craft's price, and refuses a craft that it has no price for. The
  ledger doesn't check a price: the player's yes names the gold.
- An online avatar crafts only with a connection, because the ledger is in the game service. The
  offline game runs the same code on its own save.
- Breaking an item down for money or materials isn't a craft. It is a `burn` and a payment, as a
  shop's purchase is.

**What the content check refuses,** besides a broken shape:

- a name used twice in one list, or a base, affix or craft that names a rarity, class, affix or stat
  that doesn't exist. A class exists when a base has it, and a stat when it is a `StatName`;
- a weight that isn't a whole number from 1, a `least` over its `most`, or an amount that isn't a
  safe integer. An affix's range is at most 1,000,000,000,000 wide;
- a rarity that no base lists, or a rarity whose `most` is over 10;
- a craft whose name doesn't start with a solo feature's folder and a `/`.

## Worked example

Take the content above, with the whole list below, and the keys in
[the formats' examples](./formats.md#examples).

| Kind   | Name               | Values                                                                  |
| ------ | ------------------ | ----------------------------------------------------------------------- |
| Rarity | `common`           | Weight 70, no affixes                                                   |
| Rarity | `magic`            | Weight 25, 1 to 2 affixes                                               |
| Rarity | `rare`             | Weight 5, 2 to 3 affixes                                                |
| Base   | `rusty-sword`      | Weight 60, any rarity, +2,000 `fight/max-damage`                        |
| Base   | `oak-shield`       | Weight 40, class `shield`, any rarity, +5,000 `fight/life`              |
| Affix  | `jagged`           | Group `bleeding`, sword, weight 1, 50,000 to 100,000 `bleeding/chance`  |
| Affix  | `keen`             | Group `damage`, sword, weight 3, 50 to 100 increased `fight/max-damage` |
| Affix  | `sturdy`           | Group `life`, sword or shield, weight 3, 1,000 to 10,000 `fight/life`   |
| Craft  | `crafting/sharpen` | Sword, `common` or `magic` to `magic`, adds `jagged` or `keen`          |

- Drop 0 is a common rusty sword with no affixes.
- Drop 5 is a magic rusty sword with `sturdy` at 783, then `keen` at 271. They give 8,047 life and
  63 per mille increased damage.
- Sharpening drop 0 makes the item at the top of [An item](#an-item).

## Tests

- `it rolls the worked example's drops and its craft`, in every engine that runs the rules file.
- `it gives no lines for an affix that the content dropped, and still loads the item`
- `it never gives an item two affixes of one group`, over 10,000 drops and crafts.
- `it reaches both ends of an affix's range, and nothing outside it`
- `it refuses a craft under an older revision and burns nothing`, even when a restore gave the
  content's number to another recipe
- `it gives the same item when a craft is sent again under another key`
- `it refuses a craft that would change nothing`
- One test for each line of what the content check refuses.

## Build steps

1. **Declare the item** with the folders and walls: `Item`, `Affix`, `ItemContent` and
   `readItemLines` in `simulation/item`. The ledger needs only the types.
2. **Roll drops,** with the rules file. Move today's `rollItemInDrawOrder1` in, and change it to the
   order above. Rename the content's `loot` to `items`, and give each base a class and its lines.
   Add the content check.
3. **Make crafted items.** Fill the ledger's port in play, and test it with one craft that only the
   tests' content has. Until this step, play's adapter answers `does-not-fit`, and no content has a
   craft.
4. **Offer crafts to players,** with the crafting feature, its prices and its screen.

## Designer's calls and assumptions

- **An item stores where each affix landed in its range, and not the amount.** One changed number in
  the content then corrects every item, and an item never needs rewriting. Turned down: storing the
  amount, which would keep an overpowered old item for good.
- **An item stores its rarity.** Nobody can tell the rarity from the affixes, and crafts depend on
  it.
- **Crafts live in the content, and the crafting feature holds only their prices.** The game service
  then makes the item from what was published, so a mistake in a feature can't invent one. Adding a
  craft makes a new rules version, which costs each device one small download.
- **The revision is a hash of all the items' content.** Turned down: a hash of each recipe, which
  would spare a player one more yes when another item was changed in the same minutes.
- **Two kinds of change are enough to start.** A third is a member of `change` and a branch of
  `craftItem`, in a pull request for the core.
- **Assumes that one line for each affix is enough.** When an affix first needs two, make `line` a
  list.

## Accepted risks

- **A player's item can get weaker when the owner publishes a change.** They see the new numbers on
  the item, and another publish puts it back.
- **Reusing an affix's name for something else changes old items that had the affix.** Their owners
  see a stat that they didn't roll. Give one of the two another name.

## Builder decides

- How a screen words a stat line, and names inside the package.

## Out of scope

- Which bases, affixes and crafts the game has, their odds and their prices.
- Wearing an item, slots, and what a base asks of an avatar's position belong to `avatar-build.md`.
- Drops that depend on the place or the enemy. They need the place in the input of `rollDrops`, with
  `world-map.md`.

## Open questions

- **For the owner: may a published change alter items that players already have?** Until the owner
  says no, it does.
