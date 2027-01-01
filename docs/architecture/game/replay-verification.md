# Replay verification

A queue-fed verifier replays each submitted segment under the sim version its activity's head row
pins, compares the result against the stream, and settles what it proved. A sim-version registry
keeps each engine build replayable for a retention window after a newer build ships. See
[Game simulation](./game-simulation.md) for the client side: the deterministic core, the inputs a
start pins, and the checkpoint stream the verifier reads. See
[Offline reconcile](./offline-reconcile.md#settlement-in-order) for the order the verifier takes one
avatar's activities in, and the [seed chain](./seed-chain.md) for the anchors a settlement or a
rejection moves.

## Replay

The verifier caches ongoing in-process streams at the checkpoint it last verified, and a later batch
replays forward from that checkpoint. A stream the verifier does not hold replays from its `Started`
checkpoint under the sim version the head row pins. When its cache is full, the verifier drops the
least recently used stream, and it drops any stream whose iteration fails. The next batch for a
dropped stream replays from `Started`. The verifier dispatches cross-version replay to the provider
app for that sim version, so an old segment replays under the code and content that produced it. A
checkpoint never verifies before the one before it, because each checkpoint's position on the seed
chain depends on the one before. A drain of the queue starts on:

- a wake from the activity service after an append
- a progression read that finds unsettled work
- the replay service's own boot
- a timer, so work no client asks about again still settles

The verifier never judges an operational failure as a cheat signal. An activity that does not settle
ends in one of these states:

- Backed off. A dependency failure or an unexpected fault leaves the activity's status alone and
  sets a retry time that grows up to a cap on consecutive failures. The verifier skips the activity
  and its successors until that time passes, and a verified segment clears the backoff.
- Parked. An unknown or retention-expired sim version needed for cross-version replay, or a replay
  that trips its duration cap on confirmation, parks the activity for an operator.
- Quarantined. A divergence that fails to reproduce too many times sets the activity aside for an
  operator rather than retrying forever. While a chain scope holds a quarantined activity, no new
  activity can start there.
- Rejected. Of the replay outcomes, the verifier treats only reproducible divergence under a matched
  sim version and `Started` checkpoint as cheating. The checks below reject an activity too. The
  server applies a rejection during verification, even mid-session.

On an activity's first verified pass the verifier also runs a reachability check and a build check.
Both read only settled state, because by then every predecessor has settled or been rejected
([settlement in order](./offline-reconcile.md#settlement-in-order)), so the unsettled total the
client predicted is the settled total the server reads. The reachability check rejects an activity
at an uncleared node that borders no node the avatar has cleared. The origin always counts as
reachable. The build check re-derives the activity's expected starting build from the avatar's
settled XP total and rejects a pinned build that does not match. A build is a pure function of total
XP, so the build check catches an activity that banked XP a later rejection erased, and the
rejection can cascade to activities chained onto the rejected one. The same first pass re-derives
the node's sealed fields and rejects a mismatch
([sealing a node's contents](./worldmap.md#sealing-a-nodes-contents)).

Replay divergence is not the only cheat signal. Every attempt at a node is a link in the
append-only, server-verified chain, so an avatar that keeps only its favourable results leaves a
record ([reroll scanning](../../game-design/economy-modes.md#reroll-scanning)).

## Applying verified progress

Verified progress applies exactly once through a cursor-guarded transaction. The transaction
advances the verified head only if it still holds its expected value, then writes the newly verified
progress to the avatar's identity state in the same transaction. The cursor guard makes the
transaction idempotent, so a retry after a crash mid-apply applies nothing twice.

- Each segment settles what it proved. A non-terminal checkpoint's XP is its own delta, and a
  terminal checkpoint's is the activity's final total, so a segment settles the deltas it proved, or
  that total less what earlier segments settled. The activity's running total moves in the same
  guarded update as its verified head, so the two never disagree.
- One-shot grants insert idempotently. A first clear inserts into a unique-keyed grant table inside
  the same transaction, and a conflict inserts nothing, so a grant holds however many times the
  avatar repeats the node.
- Item instances mint at settlement. An item's identity is its reward coordinate, and its content is
  rolled from the avatar key under the activity's pinned versions
  ([game entropy](./game-entropy.md)). Re-verification never duplicates or re-rolls an item.
- A reward stays hidden until it is verified. The reward reveal, the read that returns a
  coordinate's rolled content, answers only for a chain position the verifier has confirmed, never
  one only appended, and a reward that has synced but not verified holds on the client as pending.
  The read returns the item the settlement mint persisted, so a resend returns the same reward every
  time.
- A rejection compensates forward, never by restoring a prior database state
  ([pulling the appended anchor back](./seed-chain.md#pulling-the-appended-anchor-back)).

When play resumes, the client rebuilds its own optimistic state by simulating forward from the
activity start to the appended head.

## Sim-version registry

The replay service serves deterministic replay for one engine build per request, and several engine
builds can be live at once, with older builds answered by their own provider apps. An engine build's
sim version derives from the compiled replay engine, and the replay service and the web app bake the
same value. After the fleet deploys, `bun run engine-versions register` reconciles the sim-version
registry against the replay service: a sim version with no provider app gets one, and its row
records the newest content version this engine build derives and replays.

The activity service refuses a start whose sim version supports an older content version than the
start pins, answering `SIM_VERSION_EXPIRED` rather than admitting a start it could never replay. An
engine build must therefore deploy and reconcile its row before a content publish that depends on it
goes out. The release stops before it migrates the database when the current content version is
newer than the newest active engine row supports, and the content publish refuses to move the
current pointer past what that row supports.

### Retention sweep

The current version is the `active` row deployed last, and it never expires. Its retention window
starts when another version replaces it. A replaced row's retention deadline is when its version
stops being a valid cross-version replay target, not when it disappears. The deploy manifest sets
the retention window, and a scheduled workflow runs the sweep. Each retained version keeps its own
provider app.

The sweep tombstones each `active` row past its retention deadline to `pruned`, and it never
tombstones the current version. It never deletes a registry row, because admission tells an expired
version from an unknown one by the row. A replaced version past its retention deadline, or one whose
row is `pruned`, is expired: admission refuses a start under it, and the client must reload to get
the current version, while the verifier parks an activity already pinned to it if replay needs a
provider. A sim version with no row is unknown (`SIM_VERSION_UNKNOWN`), and an activity that needs
it for cross-version replay parks until the version is registered and the activity is unparked.

When an older version with an active registry row is past its deadline and still has non-rejected,
appended-but-unverified activities pinned to it, the sweep refuses to tombstone it and fails its
run, so that version's provider app survives while that work is parked.

Only after a row is tombstoned does the sweep destroy its provider app, so an `active` row never
points at a destroyed app. The sweep finishes by unparking every activity whose stamped sim version
the registry carries as `active` again, each returning to the status it parked from.
