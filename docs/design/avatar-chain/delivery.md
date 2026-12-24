# Send play to the server

The device sends an avatar's entries and steps in order. The server checks who may write, the order,
the facts, the version and the time, and stores the entries and steps without running a rule. This
design holds the `game` service's contract and tables. The service takes the place of today's
activity and replay services. Its second process [proves the play and pays for it](./proving.md).

## Shape

```mermaid
flowchart LR
  D["device"] -->|"links in order"| P["play process"]
  P -->|"checks, in one transaction"| S[("game tables")]
  S -->|"unsettled entries"| V["prover process"]
  V -->|"settled state, drops, pay"| S
  S -->|"news in each reply"| D
```

**A normal delivery.** The device knows that link 10 is stored, and has played a fight:

1. It sends links 11 to 14 after link 10: the start, two steps and the close.
2. The server locks the avatar, sees that link 10 is its last, checks each link and stores all four.
   It takes 60 seconds of play off the account's time.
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
// @vers/contract-game

await game.deliver({ avatarID, deviceID, historyID, afterID: '77ab…', links, plan: null });
// → { lastStoredID: '9f2c…', planNumber: 3, news, outcome: { kind: 'landed' } }

type Link =
  | { readonly kind: 'entry'; readonly entry: Entry }
  | { readonly kind: 'step'; readonly step: Step };

interface DeliverInput {
  readonly avatarID: string;
  readonly deviceID: string;
  readonly historyID: string;
  readonly afterID: string | null; // the last link this device knows is stored; null before the first
  readonly links: ReadonlyArray<Link>; // in the order they were made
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
type HistoryEnd = 'avatar-deleted' | 'rejected' | 'signed-out' | 'taken-over';

// deliver and openAvatar carry it
interface News {
  readonly settledID: string | null; // the last entry that is proved and paid
  readonly newestGrantNumber: number; // 0 for none
  // those that take new entries, the newest first. The live one's goodForMs is the full window
  readonly versions: ReadonlyArray<RulesVersion>;
  readonly timeLeftMs: number; // simulated time that the account could deliver now
  readonly isHeld: boolean; // a person is checking this avatar
  readonly askAgainMs: number | null; // null when nothing here can change without the device
}

// the device alone acts on it. The server keeps it for the player's next device
interface Plan {
  readonly number: number; // counts up by one for each change
  readonly repeats: OpenStageTap['run'] | null; // what to start next; null once the player stops
  readonly afterDefeat: 'retry' | 'stop';
}

const APP_NUMBER = 1; // raised with each breaking change to this contract or to the rules file's
const MAX_STAGE_MS = 7_200_000;
const MAX_STAGE_STEPS = 1_000;
```

### Signing in and out, and opening an avatar

```ts
// @vers/contract-game

const { signInNumber } = await game.createSignInNumber(); // higher than any the account had before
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
  readonly mode: AvatarCore['mode'];
  readonly rollID: string;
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
  // each rejection that no device has confirmed
  readonly untold: ReadonlyArray<{ readonly historyID: string; readonly lost: LostPlay }>;
  readonly plan: Plan | null;
  readonly sinceLastLinkMs: number | null; // how long ago the last link landed
  readonly news: News;
}

// the stages whose close is lost, and an open one whose start is. playedMs is their time so far
type LostPlay = { readonly fights: number; readonly playedMs: number };
```

### What the device reads

```ts
// @vers/contract-game

await game.readRecords({ avatarID, lastStoredID, afterID: null }); // node records alone
// as they are after lastStoredID: the settled ones, with each unsettled entry's puts laid over them
// → { kind: 'page', records: [{ key: { kind: 'node', id: '0_0' }, value }], nextID: null }
//   | { kind: 'moved' }, when lastStoredID is no longer the last link
await game.revealNodes({ avatarID, nodeIDs }); // → the RevealedNode of each one the avatar may see
await game.readContent({ contentVersion }); // → ContentDocument
await game.readGrants({ avatarID, afterNumber: 0 }); // → 100 at most, in number order
await game.confirmTold({ avatarID, historyIDs }); // the device has saved a notice for each

