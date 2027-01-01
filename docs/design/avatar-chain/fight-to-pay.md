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
- **Settled** means paid, in one save: the XP, the loot and the record of the node. The game checks
  an account avatar's fight first. Completely offline, it pays without that check.
- **Unsent** play is what the device has saved and the game hasn't stored.
- **The plan** is what the player chose to come next: which fight to repeat, if any, and whether to
  go on after a defeat.

## The path

```mermaid
flowchart LR
  T["tap"] --> S["start, saved on the device"]
  S --> F["steps, each saved as it comes"]
  F --> C["close, saved"]
  C --> N["next fight, by the plan"]
  C --> D["stored by the game"]
  D --> P["settled: played again, and paid"]
  P --> V["the screen shows the loot"]
```

1. **The player taps a node.** The device checks the tap against the rules, then saves the start and
   the plan together. The fight begins after the short wait that a start costs.
2. **The fight plays on the device.** The start holds everything that decides the fight, so the
   fight has one possible course, whether or not anyone watches. The device saves each step.
3. **The fight ends.** The device saves the close, with the XP that the avatar now has. When the
   plan goes on, the next fight starts at that moment, on a path of its own.
4. **The device sends what it saved,** in order, and during the fight too. It sends the same play
   again until the game answers, and the game skips what it already stored.
5. **The game settles the fight.** The replay service plays it again. When its result matches what
   the device sent, the game pays. It rolls the loot here, from a key that the device never sees, so
   no screen can show a drop before this. An avatar's fights settle one at a time, in the order that
   they were played.
6. **The screen reads the loot** once the game says that the fight is settled.

A tab, a worker, the connection or a service can stop at any point. Each part goes on from what it
saved last, and a fight that is sent or settled twice pays once.

## The same fight in each situation

