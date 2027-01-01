# Prove play and pay for it

The game service pays for a fight only once the replay service has played it again. It sends the
replay service one entry at a time, in the order that [the device made them](./delivery.md), and
settles each one that [matches](#constraints).
[The architecture](./architecture.md#one-owner-for-each-avatar) shows the transaction that pays.
Read here what goes into it, and what happens when a fight doesn't match.

## Shape

```mermaid
stateDiagram-v2
  [*] --> unsettled: an entry lands
  unsettled --> settled: it matches, and the game pays
  unsettled --> held: it differs twice
  held --> unsettled: an agent runs retry
  unsettled --> void: a sign-out left it out
  settled --> [*]
  void --> [*]
```

An entry stays unsettled after a crash or a deadline, and the game tries it again later. When one
entry is held, every later entry of that avatar waits.

## Contracts

### Playing one entry again

The game reaches the replay service through [the `Replay` port](./service-calls.md). These are the
types that the port passes:

```ts
// modules/play

// the avatar as its last settled entry left it. A proof gives the next one
interface SettledState {
  readonly entryID: string | null; // null before the first
  readonly avatarID: AvatarID;
  readonly mapSeed: number;
  readonly core: Json | null; // null before the first entry, when createCore makes it
  readonly records: Stated['puts']; // every node record. Only the rules know which ones an entry reads
  readonly xp: number;
  readonly level: number; // from the rules file's pickLevel, because the game runs no rules
}

interface PlayedEntry extends Entry {
  readonly steps: ReadonlyArray<Step>; // of the stage that it closes, in order
  readonly nodes: ReadonlyArray<RevealedNode>; // those that its facts name
  readonly content: ContentDocument; // that its version names
}

interface Difference {
  readonly path: string; // 'core.xp', or 'steps.2.result'
  readonly proved: Json;
  readonly sent: Json;
}
```

### Held avatars

An entry that differs is a bug in vers, because vers has no other players yet. The hold stops that
avatar's pay, keeps its play and tells an agent.

```sh
bun holds list                      # each held avatar, the oldest hold first
bun holds retry --avatar avatar1    # play its entry again, from the one that differed
bun holds retry --rules-version 8   # the same, for every avatar held on version 8
```

The commands are in `apps/operator-cli`. They print JSON, and a table with `--human`. They use
[the workshop's exit codes](./workshop.md#the-commands).

```ts
// libs/game-contract, for an operator's token alone. The CLI's flags, help and exit codes come from
// its operatorContract

const answer = await holds.list();
// → { holds: [{ avatarID: 'avatar1', version: 8, othersOnVersion: 2,
//     differences: [{ path: 'core.xp', proved: 1200, sent: 1450 }], … }] }

interface Holds {
  readonly list: () => Promise<{ readonly holds: ReadonlyArray<HeldAvatar> }>;
  readonly retry: (input: RetryInput) => Promise<{ readonly retried: ReadonlyArray<AvatarID> }>;
}

type RetryInput = { readonly avatar: AvatarID } | { readonly rulesVersion: number };

interface HeldAvatar {
  readonly avatarID: AvatarID;
  readonly entryID: string;
  readonly entryKind: Entry['kind'];
  readonly version: number; // the rules version it was played under
  readonly othersOnVersion: number; // other avatars held on it now
  readonly differences: ReadonlyArray<Difference>;
  readonly heldSinceMs: number;
  readonly waitingEntries: number; // later ones that wait behind it
}
```

`retry` refuses with `NOT_HELD` when the avatar isn't held, or nothing is held on that version. The
refusal lists the avatars and versions that are.

### The cheat detector

One command ranks avatars by the fights that they abandon, such as a player who leaves each losing
one. It reads the history afterwards, and nothing in the game knows that it exists.

```sh
bun fights rank-leavers   # each avatar's share of abandoned fights, the highest first
```

```ts
// libs/game-contract, beside holds and for the same callers
const page = await fights.list({ afterID: null }); // the settled fights of every avatar, by page
// → { fights: [{ entryID, avatarID, end: 'ended' | 'left' | 'replaced' }], nextID: null }
```

- `replaced` means that another start took the fight's place. `left` and `replaced` both count as
  abandoned.
- The command prints the share across all avatars beside each one's. It leaves out an avatar with
  under 50 fights, and says how many it left out. One pure function in `apps/operator-cli` counts.
- It gives no verdict, and has no call that holds pay or changes a save. A high share is a reason to
  look, because an honest player may leave often.

## Constraints

**When the game settles:**

- The game starts on an avatar when an entry lands, when a hold ends, and when the service starts,
  for each avatar with an unsettled entry and no hold. It goes on until nothing is unsettled.
- It plays one entry of an avatar at a time, and entries of different avatars side by side.
- [The services design](./services.md) says how passes share the replay service, and how long the
  game waits when the replay service is busy or doesn't answer.
- After `stopped`, the game tries again after 1 minute, then doubles the wait up to an hour. A
  restart tries again at once.

**What matches:**

- An entry matches when its `result`, its `playedMs`, its role and its facts are the rules' own. A
  close must have each step of its stage match in order, and `lastStepID` must name the last.
- When the rules refuse an entry, it differs. The one difference has the path `refused`, the rules'
  reason as `proved`, and null as `sent`.
- The steps of a stage that another start replaced aren't compared, because that stage pays nothing.
- The replay service plays an entry that differs once more, in a new thread, and answers `differs`
  only when the second run differs too.
- Each run has 15 seconds, so both fit in the 30 seconds that one call has. When a run takes longer,
  the replay service stops its thread and answers `stopped`.
- Offline, the replay adapter compares nothing. It takes the entry's `stated` as true, and rolls the
  drops with the stage key that the game hands it, made from the save's root. The entry's
  `stated.pay` holds the enemies that may drop something, the marks and the figures.

**What one settlement writes, in one transaction:**

- The game writes nothing and answers `moved` when the last settled entry has moved, or a sign-out
  has voided the entry while the replay service played it. A takeover voids nothing, so an entry
  that was stored before a takeover is paid in the same pass.
- It writes the core, the entry's node records, the avatar's XP and level, and the entry as settled.
  It drops the entry's `stated`, and the steps of the stage that it closed.
- A close mints its items and its counts in one [ledger](./ledger.md) batch, whose key is the
  entry's ID. The batch may hold nothing. A drop whose mark the avatar no longer has
  [is left out](./drops.md#constraints), and the rest is paid.
- When the ledger answers anything but `done`, nothing is written. Only a bug can cause that, so the
  game reports the fault and tries again as after `stopped`.
- A close adds one report, and no other entry does. [The reports design](./reports.md#constraints)
  says what time it carries.

**A held avatar:**

- An agent hears of it, finds the bug and fixes it. It then runs `bun holds retry`, and everything
  that waited is paid. Neither command needs approval, because a retry only runs the check again.
- A retry can't help when the bug is in a released rules file, or in what the device saved, because
  neither one changes. Reset a test avatar with `bun run qa:reset`. For any other account, fix the
  bug and [wipe](./switch.md#wiping-saved-avatars).
- Describe each command as [the workshop does](./workshop.md#constraints), for an agent that has
  never seen vers. Say in the help of `list` that many avatars held on one version point at its
  rules file.
- The game answers `list` and `retry` on its services' port, to an operator's token alone.
- Links go on landing while an avatar is held, up to the account's
  [limit on unpaid play](./delivery.md#constraints). A replaced version's days don't run out for
  that avatar. They start again when the hold ends, because links may still wait on the device.
  `goodForMs` counts from there too.

**Keeping:**

- The entries, revealed nodes and histories are kept until
  [a wipe](./switch.md#wiping-saved-avatars). A void entry keeps its row and not its contents. What
  remains, with the rules files and the content, is enough to rebuild an avatar's core and any
  fight.

- Playing stages again under other start numbers would find a changed device that works out each
  fight first and starts only the good ones. It would need both entries of each stage, the revealed
  nodes, and each version's file and content, and all of them are kept.

**Metrics and alerts:**

- Count each hold by rules version, and each retry by reason. Gauge the unsettled entries, the age
  of the oldest and the held avatars.
- Alert an agent on a held avatar, and on a fifth failure in a row for one avatar. In the alert for
  a hold, give the avatar, the version and what differs.

## Tests

[The blast](./verify.md) runs random orders of taps, lost replies, closed tabs and takeovers on the
real code. Write these before the code that needs them:

- An entry is delivered twice, and the game is killed at each point of a settlement. The fight pays
  once.
- A takeover lands while the replay service plays. The stored entry pays once, in that pass or the
  next.
- A sign-out voids an entry while the replay service plays it. Nothing is paid.
- A sign-out voids the entry that is held. The hold ends, and the avatar's next play pays.
- Two settlements of one entry reach the owner. The second finds that the settled entry moved. Take
  that check out, and this test fails.
- An entry with the right `result` and a false `playedMs` is held.
- An entry that differs in the first run alone is paid.
- While one stage is held, a later one isn't paid. After the retry, both pay in the order they were
  played.
- A held avatar's play still lands after its version's days are up, and so does play that waited on
  the device until the hold ended.
- A retry by version releases every avatar held on it, and no other.
- A fight lands, the player takes a quest, and then the fight settles. The quest doesn't count it.
- The longest stage that the content allows is proved within 15 seconds.
- In [the simulator](./verify.md), one player leaves each losing fight and the others play straight.
  That player comes first in `rank-leavers`.
- The offline replay adapter and the real service give the same proof for each entry that the rules
  accept in the [shared chains](./rules-versions.md#the-shared-chains).

## Decisions

- **A mismatch is a bug in vers until there are real players,** so nothing rejects play.
- **A way to cheat is allowed when the history can show it,** such as leaving each losing fight.

## Designer's calls and assumptions

- **The replay service does the second run.** The game then settles or holds on one answer.
- **Each replay run gets 15 seconds for up to two hours of stage time.** The
  [Fly benchmarks](./engine.md#fight-times-on-fly) support both stage limits of 1,000,000 queue
  entries and 10,000,000 effect calls. If either benchmark median exceeds seven seconds, lower the
  limit it reached.
- **The game sends every node record with every entry.** Only a rules file knows which ones an entry
  reads, and the game never runs one. A record is under 100 bytes, so 1,000 nodes add under 100 KB.
- **The workshop can't play a held fight.** `fight explain` makes its own seed and plays the working
  copy's rules. `bun holds list` shows what differs, down to the step.

## Accepted risks

- **A bug in vers stops an avatar's pay until an agent fixes it.** The player sees that it is being
  checked, and plays on.
- **While the replay service is down, nobody online is paid for a fight.** Play goes on, and pays
  when it is back.
- **A fight played before a quest was taken can count for it,** when a changed device delivers it
  afterwards with a false time. The fight was real, and it counts once.
- **The detector misses a player who starts only good fights, and can rank an honest one high.** A
  person or an agent reads the list, and it changes nothing.

## Builder decides

- Whether the game's adapter leaves out a rules file or content that the replay service already has.
  A day of play is thousands of calls, and nearly all use the same ones.

## Out of scope

- A detector that plays stages again, and acting on what a detector finds.
