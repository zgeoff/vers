# Economy Modes & Reward Integrity

Vers keeps a fair player economy while the simulation runs on the player's machine. Three rules
carry it: the economy mode chosen at avatar creation, the tail rule for which outcomes may be
predictable, and the economic role of juice, the spending that modifies an activity. Find the keys
and rolls that enforce these rules in [the exact formats](../design/avatar-chain/formats.md).

## Perfect Foresight

Vers simulates on the client, deterministically. That is what makes idle play free to run and
offline progress possible — and it means a motivated player can compute their own future: simulate
the runs ahead, see what happens, and choose which futures to play. This cannot be prevented, only
priced.

Foresight is harmless when outcomes are steady and devastating when they are rare. A player who can
scan thousands of nodes for the one future holding a great roll gets that roll's value without
playing for it, and a market lets them sell it. The economy's one hard rule follows:

**An outcome worth selecting may be predictable, or it may reach the market — never both.**

Steady outcomes carry both properties safely — they give a scanner nothing to select. The rule
applies only where a distribution has a tail.

## The Mode Choice

Every avatar chooses its economy at creation: **Trade** or **Self-Found** (working labels). The
choice is a single fact — whether what the avatar earns can reach other players.

- **Trade** — full market access.
- **Self-Found** — nothing the avatar earns can ever be traded, gifted, or moved to another avatar.
  Nothing else differs: it fights, loots and crafts as a trade avatar does.

Both modes keep the avatar's loot key on the server, so loot resolves as the run's records land:
live while connected, in one reveal on returning from offline. The same activity yields the same
loot either way — being away changes when loot is seen, never what it is worth.

A [completely offline](../design/avatar-chain/offline-game.md) avatar has no server, so its key
lives on the player's device and loot resolves at once. Foresight is legitimate texture there. Such
an avatar is always Self-Found and never comes online, so nothing it selects can reach a market.

Trade is the default and the pre-selected choice at creation. Self-Found is a deliberate opt-in
behind an explicit warning, because the choice is permanent. A new player who never touches the
market loses nothing by staying Trade; only Self-Found forecloses anything.

The mode difference carries its own fiction: the market institution logs a trade avatar's finds,
which is why they can be sold, while a self-found avatar's haul is off the books, kept in its own
hands.

Mode partitions every economic container and every reward-bearing space — a standing invariant, not
a list of today's features:

- No container crosses the boundary — stashes, banks, prize pools — including between one account's
  own avatars.
- Self-found ladders rank on server-verifiable play — depth, level, clear speed. A completely
  offline avatar never ranks, because no server has checked its play.
- Avatars are scoped to a league, a ladder season with its own economy, so a league reset contains
  self-found holdings with no extra rule.

## Reward Classes

Every reward is either steady or rolled, and the class decides what may be predictable.

**Steady rewards** accrue from the trajectory, which is predictable by design — offline play depends
on computing it — so they are priced for foresight:

- **Experience.** Per-encounter variance is acceptable — foreseeing it only improves routing, which
  is calculator play, not arbitrage.
- **Fixed material and currency trickles** at published rates.
- **Completion payouts** — first-clear bonuses and unlock grants, fixed per node.

**Rolled rewards** are rewards whose value lives in the roll — item drops are the concrete case. The
trajectory commits them, and which kills produce them, and how many, is trajectory knowledge:
foreseeing that reveals a route's throughput, never what any roll contains.

Roll counts are foreseeable, and every rolled reward carries market value for a trade avatar.
Density is foreseeable where content is not, so it must obey the tail rule: routes may differ
modestly in rolls per hour — grindy play averages out — but no route is a density jackpot worth
scanning thousands of futures to find. Density outliers belong in invested content, priced by their
cost.

What a roll contains is never client-computable while an avatar has a server: content resolves under
the server-held key, and the player sees it only once the server has checked the fight and paid for
it. Loot therefore drops everywhere — base activities, invested activities, the offline loop — with
full ordinary variance.

