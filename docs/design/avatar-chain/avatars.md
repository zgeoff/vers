# An avatar from start to end

A player makes an avatar and picks how it plays, which never changes. They may rename or delete it
later. The game's own code in `modules/play` does all of this, so it works the same completely
offline.

## Contracts

### The calls

```ts
// modules/play, in its contract
await game.createAvatar({ requestID, name: 'Karnak', way: 'trade' });
// → { kind: 'created', avatar } | { kind: 'name-taken' } | { kind: 'too-many', most: 5 }
await game.listAvatars(); // → ReadonlyArray<ListedAvatar>, the oldest first, deleted ones left out
await game.renameAvatar({ avatarID, name: 'Mirelle' }); // → { kind: 'renamed' } | { kind: 'name-taken' }
await game.deleteAvatar({ avatarID, name: 'Mirelle' }); // → { kind: 'deleted' } | { kind: 'name-differs' }

interface CreateAvatarInput {
  readonly requestID: string; // random, made once for each form. The same one gives the same avatar
  readonly name: string; // 3 to 16 letters, a to z in either case
  readonly way: 'self-found' | 'trade';
}

interface ListedAvatar {
  readonly avatarID: AvatarID;
  readonly name: string;
  readonly way: 'self-found' | 'trade';
  readonly xp: number; // as the last settled entry left it, and so is the level
  readonly level: number;
  readonly createdAtMs: number;
}
```

### Its economy

| Way                | `way`        | Economy in [the ledger](./ledger.md)  |
| ------------------ | ------------ | ------------------------------------- |
| Trade              | `trade`      | `trade`, shared by every trade avatar |
| Self-found         | `self-found` | `own:<avatarID>`                      |
| Completely offline | `self-found` | `own:<avatarID>`                      |

The ledger refuses each move between two economies, so no feature asks which way an avatar plays.

In step 38, assign two distinct trade economies in test fixtures through the ledger's `addAvatar` at
creation. Leave the live table above and the player calls unchanged. Use the ledger account's
immutable economy to scope listing creation and browsing. A direct lookup or purchase outside that
economy gets the same reply as a missing listing. Compare both replies through the market calls
defined in `trading.md`. Buy within one economy as a control. Feed the board both economies'
[play reports](./reports.md#constraints) in one stream. Never split them in the fixture or take an
economy from the page.

## Constraints

**Making:**

- One transaction writes the avatar's row and calls the ledger's `addAvatar` with its economy.
- The game makes the avatar's ID and its map seed, a random whole number from 0 to 2,147,483,647. No
  call takes either.
- `way` and the economy never change.
- An account has at most 5 avatars of each way. Deleted ones don't count.
- Two avatars that aren't deleted never share a name, whichever way they play. Names that differ
  only in upper and lower case count as the same. An index on the lowercase name enforces this.
- The avatar has no history until it is first [opened](./delivery.md#constraints).

**Choosing:**

- The device alone knows which avatar plays, through [`chooseAvatar`](./device.md#contracts). The
  game service keeps no choice.
- After `created`, the page chooses the avatar unless another one is playing.
- Making, renaming and deleting need a connection to the game. Without one, the screen lists the
  avatars saved on the device, and says why the player can't do the rest.

**Renaming:**

- A new name shows on the player's other devices the next time that they open the avatar. Everything
  that belongs to an avatar names it by its ID.

**Deleting:**

- Require the player to type the avatar's name and send it with the deletion request to prevent
  accidental deletion. Warn that deleting the avatar takes its goods out of play and discards unsent
  play.
- The call needs [a session that is live at that moment](./service-calls.md#constraints).
- One transaction sets `deleted_at_ms`, ends the history with `avatar-deleted` and calls the
  ledger's `endAvatar`. [Void unsettled entries](./change-device.md#constraints).
- The ledger refuses incoming goods for a deleted avatar. It still credits gold from a listing that
  the avatar opened before deletion.
- Keep the rows so the owner can reverse a deletion by hand. Free the name immediately.
- Its goods stay with it in the ledger, out of play.
- A repeat of `deleteAvatar` returns `deleted`. The device learns why play stopped when `deliver`
  returns `history-ended`. A feature ends the avatar's holds when `readAccountID` returns
  `not-found`. Other calls for that avatar return `NOT_FOUND`.

**Completely offline:**

- The screens are the web app's. The offline app hands the form one way to offer, `self-found`, and
  never mentions trade.
- Nothing moves an avatar from an offline save into an account. No call takes one.

## Tests

- The reply to `createAvatar` is lost, and the call is sent again. That gives one avatar, and so
  does a double tap on the button.
- Two accounts ask for `Karnak` and `karnak` at once, and one gets `name-taken`.
- A sixth trade avatar is refused, and a first self-found one isn't.
- A gift from a trade avatar to a self-found one of the same account is refused.
- An avatar is deleted while the replay service plays its fight. Nothing is paid.
- An avatar is deleted with an unsold listing. Once the feature releases the hold, the sword stays
  with the deleted avatar.
- A gift reaches the ledger just after its avatar was deleted. It is refused, and the giver keeps
  it.
- A replaced device deletes an avatar with a token that still works. It is refused.
- One script makes, renames and deletes in both versions, and leaves the same rows.

## Build steps

1. **Make, list and choose,** with [delivery's first step](./delivery.md#build-steps), which needs
   an avatar to open.
2. **Rename and delete.** Add both in step 13 with
   [online device switching](./change-device.md#build-steps).

## Designer's calls and assumptions

- **Names, their length and 5 avatars of each way are today's rules.** The one change is that names
  that differ only in upper and lower case count as the same, so nobody can pass for another player
  in a trade.
- **A name is free once its avatar is deleted.** Turned down: keeping it taken, which would stop a
  player from using their own name again.
- **An offline avatar has the self-found economy,** so the ledger needs no third kind.

## Accepted risks

- **A buyer can still buy a deleted avatar's listing until the market ends it.** They get the item,
  and the gold goes out of play.

## Builder decides

- The wording of the form and its warnings.

## Out of scope

- Defer classes and class selection until after the
  [owner audit](./architecture.md#how-the-rebuild-ends).
