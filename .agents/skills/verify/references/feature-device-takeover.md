# device-takeover

A player plays on one device at a time. When the player logs in on a second device while the first
one is signed in, the page says "You are logged in elsewhere", and Confirm ends the first device's
session. When the player picks an avatar on the second device, play moves to that device. The first
device then stops playing, and shows what was lost.

## Sub-features

- Takeover prompt: a login while another device holds a session shows a prompt to take over, with
  Confirm.
- Choice of avatar: the second device asks which avatar to play as.
- First device stops: it shows the "Playing on another device" dialog, which counts any play that it
  never sent, and then offers "Play here".
- Sign in again: the first device has lost its session, so it asks for a login before it plays.
- Second tab: a second tab on the same device. Can't be driven: no command opens a second tab of the
  run's browser.

## How a user reaches it

- Log in on another device while an avatar fights, as in the [sign-in map](feature-sign-in.md).

## How to drive it

Drive this feature last, because it signs the browser out. Start a fight, as in the
[fight map](feature-fight.md). Then sign in on the second device, which opens `/play`, and pick the
avatar there by its card's whole name:

```wringer
bun verify action second-device-sign-in --email wv-heron@qa.versidle.com --password Verify-pass-123
bun verify action second-device-snapshot
bun verify action second-device-click --role button --name "Wvheron Level 1 · Trade"
bun verify browser snapshot --until-text "Playing on another device" --wait-ms 60000
bun verify browser click --role button --name Close
```

`second-device-sign-in` prints `data.tookOver`, which says whether the login asked to take over.
Read the account's sessions before and after the sign-in:

```wringer
bun verify action query-file --service accounts --query "select s.id, s.created_at_ms from accounts_sessions s join accounts_users u on u.id = s.user_id where u.email = 'wv-heron@qa.versidle.com'"
```

## Gotchas

- The card's name changes with the avatar's level, so copy it from the second device's snapshot.
- On the first device, "Sign in" can open the landing page in place of the login form, because the
  browser still holds the cookie of the ended session. Load `/play`, and press "Sign in" again.
