# offline-play

Play goes on while the network is down. The browser's worker saves each fight on the device. When
the network comes back, the worker sends the fights that wait, and the game checks and pays them as
it does any [fight](feature-fight.md).

## Sub-features

- Play on: the fights go on with the network cut, one after another.
- Save line: the top of the screen counts the fights that wait to be sent, and says whether the
  browser agreed to keep offline saves.
- News line: while a fight plays, every screen shows "No connection to the game." until the network
  returns. Play can go on for 24 hours with no connection. In the last of those hours, the line says
  how long is left, and then that progress is paused. Can't be driven: no command moves the saved
  clock. The tests of `collectPlayNews` prove the words.
- Buttons: "Open your account" in Settings, `Rename`, `Delete` and "Create Avatar" each say that
  they need a connection, and the screen stays.
- Send: when the network returns, the count falls until the line says
  `server has every finished fight`.
- Payment: the avatar's `xp` stays the same while the network is cut, and grows after the send.
- Offline opening: `/play` opens and plays on with no connection, from the copy that the browser
  saved. Can't be driven: a page that loads during `set-network` never gets its avatar. The browser
  suite in `testing/device-suite` proves this path.

## How a user reaches it

- Any fight that plays while the device loses its network.

## How to drive it

Start a fight, as in the [fight map](feature-fight.md), and leave the run going. Then cut the
network, and wait for a fight to end:

```wringer
bun verify action query-file --service game --query "select name, xp from play_avatars where name = 'Wvheron'"
bun verify action set-network --network offline
bun verify browser snapshot --until-text "to be sent" --wait-ms 60000
bun verify action query-file --service game --query "select name, xp from play_avatars where name = 'Wvheron'"
bun verify action set-network --network online
bun verify browser snapshot --until-text "server has every finished fight" --wait-ms 60000
```

Run the query again until the avatar's `xp` has grown.

## Gotchas

- `set-network` reports how many workers it cut in `data.workers`. With none, the worker never lost
  its network: load `/play`, and cut it again.
- Move between screens with the navigation's links while the network is cut. After a `browser goto`,
  bring the network back and load `/play` again.
