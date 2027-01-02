# Crafting Entropy

A craft's roll has a heavy upper tail: a rare, large result that a player would pick out if they
could look ahead. So the player decides on a craft before anyone can know its result. Find the keys
and rolls in [the exact formats](../design/avatar-chain/formats.md), the craft itself in
[the items design](../design/avatar-chain/items.md), and the tail rule in the
[economy modes note](./economy-modes.md#perfect-foresight).

## What the player knows

Before the player says yes, the page shows the recipe, its price, the chances and the range. After
the yes, the craft burns the old item and makes the new one in one step, and only then does the
player see the result. There is no preview of a roll, and nothing to walk away from.

An online avatar needs a connection to craft, because the key stays on the server. A completely
offline avatar crafts at once, on its own save.

## What keeps the roll sealed

- Online, the craft's key comes from a root that only the keys service holds. A label on a value
  that the player can see would leave the result computable. A completely offline save holds a root
  of its own, so nothing is sealed from its player.
- The roll depends on the item that the craft burns. After a lost reply, sending the craft again
  never costs a second payment and never gives a second roll. When the recipe has changed before the
  craft went through, the game refuses it and burns nothing.
- A player can't craft the same item twice, because the first craft burns it. The new item keeps the
  burnt one's ID, so its history can be followed back to the drop.

## What must be sealed

Seal an outcome only when its value is rolled and has that heavy tail. When the player sets a value
by choosing a tier at a published number, there is no tail to select, and the value can be
computable anywhere.

A rolled amount always has a tail. Even in a narrow range, a player who sees many rolls keeps the
best one. Treat any modifier that rolls a market-grade quantity, such as yield, pack count or
density, as a rolled reward under the tail rule. Seal it, or leave it out.

## Non-Goals

A downstream note owns: the crafts the game offers and their prices, the affix tables and their
pools.
