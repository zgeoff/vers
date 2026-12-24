# Send play to the server

The device sends an avatar's entries and steps in order. The `game` service checks who may write,
the order, the facts, the version and the time, and stores the entries and steps without running a
rule. [It pays for them later](./proving.md). This design holds what a device may call on the
service, and the tables of its play. The offline game runs the same code in a worker, on its own
file.

## Shape

```mermaid
flowchart LR
  D["device"] -->|"links in order"| O["the avatar's owner"]
  O -->|"checks, in one transaction"| S[("game.db")]
  O -->|"wakes"| P["settling"]
  P -->|"XP, loot, a report"| S
  O -->|"news in each reply"| D
```

**A normal delivery.** The device knows that link 10 is stored, and has played a fight:

1. It sends links 11 to 14 after link 10: the start, two steps and the close.
2. The avatar's owner sees that link 10 is the last one, checks each link and stores all four. It
   takes 60 seconds of play off the account's time.
3. It answers `landed`, with link 14 as the last one stored. The reply gets lost.
4. The device sends the same four again. The server already holds link 14, stores nothing, charges
   nothing and answers `landed`.

**A takeover.** The player signs in on a phone while a laptop has unsent play:

1. The phone warns the player, gets a sign-in number and calls `takeDevice`. The server gives each
   avatar a new history, and keeps every link it has.
2. The phone opens the avatar, and plays on from the last link that the laptop delivered.
3. The laptop's next request names the old history. It gets `history-ended` with `taken-over`, drops
   its unsent play and tells the player what was lost.

## Contracts

### Delivering

```ts
// modules/play, in its contract

await game.deliver({ avatarID, deviceID, historyID, afterID: '77ab…', links, plan: null });
// → { lastStoredID: '9f2c…', planNumber: 3, news, outcome: { kind: 'landed' } }

type ChainLink =
  | { readonly kind: 'entry'; readonly entry: Entry }
  | { readonly kind: 'step'; readonly step: Step };

interface DeliverInput {
  readonly avatarID: string;
  readonly deviceID: string;
  readonly historyID: string;
  readonly afterID: string | null; // the last link this device knows is stored; null before the first
  readonly links: ReadonlyArray<ChainLink>; // in the order they were made
  readonly plan: Plan | null; // when it changed since the server last had it
}

interface DeliverReply {
  // the last link of this avatar that the server holds. When a history has ended, it is the last entry
  // of this request that was stored, so the device never calls stored play lost
  readonly lastStoredID: string | null;
  readonly planNumber: number; // of the plan that the server holds
  readonly news: News;
  readonly outcome:
    | { readonly kind: 'landed' }
    | { readonly kind: 'wait'; readonly reason: WaitReason; readonly retryAfterMs: number }
    | { readonly kind: 'never'; readonly fromID: string; readonly reason: NeverReason }
    | { readonly kind: 'resend' } // send again from after lastStoredID
    | { readonly kind: 'history-unknown' } // this server never stored that history
    // historyID is the one that ended
    | { readonly kind: 'history-ended'; readonly historyID: string; readonly reason: HistoryEnd };
}

// "Taking a request" says when each reason applies
type WaitReason =
  | 'not-enough-time'
  | 'server-catching-up'
  | 'too-much-unpaid'
  | 'version-not-known-yet';
type NeverReason =
  | 'fact-lost'
  | 'malformed'
  | 'stage-too-long'
  | 'version-expired'
  | 'version-went-back';
type HistoryEnd = 'avatar-deleted' | 'reset' | 'signed-out' | 'taken-over'; // qa:reset makes a 'reset'

// deliver and openAvatar carry it
interface News {
  // the last entry that is proved and paid. When it moves, a screen reads rewards and goods again
  readonly settledID: string | null;
  // those that take new entries, the newest first. The live one's goodForMs is the full window
  readonly versions: ReadonlyArray<RulesVersion>;
  readonly timeLeftMs: number | null; // play that the account could deliver now. Null: no limit
  readonly isHeld: boolean; // an entry differed, so pay waits for a fix
  readonly askAgainMs: number | null; // null when nothing here can change without the device
}

// the device alone acts on it. The server keeps it for the player's next device
interface Plan {
  readonly number: number; // counts up by one for each change
  readonly repeats: OpenStageTap['run'] | null; // what to start next; null once the player stops
  readonly afterDefeat: 'retry' | 'stop';
}

const APP_NUMBER = 1; // raised when this contract, or what a rules file needs from its app, changes
// the server's own. Raised only when it stops taking calls in the shape that an older app sends
const LOWEST_SENDING_APP = 1;
const MAX_UNPAID_BYTES = 67_108_864; // 64 MiB for each account: about a week of short fights
const MAX_STAGE_MS = 7_200_000;
const MAX_STAGE_STEPS = 1_000;
```

