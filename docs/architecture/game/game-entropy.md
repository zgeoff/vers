# Game entropy & provenance

Every random outcome in the game comes from a named entropy source, and each source's security
properties decide whether the rewards it rolls may carry tradeable value. The client is untrusted
and holds the entire simulation, so look-ahead stays possible, and the design keeps it unprofitable;
the [economy modes note](../../game-design/economy-modes.md) owns that threat model and the
reward-content rules it produces. The [seed chain](./seed-chain.md) owns the chain data model, and
[item generation](./item-generation.md) turns a committed entropy source into concrete item content.

## The seed chain

A node's outcomes come from its seed chain, and the chain is client-computable, so offline
simulation can walk any reachable future before the player commits to one. Steering the chain toward
a favourable seed spends real attempts, because a failed attempt spends its positions exactly as a
completed one does ([seed chain](./seed-chain.md)).

The chain seeds only the trajectory: enemies, timing, survival, experience, and which wave clears
commit rolled rewards. Rolled content resolves separately, at a coordinate fixed by the wave clear
that commits it, and each roll carries equal expected value regardless of position. In reward terms,
one continuation is worth no more than another, so steering the chain for a better tradeable reward
returns less than the attempts it costs. Near-free abandoned attempts can still churn the chain
forward, and a scan of the chain's own record could detect that churn
([reroll scanning](../../game-design/economy-modes.md#reroll-scanning)).

## Rolled rewards

A rolled reward is a reward whose value lives in its roll; an item drop is the concrete case. A wave
clear commits each rolled reward at a deterministic coordinate, and the server rolls its content
from that coordinate later, under a key.

### The reward coordinate

The coordinate is `(avatarID, scopeType, scopeID, chainIndex, ordinal)`. The chain index counts
checkpoints along the whole chain and is monotonic across verified progress. The ordinal indexes the
rolled rewards within a checkpoint under the simulation's canonical ordering, independent of how
checkpoints are batched. The coordinate derives from the activity, the hashed chain index, and the
replayed ordinal, so replaying the chain reproduces every coordinate exactly.

### Reward reveal

Every position carries equal expected value, and the server discloses a coordinate's content only
once the verifier settles its checkpoint
([applying verified progress](./replay-verification.md#applying-verified-progress)), so reaching a
new position trades one blind roll for an independent roll of equal worth.

Rolled content is `f(key, coordinate)`, where `f` is a keyed pseudorandom function (PRF): its
revealed outputs carry no predictive power over unrevealed coordinates.
[Item generation](./item-generation.md) turns the digest into item content.

### Key custody

Every avatar rolls under trade custody: the avatar key never leaves the server, and mint at
settlement derives every reward under the trade key. Connected play settles a wave clear's rewards
as its checkpoint batches verify. A return from offline settles the activities of the offline
stretch in play order. No connectivity state changes what a committed reward is worth. Mint derives
under the trade population whatever economy mode the avatar records, so no caller derives a
self-found key, and no roll runs under device custody. The
[economy modes note](../../game-design/economy-modes.md#the-mode-choice) owns the design of the
self-found mode, its device custody, and why its earnings never reach the market.

### Key derivation

- Every key comes from a one-way key derivation function over a population's root secret. The trade
  and self-found populations are separately rooted, so a self-found key shares no recoverable root
  with any trade key.
- A key is a pure function of its root secret, the population, the avatar id, and the key version,
  re-derivable bit-for-bit and never re-randomized.
- Root material lives only on the standalone keys service, the one process that touches it, because
  a leaked trade root makes every future trade drop computable. The keys service holds every root
  version of each population and derives under the version its caller passes, so a pinned key
  version keeps deriving after a new root version lands. The keys service checks its current-version
  pointer at boot, and no caller reads it: the activity service stamps a key version fixed in its
  own code, so a new root version reaches no activity until that code changes. Canonical root copies
  and the rotation log live in 1Password. The keys service writes one audit log line per derivation.

## Version pinning

The activity's head row pins the key version beside the versions a replay pins
([what replay pins](./game-simulation.md#what-replay-pins)). Content resolves under the pinned
versions, never the live deploy. Reveal, replay, and mint therefore agree across deploys and across
a change of the stamped key version.

## Provenance

Every checkpoint's hashed field set carries an `entropySource` tag naming which source rolled its
outcomes. The tag holds the custody, server or device, that a client claims the roll ran under.
Replay recomputes each checkpoint hash with the server-custody tag, so a checkpoint tagged with
device custody diverges whatever the avatar's mode. Settlement fixes an outcome's provenance to
trade custody. The tag cannot raise it, because replay only accepts checkpoints hashed with the
server-custody tag.

Tradeability keys on one security property: entropy unpredictable at the moment the outcome was
committed, and provably tied to the party that minted it. Server-custody rolls and sealed salt have
the property. Device-custody rolls do not. The self-found design describes them, and no avatar runs
them today. An outcome with a heavy upper tail, such as an affix roll, is the one an automated
reroll scan selects for, so its entropy stays sealed on the server until the player commits; the
[crafting entropy note](../../game-design/crafting-entropy.md#sealed-pre-commit-salt) owns that
mechanism.
