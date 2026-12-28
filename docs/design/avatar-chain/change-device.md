# Change device and say what was lost

One device plays an account at a time. When the player signs in on another one, the game moves the
right to write to that device, and play goes on from the last link that the game had stored. The old
device drops what it never sent, and tells the player how much that was. This design has both
halves: the calls that the game answers, and what the device does with each answer.

[Send play to the server](./delivery.md) has the rest of the game's half, and
[the device's half](./device.md) the rest of the device's.

## Shape

```mermaid
sequenceDiagram
  participant L as laptop
  participant G as game
  participant P as phone
  L->>G: links 11 to 14
  P->>G: createSignInNumber, then takeDevice
  G-->>P: taken. Each avatar has a new history
  P->>G: openAvatar
  G-->>P: go on after link 14
  L->>G: link 15, on the old history
  G-->>L: history-ended, taken-over
```

The player signs in on a phone while a laptop has unsent play:

1. The phone warns the player, gets a sign-in number and calls `takeDevice`. The server gives each
   avatar a new history, and keeps every link it has.
2. The phone opens the avatar, and plays on from the last link that the laptop delivered.
3. The laptop's next request names the old history. It gets `history-ended` with `taken-over`, drops
   its unsent play and tells the player what was lost.

## Contracts

```ts
// modules/play, in its contract

const { signInNumber } = await game.createSignInNumber(); // higher than any this file has given out
await game.takeDevice({ deviceID, signInNumber, histories: [{ avatarID, historyID, afterID }] });
// → { kind: 'taken', timeLeftMs: 60_000, restoredToMs: null } | { kind: 'later-sign-in-won' }
//   restoredToMs is the moment that a restore went back to, when this player hasn't been told of it
//   histories has every history saved on the device. afterID is the link that it began from
await game.leaveDevice({ deviceID, signInNumber, keep: [{ avatarID, historyID, lastStoredID }] });
// → { kind: 'left' | 'not-your-device', kept: [{ avatarID, lastEntryID }] }
//   | { kind: 'later-sign-in-won' } | { kind: 'links-missing' }
//   lastEntryID is the last entry of that history that stayed, which may be later than keep's. Null for none

// the stages whose close is lost, and an open one whose start is. playedMs is their time so far
type LostPlay = { readonly fights: number; readonly playedMs: number };
```

The device calls these from `signIn` and `signOut`, which are in
[its own contract](./device.md#playing).

## Constraints

**Who may write:**

- `createSignInNumber`, `takeDevice` and [`deleteAvatar`](./avatars.md) need a session that is live
  at that moment. A token alone isn't enough.
  [The game asks `accounts`](./service-calls.md#checking-the-caller) before the call takes its turn.
  It reads the account's `sign_in_number` before it asks. The call's own transaction answers
  `UNAUTHORIZED` when another number has taken the account since. The repeat of a `takeDevice` finds
  its own number there, and works. A device that was replaced therefore can't take the account back
  or delete an avatar, even with a call that had to wait.
- `takeDevice` gives each of the account's avatars a new random history, in one transaction. It
  keeps every stored link, and each new history goes on from the last one. In two cases, a history
  that the device names goes on, and the avatar gets no new one:
  - it is still the avatar's live one;
  - the server never stored it, as after a restore, and `afterID` is the avatar's last link. The
    server starts the avatar's chain there when it has none.
- `takeDevice` works when its number is above the last one that took the account, or when it is that
  number and the same device still holds the account. That repeat changes no history, and answers
  `taken` with the time left now. Otherwise it answers `later-sign-in-won`. A number that was never
  given out is bad input.
- `leaveDevice` sends the number that the device signed in with, and gets the first of these that
  applies:
  - `not-your-device`, when another device has taken the account with a higher number;
  - `later-sign-in-won`, when this device signed in again since;
  - `links-missing`, when the server lacks a link that `keep` names or never knew this sign-in, as
    after a restore. Nothing changes;
  - `left`, also for a repeat after it has left.
- `leaveDevice` ends every history of the account. One in `keep` ends at the link named, or at a
  later one that has settled. The history's links after that point are void. A null `lastStoredID`
  means that none of the history's links was known to be stored. Leaving an avatar out of `keep`
  voids nothing.
- When links are void, the same transaction moves the avatar's tip, open entry and link count back
  to the last link that stayed, and lowers `unpaid_bytes`. It deletes the void steps and empties the
  void entries, but keeps their rows. When the held entry is void, the hold ends.

**When play is lost:**

- Keep unsent play until sign-out finishes, a
  [wipe applies to this store](./device-store.md#opening-saved-play), or the server refuses the play
  or ends its history. On a server reply, remove unsent play only for `never`, `history-ended`, a
  `resend` the device can't meet or a sign-in with a new history.
- An expired or replaced session, `not-found` and a missing answer remove nothing. The device keeps
  the play, and asks for a sign-in when the session is gone.
- When an answer ends a history, the device marks the avatar, opens it at once and saves the
  server's state. The fight on screen may run on, unpaid and unsaved, until it ends or the player
  starts another. A lost connection or a restart leaves the mark in place.
- After `avatar-deleted`, `taken-over`, or `not-your-device` for a marked avatar, it removes that
  avatar. On `not-your-device`, it removes no other avatar. The device sends every other avatar's
  next request at once, and each answer decides for its own avatar. When none is left, it removes
  the account and stops.
- The notice is saved in the write that drops the play, and stays until a screen has shown it. It
  counts the unsent entries that the server didn't store.
- A late reply names its history, and changes nothing when the avatar has another.

**Signing in and out on the device:**

- Signing in gets a number, takes the device with every saved history, opens each avatar saved here,
  and saves it all in one write. A device with a session and no saved account signs in before it
  plays.
- An avatar that keeps its history keeps its play, and sends again from the server's last link. When
  it's marked, or lacks the links after that one, the sign-in saves the server's state and a notice,
  as for a new history. When an avatar is `not-found`, all its play counts as unsent.
- When `restoredToMs` isn't null, the sign-in saves a notice that trades and sales after that moment
  were undone. Every player gets it, because [a restore](./sqlite.md#constraints) ends every
  session. The game sets the column back to null at the account's first `deliver` after that.
- An open fight whose start isn't delivered counts as unsent play in every warning and notice.
- Signing out waits its turn on every avatar. When more fights are unsent than the player was shown,
  it answers `more-unsent`, and the screen asks again. Otherwise it sets the mark and calls
  `leaveDevice`. The web session ends after that. When only ending the web session fails, the form
  says so, and the next page load signs the device in again.
- After `left`, the device removes the account. The player agreed to lose what was unsent, so that
  needs no notice. After `not-your-device`, it does the same and tells the player what didn't land.
  When `removeAccount` answers `moved`, a newer sign-in holds the account, so `signOut` answers
  `signed-in-since` and the web session stays.
- After `links-missing`, it signs in again and answers `more-unsent`. When no answer comes, the
  player tries again, or signs in to stay.
- Each account's play is separate, and another account's sign-in or sign-out never touches it.

## Tests

On the real handlers and on real IndexedDB, and in random orders in the simulator too:

| Case                                                                                | What must hold                                              |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| A reply is held, the tab closes, and another device takes over                      | The fight pays once, and nothing lands from the old device  |
| A takeover meets a delivery on the same account                                     | The delivery lands whole before it, or gets `history-ended` |
| A sign-out arrives after the same device signed in again                            | `later-sign-in-won`, and no play is void                    |
| A sign-out voids steps, and the same fight is played again                          | The steps land                                              |
| The old device opens an avatar after a takeover                                     | `not-your-device`                                           |
| The old device asks for a sign-in number with a token that still works              | It is refused, and the new device plays on                  |
| The first reply to `takeDevice` is lost, from a device with no avatar saved         | The repeat makes no second history                          |
| A paid fight's reply is lost, then the history ends                                 | `lastStoredID` or `storedIDs` names it                      |
| The tab closes after a loss is saved and before it is shown                         | The next tab shows it                                       |
| A reply that ends the history lands, then the connection drops or the game restarts | Nothing new starts until the server's state is saved        |
| That reply lands while a save is under way                                          | The save writes nothing                                     |
| A sign-out's answer is lost, and the player stays                                   | No play after the mark is lost                              |
| A sign-out's answer is lost, and the tab closes before the player signs in again    | No play from the history that ended comes back              |
| A sign-out is refused because the player signed in again                            | The device keeps its play                                   |
| The tab closes during a sign-in                                                     | All of it is saved, or none                                 |
| A late reply arrives for an older history                                           | It changes nothing                                          |

**Write these before the code that needs them:**

- A takeover and a delete each pass the session check, then wait while another device takes the
  account. Both are refused, and nothing changes.
- A late copy of `takeDevice` arrives after that device left, and changes nothing.
- A laptop's open entry and steps land, and the reply is lost. A phone then closes that fight, and
  it settles. The laptop learns that its open entry was stored, and counts none of it as lost.
- `leaveDevice` gives each of its answers, and `left` names a later entry that stayed.
- Signing in with several avatars saved, and signing out with the last link that stayed.
- A takeover with unsent play: a sign-out, a delivery and the next sign-in each tell the player.
- A session that expires, is replaced or is deleted by a restore: no play goes, and it lands after
  the next sign-in.
- After a restore, a player whose device kept its histories signs in, loses the first reply, and
  signs in again. They are told once that trades and sales were undone, and not at the next sign-in.
- A sign-out's late reply, after another tab signed in and played: it removes nothing.
- A fight that closes between the sign-out warning and its turn: the player is asked again. They are
  also asked again when only a fight that just opened is unsent.

## Build steps

The first sign-in on one device comes with [delivery's first step](./delivery.md#build-steps) and
[the device's](./device.md#build-steps).

**Step 9, with [SQLite's Load](./sqlite.md#build-steps).** Build only the shared part of
`takeDevice` needed by a fresh device. With no saved histories, end the existing histories and start
a new one for each avatar after its last stored link. Keep all stored links. End and start the
histories in one transaction. Take over only a
[copy with no device](./offline-game.md#a-portable-download) and no open stage. Test a load with
several avatars. Lose the reply after commit and retry with the same device and sign-in number.
Repeat after a crash [before sign-in is saved](./offline-game.md#loading-the-copy). Check that the
histories change once.

1. **Switch devices online in step 13.** Reuse the takeover transaction. Add `leaveDevice`, notices
   with loss counts, and tests for switching and signing out. Verify that the game refuses play from
   the first device and both devices report how much play was lost.

## Designer's calls and assumptions

- **The game service gives out sign-in numbers,** so `accounts` knows nothing of devices.

## Accepted risks

- **Play made after a takeover, before the old device hears of it, is lost.** It reaches a player
  who used both devices. The new device warns first, and the old one says what was lost.
- **A sign-out can void a finished fight whose reply was lost.** The player is warned that play is
  unsent before they sign out.
- **A device with no connection plays on after its avatar was deleted, reset or taken over.** It
  can't know. At its next contact it says what was lost.

## Builder decides

- The wording of each warning and notice.
