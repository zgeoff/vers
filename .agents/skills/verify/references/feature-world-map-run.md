# world-map-run

A player picks a node on the world map and starts a run. A worker in the browser plays the run, and
saves its progress to the server as it goes. When the avatar clears the encounter, the next run
starts on the same node at once, so the avatar keeps playing until it falls or the player ends it.
The server's replay service then replays the run, and pays its XP and items once the replay matches.

## Sub-features

- World map: `/explore` draws the map on a canvas, and shows the selected node's name and
  difficulty, with a `Click to start` link.
- Run screen: `/activity` shows the encounter, the waves cleared, the enemies left, the XP so far
  and an `END RUN` button. A save line shows what this device saved and what the server holds.
- Chain: a cleared encounter starts the next run at once, with no outcome screen. Each run is its
  own row in `activities`, and a chained run names the run before it in `predecessor_activity_id`.
- End run: `END RUN` stops the run and the chain, and returns to the map with no outcome screen.
- Outcome: when the avatar falls, the screen shows "Your avatar fell", the XP and the rewards, with
  "Retry" and "Back to map". The rewards show "Reading rewards…" until the server has paid them.
- Settlement: the replay marks the run verified, and the avatar's XP and items grow by what the run
  earned.
- Engage: the `Engage` item in the navigation opens the live run, or the map when no run plays.

## How a user reaches it

- The `Explore` link in the game's navigation, then a node on the map, then `Click to start`.
- `/explore/node/<x>_<y>` opens a node directly, such as `/explore/node/0_0`.
- "Retry" on an outcome starts the same node again.

## How to drive it

Sign up first, as the [signup map](feature-signup.md) says, and play with the avatar that signup
makes. A new avatar falls at node `0_0`, while one that has levelled up may clear it and chain on,
as the gotchas say. Open the node, start a run, and wait for the avatar to fall:

```wringer
bun verify action navigate-route --path /explore/node/0_0
bun verify browser click --role link --name "Click to start"
bun verify browser snapshot --until-text "END RUN"
bun verify browser snapshot --until-text Rewards --wait-ms 60000
bun verify browser snapshot --until-no-text "Reading rewards"
```

When the `Rewards` wait times out, the avatar is still fighting, so run that wait again.

Click `END RUN` to stop a run, or a chain that won't end. To show the run settled, run this query
before you start the run and again after it ends:

```wringer
bun verify db query "select a.id, a.status, a.appended_head, a.verified_head, a.verified_at, a.settled_xp, a.predecessor_activity_id, v.xp from activities a join avatars v on v.id = a.avatar_id where v.name = 'Wvheron' order by a.created_at"
```

The replay takes a few seconds after the run ends: run the query again until the run's `verified_at`
is set.

## Gotchas

- A new avatar at node `0_0` falls within a minute, often within 15 s. An avatar that has levelled
  up clears the node and chains on, so the outcome may never show: drive the outcome with a new
  avatar, as the [avatar-roster map](feature-avatar-roster.md) says. Snapshot the run screen as soon
  as `Click to start` returns.
- A fallen run loses a tenth of the avatar's XP into its current level. The outcome shows the XP
  before the loss, so the avatar's XP and the run's `settled_xp` come out lower than its figure.
- `browser click` can't reach a node on the canvas, as the conventions say.