interface Grant {
  readonly number: number; // counts up from 1 for each avatar
  readonly id: string;
  readonly kind: 'drop';
  readonly items: ReadonlyArray<ItemRecord>; // opened
}
```

### The tables

```sql
-- schema game. Only @vers/game-store opens it. IDs are text
writers (account_id PRIMARY KEY, device_id, sign_in_number integer, -- the device that may write
  issued_number integer,                      -- the last sign-in number given out
  time_left_ms bigint, time_left_at timestamptz,
  time_rate integer)                          -- 1; 20 for a QA account, as today
chains (avatar_id PRIMARY KEY, account_id, roll_id, history_id,
  tip_id, tip_entry_id, open_entry_id, link_count bigint,
  settled_entry_id, settled_core jsonb, plan jsonb, grant_count integer,
  unsettled_entries integer, unsettled_bytes bigint,
  last_link_at timestamptz,
  due_at timestamptz,                         -- null when there's nothing to prove
  lease_id, lease_until timestamptz, retry_count integer,
  held_since timestamptz, hold_ended_at timestamptz) -- held_since is null when not held. The end stays
histories (id PRIMARY KEY, avatar_id, started_at timestamptz,
  base jsonb,                                 -- a Stated, when a rejection changed the state
  end_reason, ended_at timestamptz,           -- a HistoryEnd
  lost jsonb, told_at timestamptz)            -- a LostPlay, for a rejection
entries (id PRIMARY KEY, avatar_id, history_id, position bigint, session_id,
  entry jsonb, stated jsonb,                  -- entry leaves stated out. stated is null once settled
  server_at timestamptz, void_at timestamptz)
steps (history_id, id, PRIMARY KEY (history_id, id), -- a new history can hold the same step IDs
  open_entry_id, position bigint, at_ms bigint, result, void_at timestamptz)
records (avatar_id, kind, id, PRIMARY KEY (avatar_id, kind, id), value jsonb) -- settled ones
grants (avatar_id, number integer, PRIMARY KEY (avatar_id, number), id UNIQUE, kind, items jsonb)
revealed_nodes (avatar_id, node_id, PRIMARY KEY (avatar_id, node_id), seed, contents_roll bigint)
stage_ends (open_entry_id PRIMARY KEY, end_entry_id, avatar_id, version integer, place jsonb,
  how,                                        -- won | defeated | left | started-over | rejected
  ended_at_ms bigint,                         -- null when no close claimed a time
  last_step_at_ms bigint)
mismatches (id PRIMARY KEY, avatar_id, entry_id, differences jsonb, proved jsonb,
  found_at timestamptz, decision, is_our_bug boolean, decided_at timestamptz)