### Signing in and out, and opening an avatar

```ts
// modules/play, in its contract

const { signInNumber } = await game.createSignInNumber(); // higher than any this file has given out
await game.takeDevice({ deviceID, signInNumber, histories: [{ avatarID, historyID, afterID }] });
// → { kind: 'taken', timeLeftMs: 60_000 } | { kind: 'later-sign-in-won' }
//   histories has every history saved on the device. afterID is the link that it began from
await game.openAvatar({ avatarID, deviceID, unsentIDs });
await game.leaveDevice({ deviceID, signInNumber, keep: [{ avatarID, historyID, lastStoredID }] });
// → { kind: 'left' | 'not-your-device', kept: [{ avatarID, lastEntryID }] }
//   | { kind: 'later-sign-in-won' } | { kind: 'links-missing' }
//   lastEntryID is the last entry of that history that stayed, which may be later than keep's. Null for none

// what openAvatar answers, or { kind: 'not-your-device', storedIDs }. unsentIDs names entries alone
interface OpenedAvatar {
  readonly kind: 'opened';
  readonly name: string;
  readonly way: 'self-found' | 'trade'; // in the avatars design
  readonly mapSeed: number;
  readonly historyID: string;
  readonly historyAfterID: string | null; // the link that this history began from
  readonly lastStoredID: string | null; // the last link
  readonly tipEntryID: string | null; // the last entry
  readonly core: Json | null; // after that entry, proved or not. When null, createCore makes it
  readonly openStage: {
    readonly entryID: string;
    readonly version: RulesVersion; // which news may no longer list
    readonly steps: ReadonlyArray<Step>;
  } | null;
  readonly storedIDs: ReadonlyArray<string>; // those of unsentIDs that were stored
  readonly plan: Plan | null;
  readonly sinceLastLinkMs: number | null; // how long ago the last link landed
  readonly news: News;
}

// the stages whose close is lost, and an open one whose start is. playedMs is their time so far
type LostPlay = { readonly fights: number; readonly playedMs: number };
```

### What the device reads

```ts
// modules/play, in its contract

await game.readRecords({ avatarID, lastStoredID, afterID: null }); // node records alone
// as they are after lastStoredID: the settled ones, with each unsettled entry's puts laid over them
// → { kind: 'page', records: [{ key: { kind: 'node', id: '0_0' }, value }], nextID: null }
//   | { kind: 'moved' }, when lastStoredID is no longer the last link
await game.revealNodes({ avatarID, nodeIDs }); // → the RevealedNode of each one the avatar may see
await game.readContent({ contentVersion }); // → ContentDocument
await game.readRulesFile({ fileHash }); // → { source }. It never changes, so a browser may keep it
await game.readRewards({ avatarID, afterEntryID: null }); // 100 at most, in the order they were paid
// → [{ entryID: '9f2c…', xp: 195, items: [the sword] }]

// one for each paid close. Its items are those that the ledger moved under the batch with this entry's
// ID as its key
interface Reward {
  readonly entryID: string;
  readonly xp: number; // the change, which can be below 0
  readonly items: ReadonlyArray<Item>;
}
```

```ts
// modules/play, in its contract. What the avatar owns now, read from the ledger

await game.readGoods({ avatarID, afterID: null }); // the player's own avatar alone
// → { account: { economy: 'trade', money: […], changeNumber: 12 }, gear: [the first 500 rows] }

interface OwnGoods {
  readonly account: Account;
  readonly gear: ReadonlyArray<GearRow>;
}
```

