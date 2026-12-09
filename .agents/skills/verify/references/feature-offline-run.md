# offline-run

A run keeps playing while the network is down. The browser's run worker holds each run start and
save that the server hasn't received in its outbox. When the network comes back, the worker sends
the outbox, and the replay service verifies the run, as for any
[world-map run](feature-world-map-run.md).

## Sub-features

- Offline start: a run starts with the network cut, once the game's code has loaded in the page.
- Outbox: the worker keeps the run's start and its saves until the server takes them.
- Save line: the run screen shows what this device saved and what the server holds, such as "server
  has none" while offline.
- Sync: when the network returns, the worker sends the outbox, and it empties.
- Verify: the server stores the run, and the replay marks it verified.
- Offline reload: a page loaded with the network cut. Can't be driven: `set-network` cuts the live
  page and worker, and `browser goto` then fails to load the page.

## How a user reaches it

- Any run, started or playing while the device loses its network.

## How to drive it

Sign up first, as the [signup map](feature-signup.md) says. Play one run online first, as the
[world-map-run map](feature-world-map-run.md) says: it loads the game's code, which an offline start
needs. Then cut the network, and start a second run:

```wringer
bun verify action set-network --network offline
bun verify action navigate-route --path /explore/node/0_0
bun verify browser click --role link --name "Click to start"
bun verify action read-game-state
bun verify browser click --role button --name "END RUN"
```

`read-game-state` shows the live run in `data.state.liveRun`, and its start and saves under
`data.state.outbox`. Read the account's runs while offline and after, to show the server had no row
for the run until the network came back. Offline, the query lists only the online run:

```wringer
bun verify db query "select a.id, a.status, a.appended_head, a.verified_head, a.verified_at from activities a join avatars v on v.id = a.avatar_id join users u on u.id = v.user_id where u.email = 'wv-heron@qa.versidle.com' order by a.created_at"
bun verify action set-network --network online
```

Run `read-game-state` again until the outbox's `activityStarts` and `checkpoints` are empty, then
the query again until the run's `verified_at` is set.

## Gotchas

- `set-network` reports how many workers it cut in `data.workers`. With none, the worker never lost
  its network, and the run isn't offline: load a game page, and cut it again.
- A run that ends offline still waits in the outbox. Its row appears only after the network returns.
- `read-game-state` answers only on a game page of a `qa.versidle.com` account.
- The state's `connectivityOnline` stays `true` while the network is cut, because the cut fires no
  offline event inside the worker. Read the outbox instead.
- `browser goto` while offline fails, and leaves the game for Chrome's error page, which ends the
  run worker. Bring the network back, then load a game page, before you drive anything else.
