# world-map-run

A player picks a node on the world map and starts a run. A worker in the browser plays the run, and
saves its progress to the server as it goes. The run ends when the player ends it, when the waves
are cleared, or when the avatar falls. The server's replay service then replays the run, and pays
its XP and items once the replay matches.

## Sub-features

- World map: `/explore` draws the map on a canvas, and shows the selected node's name and
  difficulty, with a `Click to start` link.
- Run screen: `/activity` shows the encounter, the waves cleared, the enemies left, the XP so far
  and an `END RUN` button. A save line shows what this device saved and what the server holds.
- End run: `END RUN` stops the run, and returns to the map with no outcome screen.
- Outcome: a run that ends by itself shows "Encounter cleared" or "Your avatar fell", the XP and the
  rewards on the same screen, with "Retry" and "Back to map". The rewards show "Reading rewards…"
  until the server has paid them.
- Settlement: the replay marks the run verified, and the avatar's XP and items grow by what the run
  earned.
- Engage: the `Engage` item in the navigation opens the live run, or the map when no run plays.

## How a user reaches it

- The `Explore` link in the game's navigation, then a node on the map, then `Click to start`.
- `/explore/node/<x>_<y>` opens a node directly, such as `/explore/node/0_0`.
- "Retry" on an outcome starts the same node again.

## How to drive it

Sign up first, as the [signup map](feature-signup.md) says. Open a node, start a run, and wait for
it to end by itself:

```wringer
bun verify action navigate-route --path /explore/node/0_0
bun verify browser click --role link --name "Click to start"
bun verify browser snapshot --until-text "END RUN"
bun verify browser snapshot --until-text Rewards --wait-ms 60000
bun verify browser snapshot --until-no-text "Reading rewards"
```

Click `END RUN` instead to stop a run early. To show the run settled, read its row and the avatar
before and after:

```wringer
bun verify db query "select a.id, a.status, a.appended_head, a.verified_head, a.verified_at, a.settled_xp, v.xp from activities a join avatars v on v.id = a.avatar_id where v.name = 'Wvheron' order by a.created_at"
```

The replay takes a few seconds after the run ends: run the query again until the run's `verified_at`
is set.

## Gotchas

- A run at node `0_0` ends by itself within about 15 s, often with the avatar fallen. Snapshot the
  run screen as soon as `Click to start` returns.
- A fallen run loses a tenth of the avatar's XP into its current level. The outcome shows the XP
  before the loss, so the avatar's XP and the run's `settled_xp` come out lower than its figure.
- `browser click` can't reach a node on the canvas, as the conventions say.
