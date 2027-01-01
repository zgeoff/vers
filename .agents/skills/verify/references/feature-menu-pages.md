# menu-pages

Below `Stash`, the game's menu has a button for each feature that `modules/` adds to the game, such
as the shop, and each opens a page of its own. Before goods leave the avatar, every feature's page
asks the player the same question.

## Sub-features

- Menu: each feature's button opens its page at `/play/<name>`, such as `/play/shop`.
- Question: a dialog, such as "Shop: do you agree?", names what leaves the avatar and what the
  avatar gets. `Agree` goes on. `Cancel`, or leaving the page, moves nothing.
- Shop: `/play/shop` shows the player's gold, and lists each item that the shop buys, as the stash
  shows it, with its price and a `Sell` button. An item can have the mark `Worn` or `Ready offline`.
- Refusal: when the shop can't buy an item, a line above the list says why and what to do. The shop
  refuses an item that the avatar wears before it asks the question.
- No connection: in place of its list, the shop says that it needs a connection.

## How a user reaches it

- The feature's button in the game's navigation, such as `Shop`.

## How to drive it

Win an item first, as in the [fight map](feature-fight.md), and press `END RUN`, because each fight
that the game pays can add items to the list. Then sell a sword:

```wringer
bun verify browser goto /play/shop
bun verify browser snapshot --until-text "gold"
bun verify browser click --role button --name "Sell Common Rusty sword"
bun verify browser click --role button --name "Agree"
bun verify browser snapshot --until-text "Sold"
```

To see a refusal, put the sword on first, as in the [gear map](feature-gear.md), and press its
`Sell`.

To show that the game paid, read the gold before and after the sale:

```wringer
bun verify action query-file --service game --query "select owner, name, amount from ledger_balances"
```

## Gotchas

- When two items have the same name, a click by that name fails. Click one by the `--ref` that the
  snapshot gave it.
- A sold item can stay in the list for a moment, until the page has read the goods again.
