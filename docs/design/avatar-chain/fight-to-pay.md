# Follow a fight from the tap to the pay

A fight runs on the player's device, and pays once the game has settled it. The player can watch it,
look away, close the game, lose the connection, change device or update the app in the middle. Read
here what happens to the fight and its pay in each case, and
[every way that play can be lost](#every-way-that-play-is-lost). The docs that this one links to
have the calls and the rules behind each step.

These words have one meaning here:

- **A start, a step and a close** are what the device saves of a fight: that it began, each point
  that it reached, and how it ended.
- **Stored** means that the game has it in its own file. For an account's avatar, the game is a
  service. Completely offline, it's a worker in the same app.
- **Settled** means paid, in one save: the XP, the loot and, after a win, the node's clear. The game
  checks an account avatar's fight first. Completely offline, it pays without that check.
- **Unsent** play is what the device has saved, and hasn't heard that the game stored.
- **The plan** is what the player chose to come next: which fight to repeat, if any, and whether to
  go on after a defeat.

## The path

```mermaid
flowchart LR
  T["tap"] --> S["start, saved on the device"]
  S --> F["steps, each saved as it comes"]
  F --> C["close, saved"]
  C --> N["next fight, by the plan"]
  S & F & C --> D["stored by the game"]
  D --> P["settled, once the close is stored"]
  P --> V["the screen shows the loot"]
```

1. **The player chooses a fight at a node.** The device saves the start and the plan. The fight
   begins after the short wait that a start costs.
2. **The fight plays on the device.** The start holds everything that decides the fight, so the
   fight has one possible course, whether or not anyone watches. The device saves each step.
3. **The fight ends.** The device saves the close. When the plan goes on, the next fight follows
   from that moment, on a path of its own.
4. **The device sends what it saved,** in order, and during the fight too.
5. **The game settles the fight.** For an account's avatar, the replay service plays it again, and
   rolls the loot when the result matches what the device sent. Then the game pays. The device never
   has the key that the loot is rolled from, so no screen can show a drop before this.
6. **The screen reads the loot** once the game says that the fight is settled.

A tab, a worker, the connection or a service can stop at any point. The device and the game each go
on from their last save, and a fight that is sent or settled twice pays once.

## The same fight in each situation

| The player                         | The fight                                                                            | The pay                                         |
| ---------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------- |
| Watches                            | Plays as the time passes                                                             | Once the game settles it, soon after the end    |
| Is away, with the game open        | The same. After a sleep, [it catches up](#the-lid-closes-in-the-middle-of-a-fight)   | The same                                        |
| Is away, with the game closed      | Waits where it was saved, and catches up at the next opening                         | Soon after it catches up                        |
| Has no connection                  | Plays as it would with one                                                           | Once it is back, and the game settles the fight |
| Opens the avatar on another device | [Goes on there](#the-player-changes-device), from the last step that the game stored | Once, to the avatar                             |
| Updates the app                    | [Ends under the rules that it began with](#the-app-updates)                          | As in the other rows                            |
| Plays completely offline           | [Plays the same](#completely-offline)                                                | The same, with no connection needed             |

### The lid closes in the middle of a fight

The computer sleeps, the player closes the game, or the browser freezes the hidden page. Nothing
plays meanwhile. The device has saved the start and every step that the fight had reached.

When the game is open again, the device plays the fight on from its last saved step to its end. The
fight ends as it would have with the lid open, and it counts as over from the moment that it would
have ended. Nobody waits for that time to pass again. By the plan, more fights follow from that
moment up to now. When the avatar was defeated and the player had chosen to stop, it has stood still
since.

The screen sums up [what the time away brought](./web-app.md#coming-back-after-time-away). The
device sends the fights, and the game settles them. With no connection, the fights are over and
their pay waits for one.

A watched fight would have ended the same and rolled the same loot, and
[a defeat pays too](./avatar-rules.md#what-a-close-pays). These can depend on when the player comes
back:

- **The fights after it** start under the newest rules that the device has by then.
- **Some counted drops,** such as the one for a hunt, are paid by
  [what the avatar has and what the live content allows](./drops.md#constraints) as the fight
  settles.

### How much time away counts

An account's avatar can make up 24 hours at most. Unsent play counts towards them: when 2 hours wait
to be sent, 22 more can be played.

- After three days with the game closed, the avatar makes up the last 24 hours, less what still
  waits. The screen says how much time it skipped.
- With the game open and no connection, play goes on until the next fight might not fit in the 24
  hours, and then stops. It goes on by itself once sending has made room for the next fight.
- The limit never stops an open fight. Only a new one needs room in the 24 hours.

[Time by example](./device.md#time-by-example) has the sums.

### No connection

Once an avatar is [ready offline](./web-app.md#downloads-and-ready-offline), its next fights at the
nodes that it can reach start as usual. The screen says that the loot waits for a connection. These
can't be done without one:

- **Opening an avatar for the first time on this device.**
- **Starting a fight at a node whose [contents](./delivery.md) the device hasn't got yet.**
- **Putting on an item that the device hasn't
  [prepared](./avatar-build.md#a-right-to-wear-an-item-with-no-connection).** What the avatar wears
  is prepared.
- **Starting a fight when the device last heard from the game over three days ago,** or sooner when
  its rules were already replaced. The game takes new fights under
  [replaced rules](./rules-versions.md#constraints) for three days only.

### The player changes device

One device plays an account at a time. Suppose that a laptop plays, and the player opens the game on
a phone:

1. The phone says that unsent play on another device will be lost. The player signs in, and the
   phone takes the account over.
2. The phone goes on from the last play that the game stored, by the plan that the game last got.
   When that play has the fight open, the fight goes on, and the time since that play counts as time
   away. The fight ends and pays once. When the game never got the start, the fight is lost with the
   laptop's other unsent play.
3. The laptop plays on until it hears of the takeover. It then
   [drops its unsent play](./change-device.md#constraints), and says how many fights that was.

A laptop with its lid closed hears of the takeover after the lid opens. It may catch up first, and
that play is unsent too.

An account has one session in a browser, so a sign-in in another browser ends the session in the
first. The first browser then asks the player to sign in, and keeps its unsent play until they do.
The sign-in takes the account back. The play is dropped when another device had taken over
meanwhile.

### The app updates

An open fight ends under the version of the rules that it began with, on the device and in the
game's check. The next one starts under the newest version that the device has.

An app that is too old for the newest rules plays on under the last ones that it can load, until
their three days are up. It can still send what it has. Only an update that brings
[a wipe](#for-every-avatar) ends an open fight.

### Completely offline

The same code runs inside the app: the device, the game and the features. These things differ:

- **The pay needs no connection.** The game [takes the device's word](./proving.md#constraints) for
  how the fight went, and rolls the loot itself. The player can wear or sell the drop at once. When
  the app closes between the end of a fight and its pay, the pay comes at the next opening.
- **Time away has no limit.** A month away is all played.
- **Nothing takes over.** The save is in one place, and
  [a second tab waits](./offline-game.md#constraints) for the first to close.
- **No server has a copy of the save.** The player can
  [download it and load it elsewhere](./offline-game.md#download-and-load).

## Every way that play is lost

These are all of them. After each one, an avatar that is left goes on from the last play that the
game has. An open fight goes on too when the game has its start, and is lost when it hasn't. In a
downloaded copy, an open fight is always lost.

### For an account's avatar

| What happens                                                                                                       | What is lost                                      | What the player is told                                                   |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- | ------------------------------------------------------------------------- |
| Another device takes over                                                                                          | The unsent play on the replaced one               | How many [fights](./change-device.md#constraints), and how long they were |
| The player signs out                                                                                               | The unsent play here                              | The same, before they agree                                               |
| The player deletes the avatar                                                                                      | The avatar, its goods and its unpaid play         | The form says so first                                                    |
| A fight's start reaches the game [over three days after its rules were replaced](./rules-versions.md#constraints)  | That fight, and all the unsent play after it      | How many fights, and how long they were                                   |
| The game [refuses play for good](./delivery.md#constraints) for another reason                                     | What it refused, and all the unsent play after it | The same                                                                  |
| The game goes back to a backup, and [the device no longer has the play in between](./change-device.md#constraints) | That play, even when it was paid                  | The same, and that later trades and sales were undone                     |
| The browser or the player clears the site's data                                                                   | The unsent play                                   | Nothing                                                                   |
| The player starts a fight over one that [can't go on](./device.md#constraints)                                     | The pay of the old fight                          | The screen says that the old one can't go on                              |

### For a completely offline avatar

| What happens                                                                   | What is lost                               | What the player is told                                           |
| ------------------------------------------------------------------------------ | ------------------------------------------ | ----------------------------------------------------------------- |
| The browser or the player deletes the save                                     | The whole save                             | A warning beside Download, beforehand, when the browser may do it |
| The player loads another save                                                  | The whole save that was here               | The form says so first                                            |
| The player downloads the save in the middle of a fight                         | That fight and the plan, in the copy alone | A note beside Download                                            |
| The player deletes the avatar                                                  | The avatar and its goods                   | The form says so first                                            |
| The player starts a fight over one that [can't go on](./device.md#constraints) | The pay of the old fight                   | The screen says that the old one can't go on                      |

### For every avatar

- [A wipe](./switch.md#wiping-saved-avatars) clears each avatar's progress, items and history,
  settled or not. It comes with an update. The player is told once.
- A power cut can lose the last moments that the device saved. When the fight's start is left, the
  fight is played again from the last save and comes out the same. When the start is gone, the
  player has to start the fight again.

### What never loses play

None of these loses play by itself. While play waits to be sent, a row above can still apply, such
as another device that takes over, or rules that were replaced over three days ago.

- **No answer from the game.** The device asks again for as long as it takes.
- **An expired session.** The play waits on the device, and goes out after the next sign-in.
- **An app that is too old.** It starts no new fight once its rules' three days are up, and still
  sends what it has.
- **A check that disagrees with the device.** The game holds the avatar's pay, and tells an agent
  that there's a bug. Play goes on. Once the bug is fixed, [a retry](./proving.md#held-avatars) pays
  for all of it. Only when the bug is in the saved play or in released rules does it take a wipe.
- **A full disk.** Play stops at the last save, and the screen says so.
- **A service that is down.** The pay waits.
- **A crash.** The device plays the fight on from its last save, and it comes out the same.

## Who owns each rule

| For                                               | Read                                               |
| ------------------------------------------------- | -------------------------------------------------- |
| The play loop, the day's limit and the sends      | [The device's half](./device.md)                   |
| What each save holds, and opening a store         | [What the device saves](./device-store.md)         |
| What the game checks, and each answer             | [Send play to the server](./delivery.md)           |
| A takeover, a sign-out and the count of lost play | [Change device](./change-device.md)                |
| Settling, and a held avatar                       | [Prove play and pay for it](./proving.md)          |
| How long a version's days last                    | [Versions and the rules file](./rules-versions.md) |
| The save, download and load                       | [Play completely offline](./offline-game.md)       |
| The summary of the time away, and the saved page  | [The game in the browser](./web-app.md)            |
