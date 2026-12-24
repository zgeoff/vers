# Prove play and pay for it

The prover is the `game` service's second process. It takes one avatar at a time, plays the entries
that [the play process stored](./delivery.md) with the rules file they were played under, and pays
for each one that [matches](#constraints). A slow replay never delays a player, because the two
processes share only the tables.

## Shape

```mermaid
stateDiagram-v2
  [*] --> unsettled: an entry lands
  unsettled --> settled: it matches, and the prover pays
  unsettled --> held: it differs twice
  held --> unsettled: an agent runs retry
  unsettled --> void: a sign-out left it out
  settled --> [*]
  void --> [*]
```

An entry stays unsettled after a crash or a deadline, and the prover tries it again later. When one
entry is held, every later entry of that avatar waits.

## Contracts

### Playing entries in a thread

The threads keep [the contract in the versions design](./rules-versions.md#the-servers-threads).

```ts
// the game service, on its threads. foldEntries is the service's own code
// in the thread. It calls the rules file's functions, so no rules file holds it

await rulesThreads.run({ fileHash, call: 'foldEntries', input, deadlineMs: 30_000, onProved });
// → { kind: 'done', output: { kind: 'all-proved' } | { kind: 'mismatch', entryID, proved } }
//   | { kind: 'stopped', reason: 'crashed' | 'deadline' | 'file-missing' }
// proved is the state, playedMs and step results that the rules gave

interface FoldInput {
  readonly mode: AvatarCore['mode'];
  readonly rollID: string;
  readonly mapSeed: number;
  readonly core: Json | null; // settled
  readonly records: Stated['puts']; // every node record
  readonly facts: ReadonlyArray<RevealedNode>; // those the entries name
  readonly content: ContentDocument;
  readonly lootKey: Uint8Array;
  readonly links: ReadonlyArray<Link>; // of one version, with no stated
}

// onProved gets one as each entry is proved, so a crash loses only the entry it was on
interface ProvedEntry {
  readonly entryID: string;
  readonly core: Json;
  readonly puts: Stated['puts'];
  readonly drops: ReadonlyArray<ItemRecord>; // what the close dropped, opened with openDrops
}

// the prover works these out from proved, the entry's stored stated and its steps
interface Difference {
  readonly path: string; // 'core.xp', or 'steps.2.result'
  readonly proved: Json;
  readonly sent: Json;
}
```

### Held avatars

An entry that differs is a bug in vers, because nobody plays yet but the owner and agents. The hold
stops that avatar's pay, keeps its play and tells an agent.

```sh
bun holds list                     # each held avatar, the oldest hold first
bun holds retry --avatar avatar1   # prove its play again, from the entry that differed
bun holds retry --version 8        # the same, for every avatar held on version 8
```

The CLI prints JSON, and a table with `--human`. Its exit codes are
[the workshop's](./workshop.md#the-commands).

```ts
// @vers/contract-holds. The CLI's flags, help and exit codes all come from it

const answer = await holds.list();
// → { holds: [{ avatarID: 'avatar1', version: 8, othersOnVersion: 2,
//     differences: [{ path: 'core.xp', proved: 1200, sent: 1450 }], … }] }

interface Holds {
  readonly list: () => { readonly holds: ReadonlyArray<Hold> };
  readonly retry: (input: RetryInput) => { readonly retried: ReadonlyArray<string> }; // avatar IDs
}

type RetryInput = { readonly avatar: string } | { readonly version: number };

interface Hold {
  readonly avatarID: string;
  readonly entryID: string;
  readonly entryKind: Entry['kind'];
  readonly version: number; // the rules version it was played under
  readonly othersOnVersion: number; // other avatars held on it now
  readonly differences: ReadonlyArray<Difference>;
  readonly heldSince: string; // ISO 8601, in UTC
  readonly waitingEntries: number; // later ones that wait behind it
}
```

`retry` refuses with `NOT_HELD` when the avatar isn't held, or nothing is held on that version. The
refusal lists the avatars and versions that are.

## Constraints

**Proving one avatar:**

1. The prover leases one avatar that is due, for 5 minutes, in a short transaction.
2. It reads up to 200 entries, with their steps and facts, in one snapshot.
3. It plays them with no transaction open. An entry matches when its `result`, its `playedMs`, its
   role and its facts are the rules' own. A close also needs each step of its stage to match in
   order, and `lastStepID` to name the last.
4. It writes what was proved in one transaction, whatever stopped the thread: core, records, opened
   drops, and the XP and level in the `avatars` row. It deletes the settled stages' steps. The write
   is dropped unless the lease, the history and the last settled entry are the ones it began from.
5. When an entry differs, it plays that entry once more. When it differs again, the avatar is held.
6. After a crash, a deadline or a missing file there is no verdict. It tries again after 1 minute,
   then doubles the wait up to an hour.

- The deadline runs from the last entry proved, so it limits one stage and never a long backlog.
  After 2 minutes the prover stops the thread and settles what it has, so the lease never runs out
  under it.
- The steps of a stage that another start replaced aren't compared, because that stage pays nothing.
- A close with no drops makes no grant.

**A held avatar:**

- An agent hears of it, finds the bug and fixes it. It then runs `bun holds retry`, and everything
  that waited is paid. Neither command needs approval, because a retry only runs the check again.
- A retry can't help when the bug is in a released rules file, or in what the device saved, because
  neither one changes. Reset a test avatar with `bun run qa:reset`. For any other account, fix the
  bug and [wipe](./README.md#wiping-saved-avatars).
- Describe each command as [the workshop does](./workshop.md#constraints), for an agent that has
  never seen vers. Say in the help of `list` that many avatars held on one version point at its
  rules file.
- `list` uses the read-only database address that the repo's scripts have. `retry` uses a second
  one, kept beside it, for a role that can end a hold and nothing more.
- `@vers/contract-holds` and `@vers/holds-cli` are `server-only`, and apart from
  [the workshop](./workshop.md#commands-that-stay-out). The CLI's procedures call
  `@vers/game-store`, in the CLI's own process. The root `holds` script runs it by its path.
- Links go on landing while an avatar is held, and a replaced version's days don't run out for that
  avatar. They start again when the hold ends, because links may still wait on the device.
  `goodForMs` counts from there too.

**Keeping:**

- The entries, revealed nodes and histories are kept until
  [a wipe](./README.md#wiping-saved-avatars), void ones included. They, the rules files and the
  content rebuild a Trade avatar's state, and any fight.

**Metrics and alerts:**

- Count each hold, by rules version, and each retry, by reason. Gauge the unsettled entries, the age
  of the oldest and the held avatars.
- Alert an agent on a held avatar and on a fifth failure in a row. In the alert for a hold, give the
  avatar, the version and what differs.

## Tests

These two cases passed on real Postgres, in a small copy of this design. Make each one a test
against the real prover.

| Case                                                             | What must hold                                                  |
| ---------------------------------------------------------------- | --------------------------------------------------------------- |
| A takeover lands while the prover plays                          | The settlement is dropped, and done again under the new history |
| Two provers hold one avatar, the first with a lease that ran out | One pays                                                        |

Random orders of taps, lost replies, closed tabs and takeovers passed too, and
[the blast](./verify.md#the-blast) runs them on the real code. Remove the lease and the check of the
last settled entry together there. Each covers for the other, and with both gone a fight paid twice.

**No run has tested these rules. Write their tests before the code that needs them:**

- An entry with the right `result` and a false `playedMs` is held.
- A held avatar's play still lands after its version's days are up, and so does play that waited on
  the device until the hold ended.
- A retry by version releases every avatar held on it, and no other.
- `retry` pays all that waited, once the fault is fixed. The role for it can't change anything else.
- The longest stage that the content allows is proved within the deadline.

## Build steps

They follow the second step of [the delivery design](./delivery.md#build-steps). Add the functions
for leasing, settling and holding to `@vers/game-store`.

1. **Prove, pay and hold.** Add the prover process, its threads and settlement, the second run, the
   hold, the metrics and the alerts. The threads load the rules file in the service's own binary.
   With the device's first step, the simulator then plays a whole fight, and an agent drives it with
   [`bun verify`](./verify.md#the-commands). The hold can't wait for the live game, where a mismatch
   would stop the owner's pay and tell nobody.
2. **Add `bun holds`,** on the live game.

## Decisions

- **A mismatch is a bug in vers until there are real players,** so nothing rejects play.
- **Leaving a losing fight is allowed,** because a detector can find it later in the entries.

## Designer's calls and assumptions

- **One service with two processes.** Turned down: two services, which would share every table.
- **A stage lasts 2 hours and 1,000,000 events at most, and the prover gives it 30 seconds.** The
  event limit bounds a replay. In [the engine's third step](./engine.md#build-steps), the builder
  plays the largest stage on Fly's smallest machine, and lowers the event limit if that takes over
  15 seconds with no burst left. Turned down: stages of up to a day that the prover stops and
  resumes, which needs a saved engine state.
- **No command plays a held fight again.** `fight explain` makes its own seed and plays the working
  copy's rules, and a released rules file reports no hits. `bun holds list` shows what differs, down
  to the step.
- **Records are rows of JSON, read through the rules.** A new system then needs no migration.

## Accepted risks

- **A bug in vers stops an avatar's pay until an agent fixes it.** The player sees that it is being
  checked, and plays on.

## Builder decides

- How the processes start and scale, and how one wakes the other. The prover also looks for due
  avatars once a minute, so a lost wake costs only a wait.

## Out of scope

- Rejecting a proven cheat, which comes with the first real players, along with the detector. The
  kept entries, histories and mismatches, and `buildStageInput` in every rules file, make both
  possible later.
