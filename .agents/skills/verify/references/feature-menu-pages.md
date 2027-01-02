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
- Quests: `/play/quests` lists each quest with its reward and a `Take` button. A quest that you took
  shows its count, and `Claim` or `Hand in`, which turns on once the count is full. A paid quest
  shows `Done`, and can't be taken again.
- Hunt: once you take "Bring back a wolf's head", wolves can drop a head. Without the quest, they
  never do.
- Crafting: `/play/crafting` lists each sword, each line that the recipe can add with its chance,
  and a `Sharpen` button with the price. A sword that can't take another line stays in the list with
  the reason, and its button is off. The question lists the lines that can come, with their chances.
  The changed item shows `Just made`.
- Refusal: when the shop can't buy an item, such as one that the avatar wears, a line above the list
  says why and what to do. When crafting can't change an item, its button is off, and a line above
  the button says why.
- Market: `/play/trading` shows the player's gold, each item that others sell with its `Buy`, the
  player's own listings with `Take back`, and the player's free items with `Sell`, which asks for a
  price. A listing that nobody buys ends after a day, and its item comes back. `Your listings` shows
  for a week how each one ended.
- Self-found avatar: the market says that the avatar can't trade, and shows no list.
- Guild: `/play/guild` shows a form that creates a guild, or the player's own guild with its members
  and its `Leader`. The leader invites an avatar by name, and can press `Make leader` beside another
  member or `Disband guild`, which asks again. Any other member can press `Leave guild`. An avatar
  that someone invited sees `Invitations`, with `Accept` and `Decline`.
- No connection: in place of its list, each page says that it needs a connection. Completely offline
  play needs none, and its menu has no `Market` or `Guild`.

## How a user reaches it

- The feature's button in the game's navigation, such as `Shop` or `Crafting`. When the window has
  no room for every button, press `More` first, which opens the last ones. `Settings` always shows.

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

Take a quest, then win a fight as in the [fight map](feature-fight.md), and press `END RUN`. Open
the page again, and claim the gold once the count is full:

```wringer
bun verify browser goto /play/quests
bun verify browser click --role button --name "Take: Kill 5 wolves"
bun verify browser snapshot --until-text "0 of 5"
# after the fight
bun verify browser goto /play/quests
bun verify browser snapshot --until-text "5 of 5"
bun verify browser click --role button --name "Claim: Kill 5 wolves"
```

Sharpen a sword, then wear it, as in the [gear map](feature-gear.md):

```wringer
bun verify browser goto /play/crafting
bun verify browser snapshot --until-text "adds one line"
bun verify browser click --role button --name "Sharpen Common Rusty sword"
bun verify browser click --role button --name "Agree"
bun verify browser snapshot --until-text "Just made"
```

To show what the game paid or took, read the counts before and after the sale, the claim or the
craft:

```wringer
bun verify action query-file --service game --query "select owner, name, amount from ledger_balances"
```

To sell to another player, win a sword and put it up for sale:

```wringer
bun verify browser goto /play/trading
bun verify browser snapshot --until-text "Your items"
bun verify browser click --role button --name "Sell Common Rusty sword"
bun verify browser type --role textbox --name "Price in gold" --value 20
bun verify browser click --role button --name "Put up for sale"
bun verify browser click --role button --name "Agree"
bun verify browser snapshot --until-text "Your listings"
```

Then log out, and sign up as a second player. Sell one of their items to the shop for the gold, open
the market, press `Buy Common Rusty sword`, and then `Agree`. Log in as the seller again to read how
the listing ended. To see the sale in the game's file, read the gold as above, and the listing's
hold:

```wringer
bun verify action query-file --service game --query "select id, owner, ended_at_ms from ledger_holds where feature = 'trading'"
```

To invite another player, make an avatar on each of two accounts. As the first, create a guild and
invite the second by name:

```wringer
bun verify browser goto /play/guild
bun verify browser type --role textbox --name "Guild name" --value "Iron Oak"
bun verify browser click --role button --name "Create guild"
bun verify browser snapshot --until-text "Invite an avatar"
bun verify browser type --role textbox --name "Avatar name" --value "<avatar_name>"
bun verify browser click --role button --name "Invite"
bun verify browser snapshot --until-text "Invited:"
```

Log in as the second, open the same page and press `Accept Iron Oak`. To see the guild as the
features service stored it, read its row:

```wringer
bun verify action query-file --service features --query "select id, row from feature_rows where feature = 'guild'"
```

## Gotchas

- An open market page reads the offers again once a minute. Load it again to see a new listing at
  once. A guild page in the tab in front reads the guild again every 10 seconds.
- When two items have the same name, a click by that name fails. Click one by the `--ref` that the
  snapshot gave it.
- Only fights that you start after you take a quest count for it. A fight counts once the game has
  paid it, a few seconds after the run ends.
- A sold item can stay in the list for a moment, until the page has read the goods again.
