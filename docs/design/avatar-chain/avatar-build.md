# What an avatar wears and uses

A player picks an item for each gear slot of the content, and one skill. A change made during a
fight, even with no connection, counts from the next fight. At each start, the device and the replay
service build the same fighter from the avatar's choices, the game's facts about the items and that
start's content.

## Shape

```mermaid
flowchart LR
  G["game reads the ledger"] -->|item facts| D["device"]
  P["player picks gear or a skill"] --> D
  D -->|choice entries| R["the avatar's build record"]
  R --> O["next open-stage"]
  O -->|build and condition| F["fight on the device"]
  D -->|entries and steps| G
  G -->|records and saved facts| V["replay"]
  V -->|proved close| C["game settles, and reports the gear"]
```

## Contracts

### The slots

```ts
// modules/rules, in the content's gear. A new slot, or a second one for rings, needs no code
interface SlotContent {
  id: Slot;
  title: string;
  takes: ReadonlyArray<ItemClass>; // two slots can take one class
  emptyLines: ReadonlyArray<StatLine>; // what the slot adds while nothing is in it
}
```

### A choice

```ts
// libs/device-contract. Each call writes one entry
await device.writeChoice({ avatarID, kind: 'wear', body: { slot: 'weapon', itemID: swordID } });
// → the same answers as startStage
await device.writeChoice({ avatarID, kind: 'wear', body: { slot: 'weapon', itemID: null } });
await device.writeChoice({ avatarID, kind: 'choose-skill', body: { skillID: 'heavy-swing' } });

// modules/rules, two more rules in Entries. Each tap is the whole body
type Choice =
  | { kind: 'wear'; body: { slot: Slot; itemID: ItemID | null } }
  | { kind: 'choose-skill'; body: { skillID: string } };
type Slot = Name; // one of the content's slots, such as 'weapon'

// modules/rules. One record for each avatar, beside its node records
type BuildKey = { kind: 'build'; id: 'build' };
interface BuildRecord {
  shape: number;
  worn: Readonly<Record<Slot, ItemID>>; // an empty slot has no key
  skillID: string | null; // null until the first choice
}
```

### What a start names

A rule's `collectFacts` runs [before it can read a record](./avatar-rules.md#one-rule). To make a
tap, the device therefore reads the build record first and names every worn item in the start.

```ts
// modules/rules
interface OpenStageTap {
  // …existing fields
  worn: Readonly<Record<Slot, ItemID>>;
}

type WearKey = { kind: 'wear'; id: ItemID }; // one more member of FactKey
interface WearFact extends WearKey {
  class: ItemClass;
  lines: ReadonlyArray<StatLine>; // readItemLines of the item: its base lines, then each affix line
  rightID: string; // of the preparation. The fact's hash covers it
}
```

- `PlayedEntry` gains `gear: ReadonlyArray<WearFact>` beside its `nodes`, with only the facts that
  the entry names. The replay service never asks the ledger.
- The device keeps facts and never whole items.

### A right to wear an item with no connection

A device with no connection can wear a sword before the game hears of it. The game therefore
protects the sword first, so that nobody can sell it meanwhile.

```ts
// libs/game-contract
await game.prepareGear({ avatarID, deviceID, historyID, itemID, rightID });
// → { kind: 'ready', fact } | { kind: 'refused' }
await game.returnGear({ avatarID, deviceID, historyID, itemID, rightID });
// → { kind: 'returned' } | { kind: 'refused' }
```

- Wear prepares the item on the same tap when there is a connection. The item list can prepare one
  too, for later, with `device.prepareGear({ avatarID, itemID })`, and give it back unworn with
  `device.releaseGear({ avatarID, itemID })`. With no connection and no fact, say that the item
  needs one.
- List each prepared item in the saved avatar, with its class and lines from the fact. The fact has
  no name, so a page that opens with no connection calls the item by its slot.
- The device saves a new `rightID` before it asks, and repeats a lost call with the same one. A late
  `prepareGear` never reopens a right that was returned. When no answer came and the player doesn't
  ask again, the device returns the right with its next news.
- Taking gear off, or replacing it, retires its right in the same save. The device returns the right
  once it has sent the last use of it. Until then, the item can go back on with no connection.
- The device keeps a returned right as long as the play that used it. After the game goes back to a
  backup, the device returns it again.
- `OpenedAvatar` lists the live history's rights and facts. After a takeover, the new device goes on
  with those that the build record names, and returns the others.
- When a player signs out, the game takes back each right to an item that the avatar isn't wearing,
  so the player can sell it from any device.
- Taking gear off and choosing a skill need no preparation.

### The skills

List the available skills in content and put the default first. The toys have two, with different
damage and attack times. Gear never changes the choice.

## Constraints

**Choosing:**

