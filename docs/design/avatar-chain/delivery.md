# Send play and prove it

The device sends an avatar's entries and steps in order, and the server stores them without running
a rule. A second process, the prover, later runs the same rules file over them and pays for what it
proves. Find the entry, the step and the hashes in the [overview](./README.md), the rules in
[the avatar's rules](./avatar-rules.md), and what the device does with each answer in
[the device's half](./device.md).

## Shape

```mermaid
flowchart LR
  D["device"] -->|"links in order"| P["play process"]
  P -->|"checks writer, order, facts, size, version, time"| S[("game tables")]
  S -->|"avatars that are due"| V["prover process"]
  V -->|"plays the entries"| F["rules file, in a thread"]
  V -->|"matches: settled state, drops, pay"| S
  V -->|"differs twice"| H["held: a person decides"]
  S -->|"news in each reply"| D
```

Both processes are in one service, `game`, which takes the place of the activity and replay
services. A slow replay then never delays a player.

## Contracts

### Delivering

```ts
// @vers/contract-game

await game.deliver({ avatarID, deviceID, historyID, afterID: '77ab…', links, plan: null });
// → { heldID: '9f2c…', planNumber: 3, news: { timeLeftMs: 84_000_000, … }, outcome: { kind: 'landed' } }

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
  // the last link that is stored. When a history has ended, it is the last link of this request that
  // was ever stored, so the device doesn't tell the player that a stored fight was lost
  readonly heldID: string | null;
  readonly planNumber: number; // of the plan that the server holds
  readonly news: News;
  readonly outcome:
    | { readonly kind: 'landed' }
    | { readonly kind: 'wait'; readonly reason: WaitReason; readonly retryAfterMs: number }
    | { readonly kind: 'never'; readonly fromID: string; readonly reason: NeverReason }
    // the server doesn't hold afterID; send again from after its own last link
    | { readonly kind: 'resend'; readonly tipID: string | null }
    | { readonly kind: 'history-ended'; readonly historyID: string; readonly reason: HistoryEnd };
}

// WaitReason: 'backlog-full', 'not-enough-time', 'server-catching-up', or 'version-not-known-yet' when
//   a restored database lacks the version's row
// NeverReason: 'fact-lost', 'malformed', 'version-expired', 'version-went-back', or 'stage-too-long'
//   when an entry claims over a day
type HistoryEnd = 'avatar-deleted' | 'rejected' | 'signed-out' | 'taken-over';

// every reply about an avatar carries it
interface News {
  readonly settledID: string | null; // the last entry that is proved and paid
  readonly newestGrantNumber: number; // 0 for none
  readonly versions: ReadonlyArray<RulesVersion>; // those that take new entries, the newest first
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
```

### Signing in and out, and opening an avatar

```ts
// @vers/contract-game

const { signInNumber } = await game.createSignInNumber(); // higher than any the account had before
await game.takeDevice({ deviceID, signInNumber }); // → { kind: 'taken' } | { kind: 'later-sign-in-won' }
await game.openAvatar({ avatarID, deviceID, unsentIDs });
await game.leaveDevice({ deviceID, signInNumber, keep: [{ avatarID, heldID }] });
// → { kind: 'left', kept: [{ avatarID, heldID }] }, the last link that stayed, which may be a later one
//   | { kind: 'later-sign-in-won' } | { kind: 'not-your-device' }

// what openAvatar answers, or { kind: 'not-your-device' }
interface OpenedAvatar {
  readonly kind: 'opened';
  readonly mode: AvatarCore['mode'];
  readonly rollID: string;
  readonly mapSeed: number;
  readonly historyID: string;
  readonly tipID: string | null; // the last link
  readonly tipEntryID: string | null; // the last entry
  readonly core: Json | null; // after that entry, proved or not; null before the first, and createCore then makes it
  readonly openStage: { readonly entryID: string; readonly steps: ReadonlyArray<Step> } | null;
  readonly storedIDs: ReadonlyArray<string>; // those of unsentIDs that were ever stored
  // each rejection that no device has confirmed
  readonly untold: ReadonlyArray<{ readonly historyID: string; readonly lost: LostPlay }>;
  readonly plan: Plan | null;
  readonly sinceLastLinkMs: number | null; // how long ago the last link landed
  readonly news: News;
}

type LostPlay = { readonly fights: number; readonly playedMs: number }; // stages closed, and their time
```

### What the device reads

```ts
// @vers/contract-game

await game.readRecords({ avatarID, tipID, afterID: null });
// → { kind: 'page', records: [{ key: { kind: 'node', id: '0_0' }, value }], nextID: null }
//   | { kind: 'moved' }, when tipID is no longer the last link
await game.revealNodes({ avatarID, nodeIDs }); // → the RevealedNode of each one the avatar may see
await game.readContent({ contentVersion }); // → ContentDocument
await game.readGrants({ avatarID, afterNumber: 0 }); // → 100 at most, in number order
await game.confirmTold({ avatarID, historyIDs }); // the device has saved a notice for each

interface Grant {
  readonly number: number; // counts up from 1 for each avatar
  readonly id: string; // drop:<avatarID>:<stageID>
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
  time_rate integer)                          -- 1; more only for a QA account, as today
chains (avatar_id PRIMARY KEY, account_id, roll_id, history_id,
  tip_id, tip_entry_id, open_entry_id, link_count bigint,
  settled_entry_id, settled_core jsonb, plan jsonb, grant_count integer,
  unsettled_entries integer, unsettled_bytes bigint,
  due_at timestamptz,                         -- null when there's nothing to prove
  lease_id, lease_until timestamptz, retry_count integer, held_since timestamptz)
histories (id PRIMARY KEY, avatar_id, started_at timestamptz,
  base jsonb,                                 -- a Stated, when a rejection changed the state
  end_reason, ended_at timestamptz, lost jsonb, told_at timestamptz)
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

`avatars` gains `play_path`, which is `activity` or `chain`. It is set when the avatar is made, and
never changes.

### The prover's thread

```ts
// the game service, on the threads that the versions design adds. One run covers entries of one version

await rulesThreads.run({ fileHash, call: 'foldEntries', input, deadlineMs: 30_000, onProved });
// → { kind: 'done', output: { kind: 'all-proved' } | { kind: 'mismatch', entryID, differences, proved } }
//   | { kind: 'stopped', reason: 'crashed' | 'deadline' | 'file-missing' }

// onProved gets one as each entry is proved, so a crash loses only the entry it was on
interface ProvedEntry {
  readonly entryID: string;
  readonly core: Json;
  readonly puts: Stated['puts'];
  readonly drops: ReadonlyArray<ItemRecord>; // what the close dropped, opened with openDrops
  readonly stageEnd: StageEnd | null; // a stage_ends row
}
```

The input holds the avatar's mode, `rollID` and map seed, the settled core, every node record, the
facts that the entries name, the content, the loot key, and the links without `stated`.

## Constraints

**Every call:**

- A call for an avatar that isn't the session's own is `NOT_FOUND`. So is one for an avatar on the
  other play path, on both the old handlers and the new.
- A call carries the app's number in the `x-vers-app` header. The server answers an older app with
  `APP_OUTDATED`, status 426, and a newer one with `SERVICE_UNAVAILABLE`. Neither loses play.
- Every write locks the `chains` rows it needs in order of avatar ID, and then the `writers` row. It
  reads the time left only after that lock. No lock is held during a replay.

**Delivery:**

- A request holds at most 500 links and 256 KiB, whichever comes first, and always at least one link
  when there is one to send.
- The server first compares `deviceID` and `historyID`, then skips the links it holds, then stores
  the rest in order. It stops at the first that can't land, and keeps those before it.
- An entry lands when it is intact, follows `tip_entry_id`, and names only facts whose hashes match.
  A close also needs an open entry. A step follows the last step of the open entry, or the entry
  itself, and its `atMs` never goes down.
- A missing reveal is made again when the settled clears allow that node. When they don't, the
  answer is `server-catching-up` while earlier play is unsettled, and `fact-lost` after that. A hash
  that differs is `fact-lost`.
- The versions design says [which versions take an entry](./rules-versions.md#constraints). While a
  person is checking an avatar, the days of a version replaced since then don't run out for it.
- Delivery never compares `stated` with the rules. Only the player's next device and a person read
  it.
- An avatar has at most 5,000 unsettled entries, and 32 MiB of them.

**Time:**

- Each account has one meter of simulated time. It fills as fast as real time passes, up to 24
  hours, and starts at one minute. An entry's `playedMs` is taken off as it lands. Steps cost
  nothing.
- Too little time is a `wait`, and never ends a stage or drops one.

**Who may write:**

- `takeDevice` gives each of the account's avatars a new random history, in one transaction. When
  the device already holds the account, the histories stay.
- Neither `takeDevice` nor `leaveDevice` does anything when its number is below the account's last.
- A takeover keeps every stored link, and the new history goes on from the last one.
- `leaveDevice` ends each history at the link in `keep`, or at a later one that has settled. Later
  links are void, and the device no longer holds the account.
- `openAvatar` refuses a device that doesn't hold the account. It makes the chain and first history
  of an avatar that has none.
- An avatar whose row in `avatars` is gone ends its history at the next call.

**Proving:**

1. The prover leases one avatar that is due, for 5 minutes, in a short transaction.
2. It reads up to 200 entries, with their steps and facts, in one snapshot.
3. It plays them in a thread with no transaction open. An entry matches when its `result`, its
   `playedMs`, its role and its facts are the rules' own. A close also needs each step of its stage
   to match in order, and `lastStepID` to name the last.
4. It writes what was proved in one transaction, whatever stopped the thread: core, records, opened
   drops, `stage_ends`, and the XP and level in today's `avatars` row. The write is dropped unless
   the lease, the history and the last settled entry are the ones it began from.
5. When an entry differs, it plays that entry once more. When it differs again, the avatar is held.
6. After a crash, a deadline or a missing file there is no verdict. It tries again after 1 minute,
   then doubles the wait up to an hour. The fifth failure in a row alerts an agent.

**A held avatar:**

- An agent hears of it first, and shows the owner. `bun run game:holds` lists held avatars and the
  paths that differ between the prover's state and `stated`.
- `bun run game:decide <avatar_id> retry` proves the entry again, and `reject` rejects it. The flag
  `--our-bug` marks the fault as vers's own. The prover carries the decision out.
- A rejection voids that entry and every later one, starts a new history, and leaves settled entries
  and grants alone. It drops the open stage with `dropOpenStage`, which charges what leaving costs
  unless the fault is vers's own.
- Links go on landing while an avatar is held. When the rejected entry is a start, the prover
  applies that start by the rules first and then drops it, so the start still counts. When the rules
  refuse it, nothing counts.

**Keeping:**

- The entries, `stage_ends`, revealed nodes and histories are never deleted, void ones included. A
  Trade avatar's state can be rebuilt from them. Steps move to today's archive once their close has
  settled.
- A revealed node never changes, even after its secret is replaced.

**Metrics:** count each `wait`, `never` and ended history by reason, and each retry. Gauge the
unsettled entries, the age of the oldest and the held avatars.

## What a cheat can try

| Cheat                                  | What stops it or shows it                                                                                          |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Claim a win, more XP or more drops     | The prover's result differs, and nothing after that entry is paid                                                  |
| Play faster than real time             | The account's meter, whatever the number of avatars                                                                |
| Play on two devices                    | One history lives at a time, so only one device's play lands                                                       |
| Hide a bad fight and try again         | The fight's seed comes from its place, so the same fight comes back                                                |
| Work out fights, then leave the losses | Allowed. `stage_ends` holds how and how soon each stage ended, so a detector can play the left fights to their end |

## Tests

Every case in this table passed on real IndexedDB and Postgres, in a small copy of this design. Make
each one a test against the real handlers, in the play simulator or on Postgres.

| Case                                                                       | What must hold                                                  |
| -------------------------------------------------------------------------- | --------------------------------------------------------------- |
| A reply is held, the tab closes, and another device takes over             | The fight pays once, and nothing lands from the old device      |
| A reveal is missing after good play                                        | The entries before it land and pay                              |
| A takeover meets a delivery on the same account                            | Both finish, with no deadlock                                   |
| A sign-out arrives after the same device signed in again                   | `later-sign-in-won`, and no play is void                        |
| A sign-out voids steps, and the same fight is played again                 | The steps land                                                  |
| A rejection meets a takeover, and the old device opens the avatar          | `not-your-device`                                               |
| Play is rejected while nobody is signed in                                 | The next `openAvatar` lists it, until a device confirms         |
| A paid fight's reply is lost, then the history ends                        | `heldID` or `storedIDs` names it                                |
| A takeover lands while the prover plays                                    | The settlement is dropped, and done again under the new history |
| Two provers hold one avatar, the first with a lease that ran out           | One pays                                                        |
| Random orders of taps, lost replies, closed tabs, takeovers and rejections | No fight pays twice, and no loss goes untold                    |

Remove the lease and the check of the last settled entry in one mutation test. Each covers for the
other, and with both gone a fight paid twice.

**No run has tested these rules. Write their tests before the code that needs them:**

- Two avatars of one account deliver at once, and can't spend the same time.
- Settling, rejecting and opening an avatar keep the lock order.
- `leaveDevice` names a later link that stayed, and answers `not-your-device` after a takeover.
- A server restored from a backup answers `resend`, takes the play again and pays it once.
- A rejected start still counts, and a rejection charges what leaving costs.
- An entry over 32 KiB, a full backlog and a `stated` that doesn't fit its `result` are refused.
- An entry with the right `result` and a false `playedMs` is held.
- A held avatar's play still lands after its version's days are up.
- The old handlers refuse a `chain` avatar, and the new ones refuse an `activity` avatar.

## Build steps

Steps 1 and 2, with the [device's](./device.md#build-steps) first, give the simulator a playable
game. They come fourth in the [overview's order](./README.md#the-designs).

1. **Take play.** Add the contract, the tables, `play_path`, the `game` service and its play
   process, with every call but `leaveDevice` and `confirmTold`. Only avatars made for tests get the
   `chain` path.
2. **Prove play.** Add the prover process, up to a held avatar and `game:holds`.
3. **End histories.** Add `leaveDevice`, `confirmTold`, `game:decide` and rejections. Run today's
   simulator scenarios and random orders against the new service.
4. **Recover.** Add the steps for the new tables to the database restore runbook: clear every lease,
   and put back each `rules_versions` row that the backup lacks, before the service starts.
5. **Give new avatars the `chain` path,** behind one setting, once the device's half is done. It
   reaches players, so it needs the owner's go-ahead.
6. **Delete the old path** once no avatar needs it: both old services, their contracts and tables,
   and the seed chain. It removes production data, so it needs the owner's go-ahead.

## Decisions

- **Whatever the server gives is a grant, and it counts only when the device accepts it.** Later
  play then never depends on something the device hasn't seen.
- **A cheat that can be detected may be allowed,** when stopping it would hurt honest players.
- **Until vers has players, a person decides on every mismatch.** An agent looks first.

## Designer's calls and assumptions

- **Delivery runs no rules.** A false entry is caught at proving instead of at the door. Turned
  down: checking builds on arrival, which today rebuilds the avatar in a second place.
- **The game service gives out sign-in numbers.** Turned down: the session service, which would then
  need to know about devices.
- **`openAvatar` sends no item records.** No rule reads one until gear, and a day's play can drop
  thousands.
- **Assumes** a day of play fits in the limits: 500 links, 5,000 entries, 32 MiB. Measure a day's
  auto-retry in step 2. If it doesn't fit, raise the limit.

## Accepted risks

- **Play made after a takeover, before the old device hears of it, is lost.** It reaches a player
  who used both devices. The new device warns first, and the old one says what was lost.
- **A sign-out can void a finished fight whose reply was lost.** The player is warned that play is
  unsent before they sign out.
- **A restored database forgets a history that began after the backup.** The device tells the player
  what was lost. A device replaced since the backup can write again until the newer one signs in.

## Builder decides

- The indexes, column nullability, and how the tables' rows are typed.
- How the two processes are started and scaled, and how one wakes the other. The prover also looks
  for due avatars once a minute, so a lost wake costs only a wait.
- The value of `askAgainMs` while play is unsettled, within 1 to 10 seconds.

## Out of scope

- Gear, crafts, selling and gifts. Each adds a kind of grant and uses an `accept` entry, which
  refuses a grant already accepted. A paid craft must reach the device before waiting drops do.
- The detector. It reads settled play, and can't change a result or hold an avatar.

## Open questions

Ask the owner each one when its part is built. All six are the owner's to settle.

- **May a person accept a result that differs?** Until then they can only retry or reject.
- **What does a held player meet when the backlog is full?** Until then links wait on the device,
  and play goes on until its day runs out.
- **Does a Trade craft wait for all unsettled play, or only what it touches?** No crafts until then.
- **Can a Self-Found avatar discover map offline?** Until then the settled clears decide each
  reveal.
- **Must loot be claimed in town?** Until then nothing claims it, and no item can be used.
- **What does a cheat's flag lead to?** Until then nothing raises one.
