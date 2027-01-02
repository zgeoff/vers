# avatar-roster

A player keeps several avatars and plays as one at a time. On the roster, the player sees them all,
adds one in any of the three economy modes, renames or deletes one, and switches the active one.
Each device remembers its own choice, so the player chooses again on another device. A completely
offline avatar needs no account, and stays in the browser that made it.

## Sub-features

- Roster: `/play/avatars` lists a card for each avatar, with its name, level and economy mode, and
  marks the active one `Active`. A click on another card makes that avatar active, and opens the
  map.
- Create avatar: `/play/avatars/create` takes a name and an economy mode: Trade, Self-Found or
  Completely Offline. "Create Avatar" adds the avatar, makes it active, and opens the map.
- Both kinds in one list: the roster shows the account's avatars and the completely offline ones of
  this browser. A click on a card of the other kind loads the page again as that avatar.
- Completely offline: with nobody signed in, `/play` offers "Play completely offline" beside "Sign
  in". The browser pays each fight itself, and the menu leaves out the pages that need a server.
- Download and load: the Game tab of `/play/settings` downloads the completely offline save as
  `vers-<date>.save`, and loads one in place of this browser's. An account's settings show neither.
- Second tab: while one tab plays completely offline, another says "Your offline game is open in
  another tab", and opens the game once the first tab closes.
- Rename: `Rename` under a card opens a dialog with the field "New name". "Save name" changes the
  card and the navigation link.
- Delete: `Delete` under a card asks for the avatar's name, and "Delete avatar" removes it only when
  the name matches.
- Active avatar: the game's navigation shows a `Switch avatar (<name>)` link for the active avatar.
- Avatar screen: `/play/avatar` shows the active avatar's name, level and XP on its Sheet tab. Its
  gear, stats and skills are in the [gear map](feature-gear.md).

## How a user reaches it

- The `Switch avatar (<name>)` link in the game's navigation opens the roster.
- The `+ Create avatar` link on the roster. With no avatar on the account, you land on the form.
- The `Avatar` link in the game's navigation opens the avatar screen.
- "Play completely offline" on `/play` while signed out opens the form for a completely offline
  avatar.

## How to drive it

Make a completely offline avatar first, while nobody is signed in:

```wringer
bun verify browser goto /play
bun verify browser click --role button --name "Play completely offline"
bun verify browser type --role textbox --name Name --value Wvegret
bun verify browser click --role button --name "Create Avatar"
bun verify browser snapshot --until-text "Switch avatar (Wvegret)"
```

Then sign up, as in the [signup map](feature-signup.md), and make an avatar such as `Wvheron`. Add a
second one in the other mode that an account has:

```wringer
bun verify browser goto /play/avatars
bun verify browser click --text "+ Create avatar"
bun verify browser type --role textbox --name Name --value Wvheronb
bun verify browser check --role radio --name Self-Found
bun verify browser click --role button --name "Create Avatar"
bun verify browser snapshot --until-text "Switch avatar (Wvheronb)"
```

A card's button name holds the avatar's name, its level and its mode, such as
`Wvheron Level 1 · Trade`. Click it on `/play/avatars` to switch, and read the navigation link.

Every card has its own `Rename` and `Delete`, so `--role button --name Rename` finds more than one
on a roster of two. Click by the `--ref` that the last `browser snapshot` gave the button inside the
avatar's region.

To show what the game stored, read the avatars before and after:

```wringer
bun verify action query-file --service game --query "select name, way, level, xp from play_avatars where name like 'Wvheron%' order by created_at_ms"
```

## Gotchas

- `query-file` never finds a completely offline avatar, because no server has it. Read its XP and
  its goods on the avatar and stash screens.
- `bun verify` can't choose a file. To check a load, run `journey-save-file.test.ts` in
  [`testing/device-suite/e2e/`](../../../../testing/device-suite/e2e/).
- The roster's card for the active avatar has `Active` at the end of its button name.
- The avatar screen counts XP from fights that the game hasn't paid yet. The `xp` column holds only
  what the game has paid. See [fight](feature-fight.md).
