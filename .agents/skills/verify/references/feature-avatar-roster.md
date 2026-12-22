# avatar-roster

A player keeps several avatars and plays as one at a time. The roster lists them, adds one in either
economy mode, and switches the active one. The server stores the choice, so a fresh page load plays
as the same avatar. The avatar screen shows the active avatar's level and XP.

## Sub-features

- Roster: `/avatars` lists a card for each avatar, with its name, level and economy mode, and marks
  the active one `Active`. A click on another card makes that avatar active.
- Create avatar: `/avatars/create` takes a name and an economy mode, Trade or Self-Found. "Create
  Avatar" adds the avatar, makes it active, and opens `/explore`.
- Failed create: when "Create Avatar" can't reach the server, the form shows an error above the
  button, and you can send it again.
- Active avatar: the game's navigation shows a `Switch avatar (<name>)` link for the active avatar.
- Avatar screen: `/avatar` shows the active avatar's name, level and XP on its Sheet tab. Its other
  panels and the Passive Tree tab are placeholders.

## How a user reaches it

- The `Switch avatar (<name>)` link in the game's navigation opens the roster.
- The `+ Create avatar` link on the roster, or `/avatars/create`.
- The `Avatar` link in the game's navigation opens the avatar screen.

## How to drive it

Sign up first, as the [signup map](feature-signup.md) says, which makes the first avatar, such as
`Wvheron`. Add a second one in the other mode:

```wringer
bun verify browser goto /avatars
bun verify browser click --text "+ Create avatar"
bun verify browser type --role textbox --name Name --value Wvheronb
bun verify browser check --role radio --name Self-Found
bun verify browser click --role button --name "Create Avatar"
bun verify browser snapshot --until-text "Switch avatar (Wvheronb)"
```

A card's button name starts with the avatar's name, its level and its mode, such as
`Wvheron Level 1 · Trade`. Click it on `/avatars` to switch, then load a page from the server with
`browser goto /explore`, and read the navigation link. To show what the server stored, read the
account's avatars before and after:

```wringer
bun verify db query "select a.name, a.mode, a.level, a.xp, aa.avatar_id is not null as active from avatars a join users u on u.id = a.user_id left join active_avatars aa on aa.avatar_id = a.id where u.email = 'wv-heron@qa.versidle.com' order by a.created_at"
```

To see a failed create, use the `local` target, the only one `set-network` runs on. Open
`/avatars/create` and fill in the form. Then cut the network, and send the form:

```wringer
bun verify action set-network --network offline
bun verify browser click --role button --name "Create Avatar"
bun verify browser snapshot --until-text "Something went wrong"
bun verify action set-network --network online
```

The snapshot shows the error. With the network back, click "Create Avatar" again to add the avatar.

## Gotchas

- Avatar names are unique across the database, so a second run of the same name fails. Pick a new
  one, or start again after `up --restart`.
- The roster's card for the active avatar has `Active` at the end of its button name.
- Level and XP change only after a run settles. See [world-map-run](feature-world-map-run.md).
