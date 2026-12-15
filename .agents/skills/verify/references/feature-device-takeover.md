# device-takeover

A player plays on one device at a time. A login on a second device while the first one plays asks
"You are logged in elsewhere", and Confirm ends the first device's session. The second device picks
up the run. The next time the first device calls the server, the server refuses it, and the first
device shows the "Playing on another device" dialog or goes to `/login`.

## Sub-features

- Takeover prompt: a login while another device holds a session asks to take over, with Confirm.
- First device out: the first device's next call fails, and it shows the dialog or the login page.
  On `/login`, the `redirect` in the URL names a game page, such as `/explore`.
- Run hand-over: the second device shows the run the first one was playing.
- One session: the account keeps one session, the second device's.
- Second tab: a second tab on the same device. Can't be driven: no command opens a second tab of the
  run's browser that the game driver attaches to.

## How a user reaches it

- Log in on another device while a run plays, as the [sign-in map](feature-sign-in.md) says.

## How to drive it

Sign up first, as the [signup map](feature-signup.md) says, and drive this feature last: it signs
the browser out. Start a run, and wait until the server holds it:

```wringer
bun verify action navigate-route --path /explore/node/0_0
bun verify browser click --role link --name "Click to start"
bun verify db query "select a.id, a.status from activities a join avatars v on v.id = a.avatar_id join users u on u.id = v.user_id where u.email = 'wv-heron@qa.versidle.com' order by a.created_at desc limit 1"
```

Run the query again until the newest run is `active`. Then sign in on the second device, and read
its run:

```wringer
bun verify action second-device-sign-in --email wv-heron@qa.versidle.com --password Verify-pass-123
bun verify action navigate-route --device second --path /activity
bun verify action read-game-state --device second
bun verify action set-network --network offline
bun verify action set-network --network online
bun verify browser snapshot
```

`second-device-sign-in` prints `data.tookOver`, which says whether the login asked to take over.
Cutting the network and bringing it back makes the first device send its queued saves at once. With
none queued it calls nothing, so cut and restore again until the first device leaves the game. Read
the account's sessions before and after the sign-in:

```wringer
bun verify db query "select s.id, s.created_at from sessions s join users u on u.id = s.user_id where u.email = 'wv-heron@qa.versidle.com'"
```

## Gotchas

- The server shows a new run `active` several seconds after the start, and a new avatar's run at
  node `0_0` can end by itself within about 15 s. Sign in on the second device as soon as the query
  shows the run `active`. When the run ended first, start a new one.
- A redirect on `/login` that starts with `/_serverFn` is a bug, because it names a server call
  where a page belongs.
