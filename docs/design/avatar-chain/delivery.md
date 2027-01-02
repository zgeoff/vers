# Send play to the server

The device sends an avatar's entries and steps in order. The `game` service checks who may write,
the order, the facts, the version and the time, and stores the entries and steps without running a
rule. [It pays for them later](./proving.md). This design has the calls that a device may make to
the service, and the tables that hold its play. A completely offline game runs the same code, on its
own file.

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

## Contracts

### Delivering

```ts
// libs/game-contract

await game.deliver({
  avatarID,
  deviceID,
  historyID,
  afterID: '77ab…',
  links,
  plan: null,
  rights: [],
});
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

  // the right behind each item that the entries name, which a restored server can lack
  readonly rights: ReadonlyArray<{ readonly itemID: ItemID; readonly rightID: string }>;
}

interface DeliverReply {
  // the last link of this avatar that the server holds. When a history has ended, it is the last entry
  // of that history that the server holds, or, with no such entry, the link the history began from. The
  // device never calls stored play lost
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
type HistoryEnd = 'avatar-deleted' | 'signed-out' | 'taken-over';

// deliver and openAvatar carry it
interface News {
  // the last entry that is proved and paid. When it moves, a screen reads rewards and goods again
  readonly settledID: string | null;
  // those that take new entries, the newest first. The live one's goodForMs is the full window
  readonly versions: ReadonlyArray<RulesVersion>;
  readonly timeLeftMs: number | null; // play that the account could deliver now. Null: no limit
  // each that the avatar has and a drop needs in any version that still takes play, sorted
  readonly marks: ReadonlyArray<Mark>;
  readonly isHeld: boolean; // an entry differed, so pay waits for a fix
  readonly askAgainMs: number | null; // null when nothing here can change without the device
}

// the device alone acts on it. The server keeps it for the player's next device
interface Plan {
  readonly number: number; // counts up by one for each change
  readonly repeats: StartRun | null; // what to start next; null with no run to repeat
  readonly afterDefeat: 'retry' | 'stop';
  readonly atBreak: 'go-on' | 'wait'; // of a run: open the next stage, or wait for a tap
}

declare const APP_NUMBER: number; // raised when this contract, or what a rules file needs from its app, changes
// the server's own. Raised only when it stops taking calls in the shape that an older app sends, and
// by each wipe
declare const LOWEST_SENDING_APP: number;
const MAX_UNPAID_BYTES = 67_108_864; // 64 MiB for each account: about a week of short fights
const MAX_STAGE_MS = 7_200_000;
const MAX_STAGE_STEPS = 1_000;
```

### Opening an avatar

```ts
// libs/game-contract. unsentIDs names entries alone
await game.openAvatar({ avatarID, deviceID, unsentIDs });

// what it answers, or { kind: 'not-your-device', storedIDs }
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
  readonly gear: ReadonlyArray<WearFact>; // the live rights, in the gear design. readRecords gives the build
  readonly plan: Plan | null;
  readonly sinceLastLinkMs: number | null; // how long ago the last link landed, choices left out
  readonly news: News;
}
```

### What the device reads

```ts
// libs/game-contract

await game.readRecords({ avatarID, lastStoredID, afterID: null }); // node records and the build record
// as they are after lastStoredID: the settled ones, with each unsettled entry's puts laid over them
// → { kind: 'page', records: [{ key: { kind: 'node', id: '0_0' }, value }], nextID: null }
//   | { kind: 'moved' }, when lastStoredID is no longer the last link
await game.revealNodes({ avatarID, nodeIDs }); // → the RevealedNode of each one the avatar may see
await game.readContent({ contentVersion }); // → ContentDocument
await game.readRulesFile({ fileHash }); // → { source }. It never changes, so a browser may keep it
await game.readRewards({ avatarID, cursor: null });
// → { kind: 'page', rewards: ReadonlyArray<Reward>, nextCursor: string | null }
//   | { kind: 'restart' }

// one for each paid close. The items and the counts are those that the ledger made in the batch
// with this entry's ID as its key
interface Reward {
  readonly entryID: string;
  readonly xp: number; // the change, which can be below 0
  readonly items: ReadonlyArray<Item>;
  readonly counts: ReadonlyArray<Count>;
}
```

Start with a null cursor. Read up to 100 rewards per page, the last fight played first, so the first
page holds the reward that a player waits for. Pass each `nextCursor` back unchanged until it is
null. If the avatar has no paid closes, the first page is empty.

Each page continues with the closes played before the last one returned, so a payment that lands
during a scan shows in the next scan. The cursor identifies the avatar, its history, the restore
generation, and the position and ID of the last close returned. The game reads the restore
generation and the page in one transaction. The game replaces the generation on every restore, in
the restore transaction alone.