- The avatar screen lists the avatar's own gear through
  [`readGoods`](./delivery.md#what-the-device-reads). It offers Wear only for an item that is free
  or that the device keeps ready, and marks a held one.
- Keep the only list of slots in the content, in order, with at most ten.
- When a slot is gone from the content, or no longer takes the item's class, the next start still
  names the item, adds none of its lines and removes it from the build record. A `wear` choice
  removes each item whose slot is gone. The player can sell the item once the game has settled that
  entry and has the right back.
- The player can empty a slot that is gone from the content while the build record still fills it.
- A rule refuses an extra field, a wrong slot or an unknown skill as `malformed`, and a missing fact
  as `not-revealed`. The device then writes nothing, and says how to choose again.
- A choice has the role `other`, a `playedMs` of 0 and no pay. It changes the build record, and
  never the core, the steps, the clock or the plan.
- The device saves the entry and the record in one write, before it shows the choice or starts
  another fight.
- A choice made while a stage is open uses that stage's version. Delivery takes it for as long as it
  takes [the stage's close](./rules-versions.md#constraints), because an expired choice would block
  the close behind it.
- The screen shows the next fight's build apart from the running fight's.

**Opening a stage:**

- Every start, a repeat included, reads the build record. When its items differ from the tap's, the
  rule refuses with `build-differs`, even for two swords with equal lines.
- `pickBuild` takes the level's lines, then each slot's in the content's order: the worn item's
  lines, or the slot's `emptyLines`. The chosen skill is the only one in `Build.skills`.
- The opening build holds for the whole stage, its pay and the report. A choice changes no step.
- After the first entry, link each entry to the one before it. Link each step to the last step of
  its own opening, even with a choice between them.

**The right to wear:**

- At `prepareGear`, and for each item that a delivered entry names, the game checks in the owner's
  transaction that [`readRight`](./ledger.md#what-the-games-own-code-gets) gives this avatar the
  item and that the right is live. The entry has the hash of each fact, and the hash covers the
  `rightID`, so the entry names one preparation. The game looks for that very one, in the entry's
  own history.
- The game saves each fact with the first entry that names it, and keeps it while any entry needs
  it.
- After a restore, an entry can name a right that the game no longer has. The game builds the fact
  again from the ledger, and takes the entry when the hash matches. Otherwise it answers as for
  [any missing fact](./delivery.md#taking-a-request).
- An item is in use while a live right, the build record, an open stage or an unsettled entry names
  it. `burn`, `give`, `craft` and `hold` then answer `in-use`, and the screen says to take it off.
- A deleted avatar's rights end with it.

When you settle a close, write the items equipped at opening into
[`Report.worn`](./reports.md#reading-one) in slot order, even if the player changed them during the
fight. Omit empty slots.

## Tests

| Case                                                                                           | What must hold                                                                                        |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Wear [wolf 7's sword and wolf 4's vest](./drops.md#worked-example)                             | 2,739 more damage in place of the starting weapon's, and 5,000 more life, on the device and in replay |
| Change every slot and the skill during a fight, with no connection, and reopen before delivery | The running fight ends as it would have. The next one uses the new build. Each pays once              |
| Wear a held item, another avatar's item, or an item in the wrong slot                          | Nothing is written                                                                                    |
| Send a start that is right but for its build, or one with a changed fact                       | The game takes the first, and holds it once replay has differed twice. The second never lands         |
| List a sword on the market while a disconnected device wears it                                | `in-use`, until the device takes it off, sends its last use and returns the right                     |
| Remove the sword's affix from the content while a fight waits for proof                        | The fight proves, and the sword keeps its lines in the next one                                       |
| Take over in the middle of a fight, after a choice                                             | The fight goes on from the same step, and the choice counts from the next one                         |
| Restore the game to before a preparation, and send the play again                              | The entry lands with the same fact, and pays once                                                     |
| Deliver a choice and a close after the version's days ran out                                  | Both land, and the next start uses the current version                                                |
| Remove every choice                                                                            | Each slot's `emptyLines`, such as the starting weapon's, and the first skill                          |
| Publish a helmet slot and two ring slots, and wear all three                                   | The lines of all three count on the device and in replay, with no change of code                      |
| Publish content without the vest's slot while the avatar wears the vest                        | The next fight is proved without the vest's lines, and the vest can then be sold                      |

Play the valid cases online and completely offline.

## Decisions

- **Gear counts in every fight.**
- **The toy slots and skills are enough to prove it.** The owner designs the real ones.

## Designer's calls and assumptions

- **Protect an item before it can be worn offline.** Otherwise a sale could land while an honest
  device fights with it.
- **`in-use` can have no end time,** because a clock can't show that a disconnected device has sent
  its last use.
- **The fact holds the item's resolved lines.** A content change can then never alter a fight that
  waits for proof.

## Accepted risks

- **An item that was prepared on a lost device stays in use** until the player opens the avatar on
  another one, which goes on with what is worn and returns the rest.
- **An item can stay in use after a restore** when the device returned its right after the copy was
  made, and the avatar took no other step since. The player can't sell the item until they sign in
  again, which returns it.

## Builder decides

- The names of the toy skills and their numbers, where the controls sit, and the storage of rights.

## Out of scope

- Classes, passives and borrowed gear.