`Account` and `GearRow` are [the ledger's](./ledger.md#reading).

### Who is calling

```ts
// modules/play. PlayerCalls is every call above and those for avatars, each with a Player in front of
// its input. The link fills it in, and no input names an account

interface Player {
  readonly accountID: AccountID; // online, from the player's token. Offline, made with the save
  readonly sessionID: string | null; // evidence for a detector. Null offline
}
```

### The tables

```sql
-- in game.db, written by the owners in modules/play alone. IDs are TEXT, and other columns too unless
-- they say. A name that ends in _json holds canonical JSON, and every table is STRICT
play_writers (account_id PRIMARY KEY, device_id, sign_in_number INTEGER, -- the device that may write
  issued_number INTEGER,                      -- the last sign-in number given out
  time_left_ms INTEGER, time_left_at_ms INTEGER, -- time_left_ms is null with no limit
  time_rate INTEGER,                          -- 1; 20 for a QA account
  unpaid_bytes INTEGER)                       -- of its stored entries and steps, not settled and not void
play_avatars (id PRIMARY KEY, account_id, name, way, request_id, map_seed INTEGER,
  created_at_ms INTEGER, deleted_at_ms INTEGER,
  xp INTEGER, level INTEGER,                  -- as the last settled entry left them
  history_id, tip_id, tip_entry_id, open_entry_id, link_count INTEGER,
  settled_entry_id, settled_core_json, plan_json,
  last_link_at_ms INTEGER,
  held_at_ms INTEGER, hold_ended_at_ms INTEGER, -- held_at_ms is null when not held. The end stays
  hold_json)                                  -- the entry that differed, and its differences
play_histories (id PRIMARY KEY, avatar_id, started_at_ms INTEGER,
  end_reason, ended_at_ms INTEGER)            -- a HistoryEnd
play_entries (id PRIMARY KEY, avatar_id, history_id, position INTEGER, session_id,
  entry_json, stated_json,                    -- entry_json leaves stated out, and is null once void
                                              -- stated_json is null once settled or void
  paid_xp INTEGER,                            -- null until settled
  landed_at_ms INTEGER, void_at_ms INTEGER)
play_steps (history_id, id, PRIMARY KEY (history_id, id), -- a new history can hold the same step IDs
  open_entry_id, position INTEGER, at_ms INTEGER, result)
play_records (avatar_id, kind, id, PRIMARY KEY (avatar_id, kind, id), value_json) -- settled ones
play_revealed_nodes (avatar_id, node_id, PRIMARY KEY (avatar_id, node_id), seed, contents_roll INTEGER)
```

## Taking a request

`deliver` checks these in order, and answers with the first that applies:

| Check                                                                                                  | Answer                            |
| ------------------------------------------------------------------------------------------------------ | --------------------------------- |
| The app's number, in the `x-vers-app` header, is below `LOWEST_SENDING_APP`, or missing                | `APP_OUTDATED`, status 426        |
| It is above the server's own `APP_NUMBER`                                                              | `SERVICE_UNAVAILABLE`             |
| The caller's account never had this avatar                                                             | `NOT_FOUND`                       |
| The avatar's `deleted_at_ms` is set                                                                    | `history-ended`, `avatar-deleted` |
| The account has no `play_writers` row, or the history was never stored                                 | `history-unknown`                 |
| The history has ended                                                                                  | `history-ended`, with its reason  |
| Another device holds the account                                                                       | `history-ended`, `taken-over`     |
| The request has no links, and the server holds `afterID`                                               | `landed`                          |
| The server already stored the request's last link                                                      | `landed`                          |
| Anything else that doesn't go on from the server's last link, such as an empty request after a restore | `resend`                          |

It then lands the links after the last one it stored, one by one. It stops at the first that can't
land, and keeps those before it:

| Check on one link                                                                                                                                                    | Answer                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| It isn't intact, or is over 32 KiB. A `playedMs` or an `atMs` isn't a whole number from 0 up                                                                         | `never`, `malformed`            |
| An entry names another avatar or history than the request does, or its `previousID` isn't `tip_entry_id`. For an avatar's first entry, that must be the history's ID | `never`, `malformed`            |
| A close with no open entry. A step whose `openEntryID` isn't `open_entry_id`, that doesn't follow `tip_id`, or whose `atMs` is lower than the last step's            | `never`, `malformed`            |
| It would take the account over `MAX_UNPAID_BYTES`                                                                                                                    | `wait`, `too-much-unpaid`       |
| Its version has no row, as after a restore                                                                                                                           | `wait`, `version-not-known-yet` |
| Its version is below the last entry's                                                                                                                                | `never`, `version-went-back`    |
| [Its version takes no such entry any more](./rules-versions.md#constraints)                                                                                          | `never`, `version-expired`      |
| The stage has over 1,000 steps, or the entry claims over 2 hours                                                                                                     | `never`, `stage-too-long`       |
| A fact is missing, or its hash differs, while earlier play is unsettled                                                                                              | `wait`, `server-catching-up`    |
| The same, with everything earlier settled                                                                                                                            | `never`, `fact-lost`            |
| The account has less time left than the entry's `playedMs`                                                                                                           | `wait`, `not-enough-time`       |

[The versions design](./rules-versions.md#the-bucket-and-the-table) has the tables of versions,
rules files and content.

`fromID` is the first link refused. A link that a sign-out voided doesn't count as stored. A plan is
stored when its number is higher than the stored one, whether or not the links land. A request holds
at most 500 links and 256 KiB of canonical JSON.

## Constraints

**Writing:**

- `deliver`, `openAvatar` and `revealNodes` each take one turn on
  [the avatar's owner](./services.md), and save before they answer. `takeDevice` and `leaveDevice`
  take a turn on every avatar of the account at once, in one transaction.
- The time left and the device that may write belong to the account, so no avatar's owner remembers
  them. Each transaction reads them from `play_writers`, so two avatars can't spend the same time.
- Before its turn, a call reads which revealed nodes it needs, and asks the `keys` service for their
  keys. In its turn, it checks again that the settled clears allow each one.
- When an entry lands, the call wakes [settling](./proving.md#constraints) for that avatar.

**Facts and steps:**

- `revealNodes` gives a node when the settled clears allow it, by today's rule. Delivery makes a
  missing reveal again by the same rule. A revealed node never changes, even after its root is
  replaced. When the `keys` service doesn't answer, a link that needs a missing reveal gets `wait`,
  with `server-catching-up`.
- The server stores the steps of an open stage so that the player's next device carries on from
  them, and so that a fight that differs shows at which wave. They are deleted once the stage
  settles, because a replay makes them again. The entries are enough to say what was stored: they
  are kept until a wipe, a stored close stands for every step before it, and lost play is counted in
  entries.
- `isCleared` stays in every shape of a node's record, because `revealNodes` reads it without the
  rules.
- The content check refuses an activity whose `maximumMs` is over 2 hours, or that can have over 999
  waves.

**Time:**

- Online, each account has one meter of simulated time. It fills as fast as real time passes, up to
  the `dayLimitMs` that [the game was started with](./services.md#starting-and-stopping), and starts
  at one minute. With no limit, no entry is refused for its time. An entry's `playedMs` is taken off
  as it lands, in the transaction that checks it, so no delivery ever adds time. Steps cost nothing.
  `takeDevice` sets the rate to 20 when one of the account's avatars is a QA one, and 1 otherwise.
- Play that is voided gives no time back.

**Room:**

- An account stores at most `MAX_UNPAID_BYTES` of play that isn't paid. The size of an entry or a
  step is that of its canonical JSON. While an avatar is held, its play uses up that room, and the
  rest waits on the device.

**Who may write:**

- `createSignInNumber`, `takeDevice` and [`deleteAvatar`](./avatars.md) need a session that is live
  at that moment, and not a token alone.
  [The game asks `accounts`](./service-calls.md#checking-the-caller) before the call takes its turn.
  A device that was replaced therefore can't take the account back.
- `takeDevice` gives each of the account's avatars a new random history, in one transaction. It
  keeps every stored link, and each new history goes on from the last one. A history that the device
  names goes on instead of a new one in two cases:
  - it is still the avatar's live one;
  - the server never stored it, as after a restore, and `afterID` is the avatar's last link. The
    server starts the avatar's chain there when it has none.
- `takeDevice` works when its number is above the last one that took the account, or is that number
  and the same device still holds it. That repeat changes no history, and answers `taken` with the
  time left now. Otherwise it answers `later-sign-in-won`. A number that was never given out is bad
  input.
- `leaveDevice` sends the number that the device signed in with, and gets the first of these that
  applies:
  - `not-your-device`, when another device has taken the account with a higher number;
  - `later-sign-in-won`, when this device signed in again since;
  - `links-missing`, when the server lacks a link that `keep` names or never knew this sign-in, as
    after a restore. Nothing changes;
  - `left`, also for a repeat after it has left.
- `leaveDevice` ends every history of the account. One in `keep` ends at the link named, or at a
  later one that has settled, and its own later links are void. A null `lastStoredID` means that
  none of its links was known to be stored. Leaving an avatar out of `keep` voids nothing.
- When links are void, the same transaction moves the avatar's tip, open entry and link count back
  to the last link that stayed, and lowers `unpaid_bytes`. It deletes the void steps and empties the
  void entries, but keeps their rows. When the held entry is void, the hold ends.
- `openAvatar` makes the first history of an avatar that has none.
- Every other call for a deleted avatar answers `NOT_FOUND`. Its rows stay.

**Metrics:**

- Count each `wait`, `never` and ended history by reason.

## Tests

Make each of these a test against the real handlers, on a file or in the play simulator.

| Case                                                                        | What must hold                                              |
| --------------------------------------------------------------------------- | ----------------------------------------------------------- |
| A reply is held, the tab closes, and another device takes over              | The fight pays once, and nothing lands from the old device  |
| A reveal is missing after good play                                         | The entries before it land and pay                          |
| A takeover meets a delivery on the same account                             | The delivery lands whole before it, or gets `history-ended` |
| A sign-out arrives after the same device signed in again                    | `later-sign-in-won`, and no play is void                    |
| A sign-out voids steps, and the same fight is played again                  | The steps land                                              |
| The old device opens an avatar after a takeover                             | `not-your-device`                                           |
| The old device asks for a sign-in number with a token that still works      | It is refused, and the new device plays on                  |
| The first reply to `takeDevice` is lost, from a device with no avatar saved | The repeat makes no second history                          |
| A paid fight's reply is lost, then the history ends                         | `lastStoredID` or `storedIDs` names it                      |

**Write these before the code that needs them:**

- Two avatars of one account deliver at once, and can't spend the same time.
- A late copy of `takeDevice` arrives after that device left, and changes nothing.
- After a restore, an empty request gets `resend` when the server lacks `afterID`.
- A laptop's open entry and steps land, and the reply is lost. A phone then closes that fight, and
  it settles. The laptop learns that its open entry was stored, and counts none of it as lost.
- The `keys` service is down: links that need no new reveal land, and the others wait.
- With no limit, a month of play lands and pays.
- An entry with a `playedMs` of -5,000 is refused, and the account's time doesn't change.
- An entry for another of the account's avatars, or from an ended history, changes neither avatar.
- An app one number behind a new rules file delivers and is paid under its older version.
- A held avatar fills the account's room. The rest waits, and all of it pays after the hold ends.
- `leaveDevice` gives each of its answers, and `left` names a later entry that stayed.
- A server restored from a backup answers `resend`, takes the play again and pays it once.
- A server restored to before a takeover answers `history-unknown`, and then takes that history
  whole. When it lacks one avatar's history and has another's, both go on.
- Each row of the two tables above.

## Build steps

1. **Take play from one device.** Add the contract, the tables, `openAvatar`, `revealNodes`,
   `createSignInNumber`, `takeDevice` and `deliver`, with `landed` and `resend`. Land it with
   [the first proving step](./proving.md#build-steps), so that a fight sent twice pays once. Start
   the game with a `dayLimitMs` of null until step 2 adds the meter. Add `readRewards` and
   `readGoods` too, so that a test can see what was paid.
2. **Refuse what can't land.** Add every check in the two tables above, the time meter and the limit
   on unpaid play, with a test for each row.
3. **Change device.** Add histories that end, a takeover and `leaveDevice`.
4. **Come back from a restore.** Test the restored servers above. A restored `game.db` can lack the
   newest rules versions. The restore reads them, with their files and content, from the newest copy
   of `game.db`, adds them before the service starts, and leaves one version live.

## Decisions

- **The device writes the chain, and the server adds nothing to it.** Later play then never depends
  on something the device hasn't seen.

## Designer's calls and assumptions

- **Delivery runs no rules.** A false entry is caught when it is proved.
- **The game service gives out sign-in numbers,** so `accounts` knows nothing of devices.
- **The day's limit is a value that the game is started with.** Offline it is null, and no rule asks
  which version it runs in.
- **An app that is too old for the newest rules can still send.** It plays on under the last version
  that it can load, until that one's days run out. Only a change to the calls themselves shuts it
  out.
- **The server checks who, what order and how much, and never what the choice says.** `body` and
  `stated` stay plain JSON here, and the rules parse them when the entry is proved.
- **A stage has 1,000 steps at most.** A wave takes about 12 seconds, so 2 hours holds about 600.

## Accepted risks

- **Play made after a takeover, before the old device hears of it, is lost.** It reaches a player
  who used both devices. The new device warns first, and the old one says what was lost.
- **A sign-out can void a finished fight whose reply was lost.** The player is warned that play is
  unsent before they sign out.
- **A restored database can still lose play,** when the device no longer keeps the links it lacks.
  The device tells the player. A device replaced since the backup can write again until the newer
  one signs in.

## Builder decides

- The indexes, column nullability, page sizes, and how the tables' rows are typed. Deleting an
  avatar deletes no row.
- The value of `askAgainMs` while play is unsettled, within 1 to 10 seconds, and of `retryAfterMs`.

## Out of scope

- [How an avatar is made, named and deleted](./avatars.md), and which economy it joins.
- Gear. A worn item reaches the chain as a fact, as a revealed node does.

## Open questions

None.
