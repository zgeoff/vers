# The world map

The world map is the graph of places an avatar travels to reach content. Every avatar walks a
different map, which runs in every direction as far as a cell can be addressed
([a node's identity](#a-nodes-identity)) and grows harder, up to a maximum, the farther from its
origin it runs. The server stores no map shape. The client computes the shape on the device, the
server rolls what each place holds, and the wire carries only the nodes a player has revealed.

The map's shape is public and any client can compute it, while a node's contents are sealed and only
the holder of its key can roll them. In online play, that is the server alone. The two derive from
different inputs, so knowing the whole shape tells a player nothing about what a node holds. A
public shape over sealed contents is what makes a client-computed world of that size safe to ship.

The [economy modes note](../../game-design/economy-modes.md#perfect-foresight) owns the threat model
those rules answer. [The avatar's rules](./avatar-rules.md#open-stage) own what happens once an
avatar starts a stage at a node.

## The two planes

Every derived value sits on one of two planes, split by who can compute it.

| Plane    | Derived from                               | Holds                                       | Who computes it  |
| -------- | ------------------------------------------ | ------------------------------------------- | ---------------- |
| geometry | the map seed and the coordinate            | positions, edges, difficulty, biome         | anyone           |
| content  | the node's key, the map seed, the position | the node's encounter, and its fights' seeds | the server alone |

The map seed differs per avatar, so every map differs, and it is not a secret: shipping it leaks
nothing, because the shape it produces is worth nothing on its own. The client derives the map from
it one viewport at a time on the main thread, so panning never waits on a round trip.

The node's key seals the content plane. The keys service derives one for each avatar and node from a
root that only it holds, and gives it to the game service, which never sends it on. One player's
revealed nodes therefore crack no other player's map, and a revealed node discloses nothing about
its unrevealed neighbours. A [completely offline](../../design/avatar-chain/offline-game.md) game
derives the keys from a random root of its own.

## Generating the shape

The generator works one chunk at a time from a stateless hash, so a region around any coordinate
computes without touching the rest. A chunk coordinate addresses a fixed square of hex cells and is
the unit the generator works in. A cell coordinate addresses one hex cell and is a node's identity.

- Cell seeding. A stateless integer hash over the avatar's seed and a cell's coordinate seeds every
  draw, so a cell's values compute straight from its coordinates without generating a neighbour
  first, and regions load in any order. Independent decisions read separate channels of that hash,
  so a node's jitter never correlates with its biome.
- Node placement. Every hex cell carries exactly one node, offset from its centre by a bounded
  jitter that keeps it inside its own hex. Sparse-looking ground is a rendering choice, not an
  absent node.
- Edge connectivity. Two nodes connect when no third node falls inside the circle drawn on that pair
  as its diameter and when they sit within the edge distance cap, a maximum span beyond which no
  pair connects. That makes the graph a distance-capped
  [Gabriel graph](https://en.wikipedia.org/wiki/Gabriel_graph). The test is local, so both sides of
  a chunk border reach the same answer on the same inputs and borders join with no stitching pass.
- Difficulty. A cell's difficulty climbs one step per fixed number of rings out from the origin, up
  to a maximum. The fight's rules compute it again from the coordinate alone.

The graph never splits into islands, because the edge distance cap stays wider than the widest a
jittered neighbouring pair can stretch.

## A node's identity

A node's id is its cell coordinate. The id survives regeneration and a stored row can reference it,
because the map seed varies what a cell contains and which edges leave it, never whether the cell
exists or what it is called. Clears key on the avatar and the node id together.

Spatial queries pack a cell's two axes into one
[Morton](https://en.wikipedia.org/wiki/Z-order_curve) key, so nearby cells sort close together, and
a viewport box clips the reveal discs before packing. That packing bounds how far from the origin a
cell can be addressed, and a cell outside that bound is refused rather than wrapped.

## What a player may see

Map reveal is wide and derived. The server projects the revealed region as one hex disc of the
reveal radius around every node the avatar has cleared in a settled fight, plus one around the
origin so a new avatar sees its starting ground. A node is revealed when it falls inside any of
those discs. The radius is a security limit, because look-ahead value climbs with it.

The server stores no projection. It stores a row for each revealed node that a device asks for,
which holds the node's rolls, so a node never rolls again.

A reveal request names specific nodes, and the server authorizes each against its own projection
rather than trusting the list. It leaves a node that the projection does not cover out of the
response instead of refusing the whole request.

## Where a player may travel

Travel selection is narrow, and it uses a different rule from reveal. A node is selectable when it
is the origin, or when an edge joins it to a node the avatar has cleared. A cleared node is
selectable on its own. Reveal measures hex distance; selection follows edges. A revealed node two
hops away with no edge to a cleared node is visible and unreachable, and that is the intended shape
of the boundary.

The avatar's rules hold that boundary, on the device and again at replay
([open-stage](./avatar-rules.md#open-stage)). Both sides derive edges from identical inputs, so they
never disagree about which nodes connect.

### Playing past the frontier offline

The revealed region reaches past what the avatar can travel to, and the device saves every node the
server discloses from it. Offline, a player farms the nodes they can see and pushes outward into
ground the fog has already lifted from.

Clearing a node offline opens its neighbours for selection before the server settles the clear,
because the device's own history already holds the win. Reveal stays gated on settlement, so an
offline clear lifts no new fog.

## Rolling a node's contents

The server rolls two values for a node from its key: one that picks its encounter, and a seed that
its fights draw from. Each roll hashes the node's position and the map seed under the key
([the formats](../../design/avatar-chain/formats.md)), so the result is uncorrelated with everything
on the geometry plane, and no client can reproduce it without the key.

The roll that picks the encounter takes no distance, no node degree, no region shape and no biome,
so no client-visible channel can predict what a node holds. It picks one pool, uniformly, from the
list in the content.

The server discloses both values with the node, because the device needs them to fight there. What a
fight drops stays sealed: it rolls from a key of its own, which the game service reads only once the
fight is proved ([prove play and pay for it](../../design/avatar-chain/proving.md)).

## Biome, the terrain plane

Biome is how the ground looks, so it renders on the client and sits on the geometry plane. A player
sees it through fog before reaching it.

The generator samples terrain in two independent layers. A base layer paints regional patches from
low-frequency [Worley noise](https://en.wikipedia.org/wiki/Worley_noise) warped by
[value noise](https://en.wikipedia.org/wiki/Value_noise), with each biome's rarity banded by
distance from the origin. A second layer paints a rarer modifier over the top, spanning several base
patches. The renderer looks up both layers at cell centres and fills a texel grid between nodes.

Terrain draws as node territories. Every point of ground takes the biome of its nearest jittered
node, a patch is the union of its nodes' territories, and borders weave between nodes so no node
ever sits on one. Node jitter alone makes those borders wander, and a tint crossfade softens the
border where two territories wear different biomes.

Content ignores biome ([rolling a node's contents](#rolling-a-nodes-contents)), so a client cannot
read terrain as a predictor of a node's reward. A reward may vary by biome only through a public
term every client can compute.