The wider economy design inherits two obligations. First, offline accrual is wall-clock metered and
non-resettable: an hour of absence yields an hour of progress, capped, and a window cannot be banked
and immediately re-armed. Second, unattended play mints market-grade loot, so market access needs
per-account throughput limits and account-legitimacy gates, with sinks sized to a faucet that runs
while players sleep. A downstream note owns both.

## Juice

Juice is spending to modify an activity. Where its randomness lives follows the tail rule, not the
mechanic:

- **Tiers and activity modifiers** — the player chooses a tier, then rolls and rerolls the
  activity's flavour modifiers before locking them in. The chosen tier sets any modifier that scales
  a market-grade quantity — yield, roll or pack count — at a published scalar, never rolled, so it
  reveals nothing to select. The modifiers that may be rolled are normalized: bounded scalars, no
  jackpot combinations, never coupled to a reward tail. A tail-free distribution is client-trustable
  and works anywhere, offline included, rerolls and all. Keeping rolled modifiers tail-free is a
  standing content constraint, the same obligation as roll density.
- **Item crafting** — affix rolls are the tail; shaping items is the point. For an avatar that has a
  server, the server rolls each craft, and the player sees the result only after the price is paid
  ([crafting entropy](./crafting-entropy.md)).

Base drops fall everywhere; juice is deliberate investment layered on top. Item crafting is the
targeted-outcome market beside base play's open lottery — it shapes what kind of reward play can
produce, and its costs are a real consumption of wealth. The constraints hold regardless of how
juice mechanics evolve:

- An investment's effect commits before the reveal of anything it touches. Scaling a steady quantity
  deterministically — more difficulty, more rolls per hour — is buying throughput and is safe
  anywhere; nothing may scale or select on a revealed roll. An effect that is itself rolled is
  classified by the tail rule like any reward.
- Difficulty conditions on the chosen tier alone, with flat expected value per cost across tiers.
- A craft burns its input and pays its price in the same step that makes the new item, so no player
  can back out of a bad roll.
- Death costs are uniform across juiced and base play. Avoiding a foreseen death by routing before a
  spend is accepted texture.

## Settlement

Progress renders instantly; verification is latency, not a gate on play. The economy's gate sits at
settlement: a fight's loot joins the avatar's holdings only once the server has checked the fight.
Only holdings can be traded, crafted, sold or banked, so unchecked value never reaches another
player, and nothing the avatar owns needs a second check.

Experience and levels are never tradeable, render optimistically, and reconcile lazily. Defeat costs
carry one constraint from foresight: survival is trajectory knowledge, so a player who plans can
avoid nearly every death — death is a texture cost, and the economy never relies on it as a sink or
a throughput brake.

## Competition

- Ladders, prize events, and every future reward-bearing space partition by mode — the standing
  invariant from the mode choice.
- Guild banks hold tradeable goods, so only trade avatars deposit.
- Direct PvP is build against build, and mode partitioning follows the ladders.
- Group content resolves loot personally: each participant rolls shared encounters under their own
  key, so a mixed-mode party yields each member their own mode's loot and no shared pool exists.

## Reroll Scanning

Reroll scanning is attempting a node repeatedly and discarding the unfavourable results to keep a
favourable one. Every attempt at a node is a link in the append-only, server-verified chain, so the
discarded attempts leave a record whether the player failed them or completed and abandoned them. An
avatar whose results ride the favourable tail of its own verified history stands out from honest
play: faster clears and better positions, more often than the distribution predicts.

That record is a behavioural signal, not a replay divergence, and it is scored with restraint: a
soft consequence before a hard one, always at a session boundary and never mid-session. Honest
grinders swing too, and a false accusation costs more than the edge it denies.

An entry fee defends the targets that charge one: every attempt, abandoned or not, burns a
non-refundable entry, so walking the chain toward a favourable seed spends real resources. Detection
defends the targets with no entry fee, where near-free abandoned attempts can push the chain
forward.

## Non-Goals

A downstream note owns: reward tables and rates, juice mechanics and costs, drop design, ladder
structure, guild mechanics, offline caps per mode, sink and throughput-limit design, and the modes'
world names.