```

## Taking a request

`deliver` checks these in order, and answers with the first that applies:

| Check                                                                                                  | Answer                            |
| ------------------------------------------------------------------------------------------------------ | --------------------------------- |
| The app's number, in the `x-vers-app` header, is lower than the server's, or missing                   | `APP_OUTDATED`, status 426        |
| It is higher                                                                                           | `SERVICE_UNAVAILABLE`             |
| The session's account never had this avatar                                                            | `NOT_FOUND`                       |
| The avatar's row in `avatars` is gone                                                                  | `history-ended`, `avatar-deleted` |
| The account has no `writers` row, or the history was never stored                                      | `history-unknown`                 |
| The history has ended                                                                                  | `history-ended`, with its reason  |
| Another device holds the account                                                                       | `history-ended`, `taken-over`     |
| The request has no links, and the server holds `afterID`                                               | `landed`                          |
| The server already stored the request's last link                                                      | `landed`                          |
| Anything else that doesn't go on from the server's last link, such as an empty request after a restore | `resend`                          |

It then lands the links after the last one it stored, one by one. It stops at the first that can't
land, and keeps those before it:

| Check on one link                                                                                                                                                                                                                                              | Answer                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| It isn't intact, or is over 32 KiB. An entry whose `previousID` isn't `tip_entry_id`. For an avatar's first entry, it must be the history's ID. A close with no open entry. A step that doesn't follow `tip_id`, or whose `atMs` is lower than the last step's | `never`, `malformed`            |
| Its version has no row, as after a restore                                                                                                                                                                                                                     | `wait`, `version-not-known-yet` |
| Its version is below the last entry's                                                                                                                                                                                                                          | `never`, `version-went-back`    |
| [Its version takes no such entry any more](./rules-versions.md#constraints)                                                                                                                                                                                    | `never`, `version-expired`      |
| The stage has over 1,000 steps, or the entry claims over 2 hours                                                                                                                                                                                               | `never`, `stage-too-long`       |
| A fact is missing, or its hash differs, while earlier play is unsettled                                                                                                                                                                                        | `wait`, `server-catching-up`    |
| The same, with everything earlier settled                                                                                                                                                                                                                      | `never`, `fact-lost`            |
| The avatar has 5,000 unsettled entries, or 32 MiB of them                                                                                                                                                                                                      | `wait`, `backlog-full`          |
| The account has less time left than the entry's `playedMs`                                                                                                                                                                                                     | `wait`, `not-enough-time`       |

`fromID` is the first link refused. A link that a sign-out voided doesn't count as stored. One that
a rejection voided does, because the rejection's own notice counts it. A plan is stored when its
number is higher than the stored one, whether or not the links land. The limits of 5,000 entries and
32 MiB are for the whole backlog. A request holds at most 500 links and 256 KiB of canonical JSON.

## Constraints

**Locks:**

- Every write locks the `chains` rows it needs in order of avatar ID, then the `writers` row, then
  the `avatars` row. It reads the time left only after its lock on `writers`.
- No lock is held during a replay, or during a call to another service.

**Facts and steps:**

- `revealNodes` gives a node when the settled clears allow it, by today's rule. Delivery makes a
  missing reveal again by the same rule. A revealed node never changes, even after its secret is
  replaced.
- The server stores the steps of an open stage so that the player's next device carries on from
  them, and so that a fight that differs shows at which wave. They are deleted once the stage
  settles, because a replay makes them again. The entries are enough to say what was stored: they
  are kept for good, a stored close stands for every step before it, and lost play is counted in
  entries.
- `isCleared` stays in every shape of a node's record, because `revealNodes` reads it without the
  rules.
- The content check refuses an activity whose `maximumMs` is over 2 hours, or that can have over 999
  waves.

**Time:**

- Each account has one meter of simulated time. It fills as fast as real time passes, up to 24
  hours, and starts at one minute. An entry's `playedMs` is taken off as it lands. Steps cost
  nothing. `takeDevice` sets the rate to 20 when one of the account's avatars is a QA one, and 1
  otherwise.
- Play that is voided gives no time back.

**Who may write:**

- `takeDevice` gives each of the account's avatars a new random history, in one transaction. It
  keeps every stored link, and each new history goes on from the last one. A history that the device
  names goes on instead of a new one in two cases:
  - it is still the avatar's live one;
  - the server never stored it, as after a restore, and `afterID` is the avatar's last link. The
    server makes the chain if there's none.
- `takeDevice` works when its number is above the last one that took the account, or is that number
  and the same device still holds it. Otherwise it answers `later-sign-in-won`. A number that was
  never given out is bad input.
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
- `openAvatar` makes the chain and first history of an avatar that has none.
- Every other call for a deleted avatar answers `NOT_FOUND`. The `game` rows stay.

**Metrics:**

- Count each `wait`, `never` and ended history by reason.

## Tests

Every case in this table passed on real IndexedDB and Postgres, in a small copy of this design. Make
each one a test against the real handlers, in the play simulator or on Postgres.

| Case                                                              | What must hold                                             |
| ----------------------------------------------------------------- | ---------------------------------------------------------- |
| A reply is held, the tab closes, and another device takes over    | The fight pays once, and nothing lands from the old device |
| A reveal is missing after good play                               | The entries before it land and pay                         |
| A takeover meets a delivery on the same account                   | Both finish, with no deadlock                              |
| A sign-out arrives after the same device signed in again          | `later-sign-in-won`, and no play is void                   |
| A sign-out voids steps, and the same fight is played again        | The steps land                                             |
| A rejection meets a takeover, and the old device opens the avatar | `not-your-device`                                          |
| Play is rejected while nobody is signed in                        | The next `openAvatar` lists it, until a device confirms    |
| A paid fight's reply is lost, then the history ends               | `lastStoredID` or `storedIDs` names it                     |

**No run has tested these rules. Write their tests before the code that needs them:**

- Two avatars of one account deliver at once, and can't spend the same time.
- A late copy of `takeDevice` arrives after that device left, and changes nothing.
- After a restore, an empty request gets `resend` when the server lacks `afterID`.
- A laptop's open entry and steps land, and the reply is lost. A phone then closes that fight, and
  it settles. The laptop learns that its open entry was stored, and counts none of it as lost.
- Settling, rejecting and opening an avatar keep the lock order.
- `leaveDevice` gives each of its answers, and `left` names a later entry that stayed.
- A server restored from a backup answers `resend`, takes the play again and pays it once.
- A server restored to before a takeover answers `history-unknown`, and then takes that history
  whole. When it lacks one avatar's history and has another's, both go on.
- Each row of the two tables above.

## Build steps

1. **Try the risky parts.** Write throwaway code for the time meter and the lock order, on real
   Postgres and a simulated clock. Run two avatars delivering at once, with takeovers, sign-outs,
   settlements and rejections in random orders, and the
   [device's worked example](./device.md#time-by-example). On real IndexedDB, try
   [which write owns which field](./device-store.md#which-write-owns-which-field), with replies,
   links and clock changes for two avatars in random orders. Correct these docs from what it finds.
   The tables are settled only then.
2. **Take play.** Add the contract, the tables, `@vers/game-store`, and the `game` service with its
   play process and every call but `leaveDevice` and `confirmTold`. Test what is stored and voided,
   and leave what is paid to the prover's steps. Only tests and the simulator call it, and an agent
   drives it once [the device's first step](./device.md#build-steps) lands.
3. **End histories.** Add those two calls, and test the handlers directly.
4. **Recover.** Add these to the database restore runbook, before the service starts: clear every
   lease, copy in each `content_versions` row that the backup lacks, and replace the whole
   `rules_versions` table, so that one version is live. Take both from the database as it was before
   the restore, which the runbook keeps.

## Decisions

- **Whatever the server gives is a grant, and it counts only when the device accepts it.** Later
  play then never depends on something the device hasn't seen.
- **A cheat that can be detected may be allowed,** when stopping it would hurt honest players.

## Designer's calls and assumptions

- **Delivery runs no rules.** A false entry is caught at proving instead of at the door. Turned
  down: checking builds on arrival, which today rebuilds the avatar in a second place.
- **The game service gives out sign-in numbers.** Turned down: the session service, which would then
  need to know about devices.
- **The server takes one app number.** An older app keeps its play and updates. Turned down: support
  for older apps, which keeps old shapes alive.
- **`openAvatar` sends no item records.** No rule reads one until gear, and a day's play can drop
  thousands. The server stores them all.
- **A stage has 1,000 steps at most.** Today's waves take about 12 seconds each, so 2 hours holds
  about 600.
- **The backlog holds two days of wins.** Today's engine wins about 1,200 fights in a day, which is
  2,400 entries. A day of quick defeats can be ten times that, and lands in parts as the prover
  settles.
- **Assumes** those entries fit in 32 MiB. Measure a day's auto-retry in step 2, and raise the limit
  if they don't.

## Accepted risks

- **Play made after a takeover, before the old device hears of it, is lost.** It reaches a player
  who used both devices. The new device warns first, and the old one says what was lost.
- **A sign-out can void a finished fight whose reply was lost.** The player is warned that play is
  unsent before they sign out.
- **A restored database can still lose play,** when the device no longer keeps the links it lacks.
  The device tells the player. A device replaced since the backup can write again until the newer
  one signs in.

## Builder decides

- The indexes, column nullability, page sizes, and how the tables' rows are typed. No `game` table
  cascades from `avatars` or `users`.
- The value of `askAgainMs` while play is unsettled, within 1 to 10 seconds, and of `retryAfterMs`.

## Out of scope

- Gear, crafts, selling and gifts. Each adds a kind of grant and uses an `accept` entry, which
  refuses a grant already accepted. A paid craft must reach the device before waiting drops do.

## Open questions

Each is for the owner, when its part is built.

- **Does a Trade craft wait for all unsettled play, or only what it touches?** No crafts until then.
- **Can a Self-Found avatar discover map offline?** Until then the settled clears decide each
  reveal.
- **Must loot be claimed in town?** Until then nothing claims it, and no item can be used.
