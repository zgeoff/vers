# Game simulation

The client computes and records the gameplay of every activity a player plays, and the server
decides by replay whether to trust it. The client runs every real-time simulation as a pure function
of a fixed set of inputs and a seeded random stream, and writes each step to an append-only
checkpoint stream. The server never simulates on a player's request path, except in the activity
service's QA seeding procedure, which simulates up to 20 runs for a new QA account
([manual QA](../../runbooks/qa.md#run-a-pass)). The same inputs re-run to byte-identical results,
which lets a verifier check a stream it did not compute and lets a returning client rebuild
simulation state it no longer holds. [Replay verification](./replay-verification.md) owns the
verifier and settlement, the [seed chain](./seed-chain.md) owns where an activity's randomness comes
from, and [offline reconcile](./offline-reconcile.md) owns the delivery of offline progress on
reconnect. The [glossary](./glossary.md) defines the terms these docs share.

A checkpoint's path from the writer to settled progress:

```mermaid
flowchart LR
  W["writer worker<br>simulates, appends checkpoints"] -->|checkpoint batches| A["activity service<br>appends the stream, moves the appended head"]
  A -->|wake| Q["replay queue<br>claims one activity per avatar in play order"]
  Q --> V["verifier<br>replays the segment under its pinned sim version"]
  V -->|match| S["settlement<br>moves the verified head, pays XP and items"]
  V -->|reproducible divergence| R["rejection<br>rewinds the appended anchor"]
  V -->|cannot replay yet| P["parked or quarantined<br>waits for an operator or, if parked, the replay retention sweep"]
```

## Activities and encounters

Combat is how a world-map encounter resolves: each tick, the activity type's executor advances the
avatar and the current wave's enemies and dispatches their attack events. Encounter derivation is a
pure function of the node, the seed, and the content, and the idle engine runs only world-map
encounters.

## The deterministic core

Purity rests on these invariants:

- Every random draw comes from the seeded stream. No draw reads a system random source or a wall
  clock.
- Every enemy id derives from its position in the input. An enemy's id comes from its wave index and
  its slot in the wave, never from a minted random value.
- Combat events resolve into one total order. Events sort by event time. At an equal time the
  avatar's own events sort ahead of enemy events, and events that still tie sort by the sequence
  number the executor stamped when it scheduled them.
- Every stat and every simulation time that arithmetic derives is an integer or a fixed-point
  per-mille value. A content document and the replay wire express attack speed in attacks per
  second. The encounter roll and the replay provider each round that decimal to a per-mille integer
  as the value enters the simulation.

Arithmetic on those quantities uses addition, subtraction, multiplication, division, square root,
floor, round, minimum, maximum, and raising to a power whose exponent is written as an integer
literal. A lint rule scoped to the simulation packages checks exponents and bans selected math
operations.

One writer worker per browser profile runs the simulation on a fixed timestep
([worker lifecycle](./offline-reconcile.md#worker-lifecycle)). Every other tab is a viewer that
renders the writer's sim snapshot.

## Authoring an activity start

Apart from QA seeding, the client authors every activity input, and the server verifies it. To start
an activity, the client builds the activity start from the materials it cached at node reveal and
drops into the simulation without awaiting admission. The same local build covers a tap on a node, a
continuation (the next activity at the same scope after a terminal checkpoint), and an offline gap
caught up on reconnect. The client persists the start to the device's outbox before it installs it,
so a crash between building and installing loses nothing. The outbox also queues the activity's
checkpoints, and a durable submitter lands them whenever the server is next reachable.

The server admits a client-authored start by checking the simulation inputs against its own truth:

- It refuses a start whose sim version is unknown or expired
  ([sim-version registry](./replay-verification.md#sim-version-registry)).
- It derives the encounter node and its hashed stamps from its own content document.
- It re-authors the build snapshot, the avatar's level and XP pinned as a simulation input, from the
  avatar's progression ([building against unsettled XP](#building-against-unsettled-xp)), and
  rejects a start whose predicted snapshot differs.
- It recomputes the start hash from the server-derived encounter and stamps and requires the
  submitted hash to equal it. The match binds the start to the content version and encounter the
  server derives.
- It checks the submitted seed and start index against the seed chain's live appended anchor
  ([seed chain](./seed-chain.md#handing-an-activity-start-to-the-server)).

Admission checks no node reachability; replay adjudicates it, because an offline gap can
legitimately reach a neighbour whose opening clear is still unverified. One admission request can
carry a batch of continuations, so an offline gap the client simulated locally can take more than
one round trip.

## Building against unsettled XP

A new activity's build snapshot counts the unsettled XP of every activity this avatar has ended that
still waits for its verifier, except a held one, so a player who finishes one activity and starts
another builds against what they just earned. Identity is avatar-wide while chains are per scope, so
a snapshot draws from activities on other chains too. A held activity does not count: a parked or
quarantined activity may carry XP that never settles. Counting that XP would put it in this snapshot
and every later one. The verifier can check a held activity only after an operator releases it or
the replay sweep releases it from a parked state. XP is the only quantity a snapshot can include
before verification, because items mint only for proved segments.

The client predicts the snapshot as the previous activity's start snapshot plus that activity's own
XP, and the server folds the same rule from its own rows, leaving out a held activity. When the two
differ, such as after a hold, the server refuses the start as a build-snapshot mismatch
([handing an activity start to the server](./seed-chain.md#handing-an-activity-start-to-the-server)).
A worker with no record of the previous activity, on a fresh device or after the server closed it,
mints from the snapshot the server returns beside the avatar's latest activity. When the server
holds no activity for the avatar, as after an account reset, a refused start clears any record of a
previous activity that the outbox does not hold, so the next start folds from no previous activity.

## What replay pins

The admission handler pins replay inputs as columns of the activity's head row: the sim and content
versions, the key version ([game entropy](./game-entropy.md#version-pinning)), the build snapshot,
the encounter node, and the chain index the activity started from
([seed chain](./seed-chain.md#positions-on-the-chain)). The `Started` checkpoint, the activity's
first checkpoint, carries the start seed and no version. The activity's id is a client-assigned
label with no cryptographic role, which lets the client compute a whole fast-forward run with no
per-row round trip.

A node's encounter parameters freeze onto the head row at the content version the start pins, and
every continuation in the same request inherits them. They fold into the start hash, so a later
content change cannot alter an activity in flight. The client renders a level-up optimistically, and
the server applies it when it settles a verified segment.

## Checkpoint streams

Each activity is one append-only stream: one checkpoint row per step, keyed by the activity id and
the row's position in the stream. A single head row carries the stream's two cursors, its last
checkpoint hash, and the activity status. The appended head tracks how far the client has written;
the verified head tracks how far the verifier has trusted. After the verifier settles the last
checkpoint of an ended activity, its stream can move to object storage, leaving only its last
checkpoint beside the head row ([checkpoint retention](../../runbooks/checkpoint-archive.md)).

- Each checkpoint links the last. A checkpoint hashes a frozen set of fields that never gains,
  loses, or repurposes a member, and the set includes the previous checkpoint's hash. The chain
  position sits inside the hash, so replay reproduces every reward coordinate keyed on it, and the
  entropy-source tag makes a checkpoint's claimed provenance derivable from the stream alone.
- The hash links checkpoints and proves nothing about rewards. The stream carries rewards outside
  the hashed set, so only a replay validates a reward.
- An append is a guarded update of the head row. The append advances the appended head only if the
  head still holds its expected value. A stale head fails the append with a retryable conflict
  carrying the current head, and the client resends the tail. The server re-acknowledges a resend
  only if the activity is non-active and the batch links correctly and ends at the stored head and
  hash. The server debits time only after a guarded append, so a replayed tail never adds time.
- A batch carries at most a fixed number of checkpoints. The contract refuses a longer batch, and a
  live flush of a longer queue sends the remainder on the flush that follows the acknowledgement.
- Each activity has one writer. The head row stamps the session allowed to append, and a writer
  handover moves it to a new session. Writer ownership is per activity, never per account; the
  account's single verified session is a separate rule
  ([auth](../services/auth.md#session-lifecycle)). An append from any other session fails, so a
  displaced writer's in-flight submissions die rather than interleave. A terminal status rejects any
  later append.
- Every status change goes through one transition table in `@vers/db`. Each writer passes the
  statuses it moves a row from and the status it moves the row to, and the shared transition writer
  refuses a pair the table lacks. Parking a row records the status it left. Once the row's sim
  version is active again, the replay retention sweep returns the row to that status.

## The offline budget

A per-avatar simulated-time meter bounds offline progress, and the append path enforces it. The
meter refills at wall-clock rate since it was last banked, never past its cap. Every accepted
checkpoint batch debits its simulated-time delta: the last checkpoint's cumulative time minus the
head row's accounted time, never a sum of per-checkpoint times. Apart from an initial grant that
absorbs tick-boundary and network jitter, elapsed wall clock is the only credit source for a player
avatar, so no player avatar earns simulated time faster than real time. Live play self-funds,
because each flush banks the wall clock it consumed. A QA avatar's meter is the exception: it
refills at a multiple of wall clock ([QA debug hook](../../runbooks/qa.md#debug-hook)).

If a batch targets the current head and its time delta exceeds the accrued budget, the server
rejects the entire batch and moves the activity to the terminal `capped` state at that head. The
`ACTIVITY_CAPPED` error carries the head, and resuming requires a resync. The
[economy modes note](../../game-design/economy-modes.md) covers which rewards offline play can earn.