The game returns `restart` if the cursor is invalid or its avatar, history or restore generation
differs from the current one. It also returns `restart` if the close in the cursor no longer matches
a paid close, a continuation has no rows or a reward lacks its ledger batch. On `restart` or an
interrupted read, discard all pages from this scan and start again with a null cursor.

```text
101 settled closes → read rows 101–2 → append close 102 → read row 1 → end
next scan → include close 102
restore or invalid cursor between pages → discard the partial result → restart at the newest
```

```ts
// libs/game-contract. What the avatar owns now, read from the ledger

await game.readGoods({ avatarID, afterID: null }); // the player's own avatar alone
// → { account: { economy: 'trade', counts: […], changeNumber: 12 }, gear: [the first 500 rows] }

interface OwnGoods {
  readonly account: Account;
  readonly gear: ReadonlyArray<GearRow>;
}
```

`Account` and `GearRow` are [the ledger's](./ledger.md#reading).

```ts
// libs/game-contract. What any player may know of another's goods, and what a craft may add to an
// item, for the question before a yes

await game.readNames({
  itemIDs: [axe], // 500 items and 500 avatars at most
  avatarIDs: [bo],
  crafts: [{ itemID: sword, craft: 'crafting/sharpen', revision }], // 100 at most
});
// → { items: [{ item, ownerName: 'Karnak' }], avatars: [{ avatarID: bo, name: 'Rowan' }],
//     crafts: [{ itemID: sword, craft, revision, adds: [each line, with its chance] }] }
```

The game leaves out an ID that it doesn't know, and an avatar that was deleted. An item that is
burnt, or whose owner was deleted, has a null `ownerName`. A craft has no `adds` when it can't
change the item, or when its revision isn't the live one.

### Who is calling

```ts
// modules/play. PlayerCalls is every call above and those for avatars, each with a Player in front of
// its input. The service fills it in, and no input names an account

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
  restored_to_ms INTEGER,                     -- the player hasn't been told of this restore. Null: none
  restore_answered INTEGER,                   -- 1 once a sign-in has answered restored_to_ms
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
  after_id,                                   -- the link that the history began from
  end_reason, ended_at_ms INTEGER)            -- a HistoryEnd
play_entries (id PRIMARY KEY, avatar_id, history_id, position INTEGER, session_id,
  entry_json, stated_json,                    -- entry_json leaves stated out, and is null once void
                                              -- stated_json is null once settled or void
  settled_at_ms INTEGER,                      -- null until settled. Nothing else says so
  paid_xp INTEGER,                            -- the change, which can be 0 or below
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

Every other call that a player makes to the game service makes the first two checks too, so an old
app hears that it needs an update from its first call. `deliver` then lands the links after the last
one it stored, one by one. It stops at the first that can't land, and keeps those before it:

| Check on one link                                                                                                                                                    | Answer                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| It isn't intact, or is over 32 KiB. A `playedMs` or an `atMs` isn't a whole number from 0 up                                                                         | `never`, `malformed`            |
| An entry names another avatar or history than the request does, or its `previousID` isn't `tip_entry_id`. For an avatar's first entry, that must be the history's ID | `never`, `malformed`            |
| A close with no open entry. A step whose `openEntryID` isn't `open_entry_id`, that doesn't follow that entry's last step, or whose `atMs` is lower than that step's  | `never`, `malformed`            |
| It would take the account over `MAX_UNPAID_BYTES`                                                                                                                    | `wait`, `too-much-unpaid`       |
| Its version has no row, as after a restore                                                                                                                           | `wait`, `version-not-known-yet` |
| Its version is below the last entry's                                                                                                                                | `never`, `version-went-back`    |
| [Its version takes no such entry any more](./rules-versions.md#constraints)                                                                                          | `never`, `version-expired`      |
| The stage has over 1,000 steps, or the entry claims over 2 hours                                                                                                     | `never`, `stage-too-long`       |
| A fact is missing, or its hash differs, while earlier play is unsettled                                                                                              | `wait`, `server-catching-up`    |
| The same, with everything earlier settled                                                                                                                            | `never`, `fact-lost`            |
| The account has less time left than the entry's `playedMs`                                                                                                           | `wait`, `not-enough-time`       |

[The versions design](./rules-versions.md#the-tables) has the tables of versions, rules files and
content.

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

- `revealNodes` gives a node when `isNodeRevealed` allows it from the origin and the settled clears.
  When a reveal is missing, delivery makes it again by the same rule. A revealed node never changes,
  even after its root is replaced. When the `keys` service doesn't answer, a link that needs a
  missing reveal gets `wait`, with `server-catching-up`.
- The server stores the steps of an open stage so that the player's next device carries on from
  them, and so that when a fight differs, they show where. They are deleted once the stage settles,
  because playing the entry again makes them again. The entries are enough to say what was stored:
  they are kept until a wipe, a stored close stands for every step before it, and lost play is
  counted in entries.
- No check here looks at the marks that a start names. [Settling](./drops.md#constraints) does, so a
  mark that is gone never stops play from landing.
- `isCleared` stays in every shape of a node's record, because `revealNodes` reads it without the
  rules.
- The content check refuses an activity whose `maximumMs` is over 2 hours, or whose encounter breaks
  [its kind's limits](./engine.md#kinds-of-encounter).

**Time:**

- Online, each account has one meter of simulated time. It fills as fast as real time passes, up to
  the `dayLimitMs` that [the game was started with](./services.md#starting-and-stopping), and starts
  at one minute. With no limit, no entry is refused for its time. An entry's `playedMs` is taken off
  as it lands, in the transaction that checks it, so no delivery ever adds time. Steps cost nothing.
  `takeDevice` learns from `readSession` whether the account is a QA one. It sets the rate to 20 for
  a QA account, and to 1 for any other.
- Play that is voided gives no time back.

**Room:**

- An account stores at most `MAX_UNPAID_BYTES` of play that isn't paid. The size of an entry or a
  step is that of its canonical JSON. While an avatar is held, its play uses up that room, and the
  rest waits on the device.
- For each open stage, the game reserves room for every remaining step at its largest size, a 32 KiB
  close and one 32 KiB replacement start. It rebuilds those reservations from stored play after a
  restart. No other avatar can spend that room.
- A replacement can use its reserved start. The old steps still count until the game settles the
  replacement and frees them in the same transaction. Further starts and steps wait if the account
  lacks room for the new stage's remaining steps, close and replacement.

**Who may write:**

- A device writes only once it holds the account. [Change device](./change-device.md#constraints)
  has `createSignInNumber`, `takeDevice` and `leaveDevice`, and says when a history ends and which
  links become void.
- `openAvatar` makes the first history of an avatar that has none.
- For a deleted avatar, `deliver` answers `history-ended` with `avatar-deleted`, and
  [every other call](./avatars.md#constraints) answers `NOT_FOUND`. Its rows stay.

**Metrics:**

- Count each `wait`, `never` and ended history by reason.

## Tests

Make each of these a test against the real handlers, on a file or in [the simulator](./verify.md).

| Case                                | What must hold                     |
| ----------------------------------- | ---------------------------------- |
| A reveal is missing after good play | The entries before it land and pay |

**Write these before the code that needs them:**

- Two avatars of one account deliver at once, and can't spend the same time.
- After a restore, an empty request gets `resend` when the server lacks `afterID`.
- The `keys` service is down: links that need no new reveal land, and the others wait.
- With no limit, a month of play lands and pays.
- An entry with a `playedMs` of -5,000 is refused, and the account's time doesn't change.
- An entry for another of the account's avatars, or from an ended history, changes neither avatar.
- An app one number behind a new rules file delivers and is paid under its older version.
- A held avatar fills the account's room. The rest waits, and all of it pays after the hold ends.
- A server restored from a backup answers `resend`, takes the play again and pays it once.
- A server restored to before a takeover answers `history-unknown`, and then takes that history
  whole. When it lacks one avatar's history and has another's, both go on.
- A copy from before two publishes of content alone is restored, and a newer copy of `game.db` has
  both. Both versions come back with their own content, and play under each is paid.
- Each row of the two tables above.

## Decisions

- **The device writes the chain, and the server adds nothing to it.** Later play then never depends
  on something the device hasn't seen.

## Designer's calls and assumptions

- **Delivery runs no rules.** A false entry is caught when it is proved.
- **The day's limit is a value that the game is started with.** Offline it is null, and no rule asks
  which version it runs in.
- **An app that is too old for the newest rules can still send.** It plays on under the last version
  that it can load, until that one's days run out. Only a change to the calls themselves, or a wipe,
  shuts it out.
- **The server checks who sends play, in what order and how much, and never what a choice says.**
  `body` and `stated` stay plain JSON here, and [proving](./proving.md) works out what each one
  means.
- **A stage has 1,000 steps at most.** Enemies arrive about every 12 seconds, so 2 hours holds about
  600 arrivals.

## Accepted risks

- **The rows of void entries pile up until a wipe.** A row holds no contents once its entry is void,
  and the web service limits how many calls one address makes. An agent sees the file grow.
- **A restored database can still [lose play](./fight-to-pay.md#every-way-that-play-is-lost).** A
  device replaced since the backup can write again until the newer one signs in.

## Builder decides

- The indexes, column nullability, page sizes, and how the tables' rows are typed. Deleting an
  avatar deletes no row.
- The value of `askAgainMs` while play is unsettled, within 1 to 10 seconds, and of `retryAfterMs`.

## Out of scope

- [What a takeover and a sign-out do](./change-device.md).
- [How an avatar is made, named and deleted](./avatars.md), and which economy it joins.
- [How worn gear reaches the chain](./avatar-build.md).

## Open questions

None.
