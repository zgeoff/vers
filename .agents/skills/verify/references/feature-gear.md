# gear

A player sees what they own in the stash, and puts gear on or picks a skill on the avatar screen. A
choice goes into the next fight, and a running fight keeps what it began with.

## Sub-features

- Stash: `/play/stash` shows the gold and claws, then each item with its rarity, its base and what
  it adds. A tab narrows the list to one slot. An item can have the mark `Worn`, `Ready offline` or
  `In use`.
- Equipment: each slot on `/play/avatar` shows the worn item with `Take off`, or "Nothing worn".
  `Choose weapon` opens a dialog of the swords that the player owns, with `Wear` beside each one
  that is free or ready offline.
- Ready offline: `Keep ready offline` in that dialog lets an item go on with no connection.
  `Release` gives it back. A completely offline avatar has no `Keep ready offline`, because every
  item it owns is on the device.
- Stats: a table sets life, damage and attack time of the running fight beside the next one's.
- Skills: `Choose` beside a skill picks it for the next fight.

## How a user reaches it

- The `Stash` and `Avatar` links in the game's navigation.

## How to drive it

Win items first, as in the [fight map](feature-fight.md). Then put on a sword:

```wringer
bun verify browser goto /play/avatar
bun verify browser click --role button --name "Choose weapon"
bun verify browser snapshot
```

Each free item has its own `Wear`, so click one by the `--ref` that the snapshot gave it. The dialog
closes, and the next fight's column changes at once. The running fight's column follows when the
next fight starts.

To show what the game stored, read the rights that let a device wear its items:

```wringer
bun verify action query-file --service game --query "select * from play_rights"
```

To wear an item with the network off, keep it ready first, then run
`bun verify action set-network --network offline`.

## Gotchas

- An enemy drops an item by chance, so a sword can take several fights.
- The running fight's column shows a dash between two fights.
- After a reload with no connection, the page calls an item by its slot, such as `Weapon`, because
  only the game knows its name.