| The player                         | The fight                                                                            | The pay                             |
| ---------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------- |
| Watches                            | Plays as the time passes                                                             | A moment after the end              |
| Is away, with the game open        | The same. After a sleep, [it catches up](#the-lid-closes-in-the-middle-of-a-fight)   | The same                            |
| Is away, with the game closed      | Waits where it was saved, and catches up at the next opening                         | A moment after it catches up        |
| Has no connection                  | Plays as it would with one                                                           | Once the connection is back         |
| Opens the avatar on another device | [Goes on there](#the-player-changes-device), from the last step that the game stored | Once, to the device that it went to |
| Updates the app                    | [Ends under the rules that it began with](#the-app-updates)                          | As in the other rows                |
| Plays completely offline           | [Plays the same](#completely-offline)                                                | The same, with no connection needed |

### The lid closes in the middle of a fight

The computer sleeps, or the player closes the game. Nothing plays meanwhile. The device has saved
the start and every step up to then.

When the player opens the game again, the device plays the fight on from its last step to its end.
The fight ends as it would have with the lid open, and it counts as over from the moment that it
would have ended. Nobody waits for that time to pass again. By the plan, more fights follow from
that moment up to now. When the avatar was defeated and the player had chosen to stop, it has stood
still since.

The device sends all of it, and the game settles it. With no connection, the fights are over and
their pay waits for one. The screen then sums up
[what the time away brought](./web-app.md#coming-back-after-time-away).

The fight pays what it would have paid when watched, because its loot is rolled from the fight and
not from the time. A defeat pays the drops and the XP of every kill, then
[takes some XP back](./avatar-rules.md#what-a-close-pays). Only these can differ from a watched
fight:

- **The fights after it** start under the newest rules that the device has. A closed game gets new
  rules later than an open one.
- **A drop that needs a mark,** such as the one for a hunt, is paid only when the avatar
  [still has the mark](./drops.md#constraints) as the fight settles.

### How much time away counts

An account's avatar can make up 24 hours at most. Unsent play counts towards them: when 2 hours wait
to be sent, 22 more can be played.

- After three days with the game closed, the avatar makes up the last 24 hours, less what still
  waits. The screen says how much time it skipped.
- With the game open and no connection, play goes on until 24 hours wait, and then stops. It goes on
  by itself once the game has stored some of them.
- An open fight always plays to its end. Only a new one needs room in the 24 hours.

[Time by example](./device.md#time-by-example) has the sums. A completely offline avatar has no
limit: a month away is all played.

### No connection

The device has the rules, the content, the map near the avatar and the gear that it wears, so the
next fights start as usual. The screen says that the loot waits for a connection. These can't be
done without one:

- **Putting on an item that the device hasn't prepared.** The game sets an item aside for the device
  before the avatar can wear it, so that nobody can sell it meanwhile. What the avatar wears is
  already set aside, and the player can
  [prepare more for later](./avatar-build.md#a-right-to-wear-an-item-with-no-connection).
- **Starting a fight when the device last heard from the game over three days ago.** Newer rules may
  have replaced the ones on the device, and the game takes new fights under replaced rules for three
  days only.

### The player changes device

One device plays an account at a time. Suppose that a laptop plays, and the player opens the game on
a phone:

1. The phone signs in and takes the account over. The game keeps all that the laptop sent, and the
   phone gets the plan too.
2. The open fight goes on, on the phone, from the last step that the game stored. The time since
   then counts as time away. The fight ends and pays once. When the game never got the fight's
   start, the phone opens the avatar as the game last had it, and the fight is lost with the
   laptop's other unsent play.
3. The laptop plays on until it hears of the takeover. It then drops its unsent play, and says how
   much that was.

A laptop with its lid closed hears of it after it opens. It may catch up first, and that play is
unsent too.

An account has one session in a browser, so a sign-in in another browser ends this one's. This
browser then asks the player to sign in, and keeps its unsent play until they do. The sign-in takes
the account back, and the play is dropped when another device had taken over meanwhile.

### The app updates

An open fight ends under the version of the rules that it began with, on the device and in the
game's check. The next one starts under the newest version that the device has.

An app that is too old for the newest rules plays on under the last ones that it can load, until
their three days are up. It can still send what it has. An update ends an open fight only when it
changes [what saved play means](./switch.md), and every avatar then starts again.

### Completely offline

The same code runs inside the app: the device, the game and the features. These things differ:

- **The pay needs no connection.** The game takes the device's word for how the fight went, and
  rolls the loot from a key that was made with the save. The player can wear or sell the drop at
  once. When the app closes between the end of a fight and its pay, the pay comes at the next
  opening.
- **Time away has no limit.**
- **Nothing takes over.** The save is in one place, and a second tab waits for the first to close.
- **The player looks after the save,** because no server has a copy. They can
  [download it and load it elsewhere](./offline-game.md#download-and-load).

## Every way that play is lost

These are all of them. Losing the unsent play also loses an open fight, unless the row says
otherwise.

### For an account's avatar

| What happens                                                                     | What is lost                                                                              | What the player is told                           |
| -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Another device takes over                                                        | The unsent play on the replaced one. An open fight that the game has the start of goes on | How many fights, and how long they were           |
| The player signs out                                                             | The unsent play here, and a fight that was sent and got no answer                         | The same, before they agree                       |
| The player deletes the avatar                                                    | Everything, settled or not                                                                | The form says so first                            |
| A fight's start reaches the game over three days after its rules were replaced   | That fight, and all the unsent play after it                                              | How many fights, and how long they were           |
| The game refuses play for good for another reason, which only a bug causes       | The same                                                                                  | The same                                          |
| The game goes back to a backup, and the device no longer has the play in between | The unsent play. A device keeps what it sent for three days                               | The same                                          |
| The browser or the player clears the site's data                                 | The unsent play                                                                           | Nothing. The avatar is where the game last had it |
| The player starts a fight over one that [can't go on](./device.md#constraints)   | The pay of the old fight                                                                  | The screen says that the old one can't go on      |

### For a completely offline avatar

| What happens                                                                   | What is lost                  | What the player is told                      |
| ------------------------------------------------------------------------------ | ----------------------------- | -------------------------------------------- |
| The browser or the player clears the site's data                               | The whole save                | A warning beside Download, beforehand        |
| The player loads another save over it                                          | The whole save that was here  | The form says so first                       |
| The player downloads the save in the middle of a fight                         | That fight, in the copy alone | A note beside Download                       |
| The player deletes the avatar                                                  | Everything                    | The form says so first                       |
| The player starts a fight over one that [can't go on](./device.md#constraints) | The pay of the old fight      | The screen says that the old one can't go on |

### For every avatar

[A wipe](./switch.md#wiping-saved-avatars) clears each avatar's progress, items and history, settled
or not. It comes only with an update that changes what saved play means. The player is told once.

### What never loses play

None of these loses play by itself. While play waits to be sent, a row above can still apply, such
as another device that takes over, or rules that were replaced over three days ago.

- **No answer from the game.** The device asks again after a growing wait, for as long as it takes.
- **An expired session.** The play waits on the device, and goes out after the next sign-in.
- **An app that is too old.** It starts no new fight once its rules' three days are up, and still
  sends what it has.
- **A check that disagrees with the device.** The game holds the avatar's pay, and tells an agent
  that there's a bug. Play goes on. Once the bug is fixed, [a retry](./proving.md#held-avatars) pays
  for all of it.
- **A full disk.** Play stops at the last save, and the screen says so.
- **A service that is down.** The pay waits.
- **A crash or a power cut.** The device plays the fight again from the last save that it kept, and
  it comes out the same. After a power cut, the player may have to repeat their last tap.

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
