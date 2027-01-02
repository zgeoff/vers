# fight

A player picks a node on the map and starts a fight. A worker in the browser plays it, saves it on
the device, and sends it to the game. A `Clear the waves` run has three stages, with more wolves in
each. When the avatar wins a stage, the next starts about a second later. After the last, the run
starts again on the same node, until the avatar falls or the player ends the run. The replay service
plays each fight again, and the game pays its XP and items once the two match.

## Sub-features

- Map: `/play/explore` draws the map on a canvas, and shows the selected node's name and difficulty,
  with a link for each kind of fight: `Clear the waves` and `Hold out`.
- Fight screen: `/play/activity` shows the kind of fight, how far it is, the enemies left in the
  whole fight, the XP so far, a plate for each fighter and an `END RUN` button. The screen shows how
  far the fight is as the waves cleared, or as the seconds left in a `Hold out` fight. In a run of
  several stages, the line with the waves cleared starts with `Stage 1 of 3`.
- Break: with `Wait for me between stages` ticked in the node's panel, the run stops after each
  stage but the last. `/play/activity` then shows `Stage 1 of 3 won`, with `Go on`, `Change gear`
  and `End run`, and with the same tick box. Clear it, and the run goes on by itself. While the run
  waits, `Engage` in the navigation has a dot on the other screens, and its name there is
  `Engage, the run waits for you`.
- Effects: a small mark on a fighter's plate shows each effect at work on it, such as `Bleeding`.
  The life that an effect takes floats up as a small number, and a hit's as a large one.
- Last fight: once a fight has ended, a `Last fight` panel beside the avatar's plate shows its
  result, how it ended, its XP and what it dropped, through the whole next fight. The drops show
  once the game has paid.
- Save line: while a run goes on, the top of each screen says how many of its fights wait to be
  sent.
- End run: `END RUN` leaves the fight, stops the repeat and opens the map.
- Payment: the avatar's XP and items grow by what the fight earned.
- Engage: while a run goes on, the `Engage` link in the navigation opens its fight.

## How a user reaches it

- The `Explore` link in the game's navigation, then a node on the map, then `Clear the waves` or
  `Hold out`. During a run, pick the other kind there to switch to it.
- `/play/explore/node/<x>_<y>` opens a node directly, such as `/play/explore/node/0_0`.

## How to drive it

Sign up first, as in the [signup map](feature-signup.md), and make an avatar. Start a fight on the
first node, and wait until the avatar has won it:

```wringer
bun verify browser goto /play/explore/node/0_0
bun verify browser click --role link --name "Clear the waves"
bun verify browser snapshot --until-text "waves cleared"
bun verify browser snapshot --until-text "Every wave is down" --wait-ms 60000
bun verify browser click --role button --name "END RUN"
```

To drive a break, start another run and tick the setting while its first stage goes on. Then wait
for the break, and go on:

```wringer
bun verify browser goto /play/explore/node/0_0
bun verify browser click --role link --name "Clear the waves"
bun verify browser snapshot --until-text "waves cleared"
bun verify browser click --role link --name Explore
bun verify browser click --role link --name "Clear the waves"
bun verify browser click --text "Wait for me between stages"
bun verify browser click --role link --name Engage
bun verify browser snapshot --until-text "of 3 won" --wait-ms 90000
bun verify browser click --role button --name "Go on"
```

Keep to the links, because a page load at `/play/explore/current` opens the map in its place.

To drive the other kind, click `Hold out` and wait for `You held out for 60 s`, with `--wait-ms`
at 90000. To show that the game paid, read the avatar's row before the start and again after the
win, until `xp` has grown:

```wringer
bun verify action query-file --service game --query "select name, level, xp from play_avatars where name = 'Wvheron'"
```

## Gotchas

- The browser's Back from a fight opens the node's panel, with "Auto-retry on failure", "Wait for me
  between stages" and the run's rewards.
- The next fight starts about a second after a win, so a snapshot can show its waves at 0. In that
  second, "The next fight is about to start" stands in place of the enemies left.
- The XP on the screen counts fights that the game hasn't paid yet, so read the `xp` column for what
  it paid.
- A new avatar normally wins on the first node, and falls more often on nodes further out. When it
  falls, the screen says "Your avatar fell", with `Retry` and `Back to map` in place of `END RUN`.
  When a fight runs too long, the game stops it, and the heading is "The fight ran too long".
- Switching to another avatar leaves the fight.
- `browser click` can't reach a node on the canvas, as in the conventions.
