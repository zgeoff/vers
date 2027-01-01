# fight

A player picks a node on the map and starts a fight. A worker in the browser plays it, saves it on
the device, and sends it to the game. When the avatar wins, the next fight starts on the same node
about a second later, until the avatar falls or the player ends the run. The replay service plays
each fight again, and the game pays its XP and items once the two match.

## Sub-features

- Map: `/play/explore` draws the map on a canvas, and shows the selected node's name and difficulty,
  with a `Click to start` link.
- Fight screen: `/play/activity` shows the waves cleared, the enemies left, the XP so far, a plate
  for each fighter and an `END RUN` button.
- Last fight: once a fight has ended, a `Last fight` panel beside the avatar's plate shows its
  result, its XP and what it dropped, through the whole next fight. The drops show once the game has
  paid.
- Save line: while a run goes on, the top of each screen says how many of its fights wait to be
  sent.
- End run: `END RUN` leaves the fight, stops the repeat and opens the map.
- Payment: the avatar's XP and items grow by what the fight earned.
- Engage: while a run goes on, the `Engage` link in the navigation opens its fight.

## How a user reaches it

- The `Explore` link in the game's navigation, then a node on the map, then `Click to start`.
- `/play/explore/node/<x>_<y>` opens a node directly, such as `/play/explore/node/0_0`.

## How to drive it

Sign up first, as in the [signup map](feature-signup.md), and make an avatar. Start a fight on the
first node, and wait for its first wave to fall:

```wringer
bun verify browser goto /play/explore/node/0_0
bun verify browser click --role link --name "Click to start"
bun verify browser snapshot --until-text "waves cleared"
bun verify browser snapshot --until-text "0 enemies left" --wait-ms 30000
bun verify browser click --role button --name "END RUN"
```

A fight has a few waves, and the count of enemies drops to 0 in each. The fight is won when the
screen says that every wave is cleared, such as `3 of 3 waves cleared`. To show that the game paid,
read the avatar's row before the start and again after the win, until `xp` has grown:

```wringer
bun verify action query-file --service game --query "select name, level, xp from play_avatars where name = 'Wvheron'"
```

## Gotchas

- The next fight starts about a second after a win, so a snapshot can show its waves at 0. In that
  second, "The next fight is about to start" stands in place of the enemies left.
- The XP on the screen counts fights that the game hasn't paid yet, so read the `xp` column for what
  it paid.
- A new avatar normally wins on the first node, and falls more often on nodes further out. When it
  falls, the screen says "Your avatar fell", with `Retry` and `Back to map` in place of `END RUN`.
- Switching to another avatar leaves the fight.
- `browser click` can't reach a node on the canvas, as in the conventions.
