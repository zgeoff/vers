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
  held --> unsettled: a person says retry
  held --> void: a person says reject
  unsettled --> void: an earlier entry is rejected, or a sign-out left it out
  settled --> [*]
  void --> [*]
```

An entry stays unsettled after a crash or a deadline, and the prover tries it again later. When one
entry is held, every later entry of that avatar waits.

## Contracts

### Playing entries in a thread

The threads are [the ones that the versions design adds](./rules-versions.md#the-servers-threads).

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
  readonly stageEnd: StageEnd | null; // a stage_ends row
}

// the prover works these out from proved, the entry's stored stated and its steps
interface Difference {
  readonly path: string; // 'core.xp', or 'steps.2.result'
  readonly proved: Json;
  readonly sent: Json;
}
```

### Deciding about a held avatar

```sh
bun holds list                              # each held avatar, the oldest hold first
bun holds list --version 8                  # those held on version 8 alone
bun holds retry --mismatch 41c9             # prove that entry again
bun holds retry --version 8                 # the same, for every avatar held on version 8
bun holds reject --mismatch 41c9 --our-bug  # reject that entry, and charge the player nothing
```

The CLI prints JSON, and a table with `--human`. Its exit codes are
[the workshop's](./workshop.md#the-commands).

```ts
// @vers/contract-holds. The CLI's flags, help and exit codes all come from it

const answer = await holds.list({ version: 8 });
// → { count: 3, holds: [{ mismatchID: '41c9', avatarID: 'avatar1', version: 8, othersOnVersion: 2,
//     differences: [{ path: 'core.xp', proved: 1200, sent: 1450 }], … }] }

interface Holds {
  readonly list: (input: ListInput) => ListAnswer;
  readonly retry: (input: RetryInput) => DecisionAnswer;
  readonly reject: (input: RejectInput) => DecisionAnswer;
}

interface ListInput {
  readonly version?: number; // a rules version. Every version by default
  readonly limit?: number; // 1 to 200, and 50 by default
}

type RetryInput = { readonly mismatch: string } | { readonly version: number };

interface RejectInput {
  readonly mismatch: string;
  readonly ourBug?: boolean; // the fault is vers's own, so the player pays nothing. False by default
}

interface ListAnswer {
  readonly count: number; // every hold that matches, those past the limit included
  readonly holds: ReadonlyArray<Hold>;
}

interface Hold {
  readonly mismatchID: string;
  readonly avatarID: string;
  readonly entryID: string;
  readonly entryKind: Entry['kind'];
  readonly version: number; // the rules version it was played under
  readonly othersOnVersion: number; // other avatars held on it now
  readonly differences: ReadonlyArray<Difference>;
  readonly heldSince: string; // ISO 8601, in UTC
  readonly waitingEntries: number; // later ones that wait behind it
  readonly decision: 'reject' | 'retry' | null; // one that the prover hasn't carried out yet
}

// written, for the prover to carry out within a minute
type DecisionAnswer = { readonly decided: ReadonlyArray<string> }; // the mismatches' IDs
```

| Refusal             | When                                                          | Data                                               |
| ------------------- | ------------------------------------------------------------- | -------------------------------------------------- |
| `MISMATCH_NOT_HELD` | The entry isn't held now, or no such mismatch exists          | The mismatches held now, up to 50, and their count |
| `VERSION_NOT_HELD`  | `retry --version` named a version with no hold left to decide | The versions that have one                         |
| `HOLD_DECIDED`      | The prover hasn't carried out an earlier decision on it yet   | That decision                                      |

## Constraints

**Proving one avatar:**

1. The prover leases one avatar that is due, for 5 minutes, in a short transaction.
2. It reads up to 200 entries, with their steps and facts, in one snapshot.
3. It plays them with no transaction open. An entry matches when its `result`, its `playedMs`, its
   role and its facts are the rules' own. A close also needs each step of its stage to match in
   order, and `lastStepID` to name the last.
4. It writes what was proved in one transaction, whatever stopped the thread: core, records, opened
   drops, `stage_ends`, and the XP and level in the `avatars` row. It deletes the settled stages'
   steps. The write is dropped unless the lease, the history and the last settled entry are the ones
   it began from.
5. When an entry differs, it plays that entry once more. When it differs again, the avatar is held.
6. After a crash, a deadline or a missing file there is no verdict. It tries again after 1 minute,
   then doubles the wait up to an hour.

- The deadline runs from the last entry proved, so it limits one stage and never a long backlog.
  After 2 minutes the prover stops the thread and settles what it has, so the lease never runs out
  under it.
- The steps of a stage that another start replaced aren't compared, because that stage pays nothing.
  `stage_ends` still records it.
- A close with no drops makes no grant.

**A held avatar:**

- An agent hears of it first. It runs `bun holds list`, and tells the owner what differs and whose
  fault it looks like.
- Say in the help of `list` how to judge that. Many avatars held on one version, with the same
  paths, point at vers. A single avatar whose `sent` is better than `proved` points at the player,
  and doesn't prove it.
- Describe each command as [the workshop does](./workshop.md#constraints), for an agent that has
  never seen vers. Say in the help of `retry` and `reject` that the owner has to approve.
- `list` uses the read-only 1Password item that the repo's scripts have, and needs no approval.
- `retry` and `reject` open an item of their own, for a database role that can write a decision on a
  mismatch, and nothing more. The owner makes both, in a vault that no service account can read, so
  each decision waits for the owner's tap.
- `retry` and `reject` write the decision, and the prover carries it out. Both the command and the
  prover refuse a mismatch whose entry isn't held now.
- `@vers/contract-holds` and `@vers/holds-cli` are `server-only`, and apart from
  [the workshop](./workshop.md#commands-that-stay-out). The CLI's procedures call
  `@vers/game-store`, in the CLI's own process. The root `holds` script runs it by its path.
- A rejection voids that entry and every later one, starts a new history, and leaves settled entries
  and grants alone. It drops the open stage with `dropOpenStage`, which charges what leaving costs
  unless the fault is vers's own.
- When the rejected entry is a start, the prover applies that start by the rules first and then
  drops it, so the start still counts. When the rules refuse it, nothing counts.
- The settled state after a rejection goes into the new history's `base`, in the same transaction.
- Links go on landing while an avatar is held, and a replaced version's days don't run out for that
  avatar. They start again when the hold ends, because links may still wait on the device.
  `goodForMs` counts from there too.

**Keeping:**

- The entries, `stage_ends`, revealed nodes and histories are never deleted, void ones included.
  They, the rules files and the content rebuild a Trade avatar's state, and any fight.

**Metrics and alerts:**

- Count each hold, by rules version, and each retry, by reason. Gauge the unsettled entries, the age
  of the oldest and the held avatars.
- Name `bun holds list` in each alert about a hold. Alert an agent on a held avatar, on a fifth
  failure in a row, and on 3 holds of one version within an hour, which points at a bad release.

## What a cheat can try

| Cheat                                  | What stops it or shows it                                                                                          |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Claim a win, more XP or more drops     | The prover's result differs, and nothing after that entry is paid                                                  |
| Play faster than real time             | The account's meter, whatever the number of avatars                                                                |
| Play on two devices                    | One history lives at a time, so only one device's play lands                                                       |
| Hide a bad fight and try again         | The fight's seed comes from its place, so the same fight comes back                                                |
| Work out fights, then leave the losses | Allowed. `stage_ends` holds how and how soon each stage ended, so a detector can play the left fights to their end |

## Tests

These two cases passed on real Postgres, in a small copy of this design. Make each one a test
against the real prover.

| Case                                                             | What must hold                                                  |
| ---------------------------------------------------------------- | --------------------------------------------------------------- |
| A takeover lands while the prover plays                          | The settlement is dropped, and done again under the new history |
| Two provers hold one avatar, the first with a lease that ran out | One pays                                                        |

Random orders of taps, lost replies, closed tabs, takeovers and rejections passed too. Run them in
the simulator, and check that no fight pays twice and no loss goes untold. Remove the lease and the
check of the last settled entry in one mutation test. Each covers for the other, and with both gone
a fight paid twice.

**No run has tested these rules. Write their tests before the code that needs them:**

- A rejected start still counts, and a rejection charges what leaving costs.
- An entry with the right `result` and a false `playedMs` is held.
- A held avatar's play still lands after its version's days are up, and so does play that waited on
  the device until the hold ended.
- A rejection of a mismatch that a sign-out has voided changes nothing.
- A retry by version releases every avatar held on it, and no other.
- Each refusal comes through the CLI with its exit code and its data. The role for decisions can't
  change anything else, and the read-only one can't decide.
- The longest stage that the content allows is proved within the deadline.

## Build steps

They follow the second step of [the delivery design](./delivery.md#build-steps). Add the functions
for leasing, settling, holding and rejecting to `@vers/game-store`.

1. **Prove and pay.** Add the prover process, its threads and settlement. With the device's first
   step, the simulator then plays a whole fight, and an agent drives it with
   [`bun verify`](./verify.md#the-commands).
2. **Hold.** Add the second run, the hold, `bun holds list`, `bun holds retry`, the metrics and the
   alerts. The owner makes the role and the 1Password item that a decision needs. An agent sees a
   held fight with `bun verify simulator read-player`.
3. **Reject.** Add rejections and `bun holds reject`, once delivery can end histories. The device's
   third step then runs today's scenarios against all of it.

## Decisions

- **Until vers has players, the owner decides on every mismatch.** An agent looks first.
- **Leaving a losing fight is allowed,** because a detector can see it. The first version stores
  what the detector needs.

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

- **A wrong hold stops an honest avatar's pay until a person decides.** The player sees that it is
  being checked, and plays on. A retry then pays everything that waited.

## Builder decides

- How the processes start and scale, and how one wakes the other. The prover also looks for due
  avatars and for decisions once a minute, so a lost wake costs only a wait.

## Out of scope

- The detector. It reads settled play, and can't change a result or hold an avatar.

## Open questions

Each is for the owner, when its part is built.

- **May a person accept a result that differs?** Until then they can only retry or reject.
- **What does a held player meet when the backlog is full?** Until then links wait on the device,
  and play goes on until its day runs out.
- **What does a cheat's flag lead to?** Until then nothing raises one.
