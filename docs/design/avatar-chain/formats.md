# The exact formats

Use these formats for the entry, and for every hash, written ID, key and roll that the designs in
this folder store or send. You need them to build `libs/canonical-json`, `modules/rolls`,
`modules/chain` and the rules, to reveal a node, to roll a drop, to craft and to sign a yes.

An avatar's play is a chain of entries. An **entry** is one link: a stage opened, a stage closed, or
a choice of gear or skill. A **step** marks a moment inside a stage, and hangs from the entry that
opened it. A **fact** is something that only the game service can state, such as a revealed node.

## Shape

```mermaid
flowchart LR
  R["root: in the keys service, or in an offline save"] --> L["loot key: one avatar"]
  R --> M["node key: one node of one avatar"]
  L --> S["stage key: one closing entry"]
  L --> C["craft key: one burnt item"]
  S --> D["a roll for each thing that an enemy can drop"]
  C --> N["the craft's roll"]
  M --> F["a node's seed and contents"]
```

## Contracts

### Canonical JSON and hashes

```ts
// libs/canonical-json, so that the ledger, a signed yes and the chain share one form

stringifyCanonical({ b: 1, a: [2] }); // → '{"a":[2],"b":1}'
hashCanonical('crafted-item', { madeFrom: [burntItemID] }); // → 'ee98…', the new item's ID

type Json =
  | null
  | boolean
  | number
  | string
  | ReadonlyArray<Json>
  | { readonly [key: string]: Json };
```

### The entry's envelope

```ts
// modules/chain owns the envelope. It knows no kind of entry

const entry = buildEntry({ ...draft, previousID: lastEntryID, stated });
// → { id: '9f2c…', kind: 'close-stage', role: 'closes', version: 7, result: '41ab…', … }

hashFact(fact); // → 'd3c3…'; a draft's facts go in already hashed, as { id, hash }
hashStated(stated);
hashStageState(state);
buildStep({ openEntryID, previousID, atMs, result }); // → the step with its id
isEntryIntact(entry); // → whether its id and result match what it holds

interface Entry {
  readonly id: string;
  readonly avatarID: string;
  readonly historyID: string; // the game service makes a new one on a takeover or a reset
  // the entry before. A new history follows the last entry that the service kept, and an avatar's
  // first entry has its own historyID here
  readonly previousID: string;
  readonly version: number; // the rules version it was played under
  readonly kind: string;
  readonly role: 'closes' | 'opens' | 'other'; // of a stage
  readonly body: Json; // the player's choice
  readonly facts: ReadonlyArray<{ readonly id: string; readonly hash: string }>; // each one the rule read
  readonly playedMs: number; // simulated time this entry claims, a whole number from 0 up
  readonly result: string; // hash of stated
  readonly stated: Stated;
  readonly deviceAtMs: number; // evidence only
}

// the state after this entry, for the player's next device and for whoever compares results
interface Stated {
  readonly core: Json;
  readonly puts: ReadonlyArray<{ readonly key: Json; readonly value: Json | null }>; // null removes it
  readonly pay: Json; // a StagePay: what may drop, and the figures, of a stage that this entry closed. Or null
}

interface Step {
  readonly id: string;
  readonly openEntryID: string;
  readonly previousID: string; // the opening entry, or the step before
  readonly atMs: number; // simulated time since the stage opened
  readonly result: string; // hash of the stage's state at this step
}
```

### The keys

```ts
// modules/rolls. The keys service calls these on its newest root, and the offline game on the root in
// its save. Each gives 32 bytes, and a key crosses between services as 64 hex characters

deriveStageKey(root, avatarID, closingEntryID);
deriveCraftKey(root, crafterID, burntItemID);
deriveNodeKey(root, avatarID, nodeID);

type DeriveKey = (root: Uint8Array, avatarID: string, subjectID: string) => Uint8Array;
```

The calls that carry a key are in [the services design](./service-calls.md#calls-between-services).

## Formats

To change a format, raise [`PLAY_FORMAT`](./rules-versions.md#constraints), because play stored
under one format can't be read under another. A test checks the examples below. Each hash, key and
roll has a version in its prefix, so a later format takes a new version. A written ID has no
version, so its parts never change. An avatar, activity, node or history ID uses only ASCII letters,
digits, `_` and `-`. So does each ID and name in the message of a fight's roll. A content name, such
as a craft's, may also use `/`. Numbers are written in base 10. Every hash is lowercase hex.

**Hashes** are SHA-256 over the UTF-8 bytes of `vers/<kind>/v1|` followed by the canonical JSON of a
value. Canonical JSON has no spaces. It lists each object's keys sorted by UTF-16 code unit, so the
key `"10"` comes before `"2"`. Strings and numbers are written as `JSON.stringify` writes them, so
`-0` is `0`. Write the keys out in that order yourself, because `JSON.stringify` always puts
number-like keys first, in number order.

| Field                | `<kind>`       | Value                                                                   |
| -------------------- | -------------- | ----------------------------------------------------------------------- |
| `Entry.id`           | `entry`        | Every field except `id`, `stated` and `deviceAtMs`                      |
| `Entry.result`       | `stated`       | `stated`, with one put for each key, sorted by the key's canonical JSON |
| `Entry.facts[].hash` | `fact`         | The whole fact, its `kind` and `id` included                            |
| `Step.id`            | `step`         | Every field except `id`                                                 |
| `Step.result`        | `stage-state`  | `{ atMs, drops, end, groups, life, rng, xp }`                           |
| A crafted item's ID  | `crafted-item` | `{ madeFrom }`, a list with the burnt item's ID                         |
| A craft's `revision` | `item-content` | The content's [`items`](./items.md#what-the-content-says)               |

In a stage's state, `rng` is [worked out from every sequence of rolls](./engine.md#constraints) as
32 hex characters. `life` is a list with each avatar's, in order, in thousandths of a point. `drops`
is [the stage's](./engine.md#the-stage), `groups` counts the groups of enemies that have arrived,
and `end` is a `StageOutcome`'s. The engine's own bookkeeping stays out, so another engine can
produce the same fields.

**Written IDs** join their parts with `:`.

| ID                 | Parts                                                                                  |
| ------------------ | -------------------------------------------------------------------------------------- |
| `Entry.facts[].id` | The fact's kind and ID, as in `revealed-node:0_1`. Facts are sorted by it              |
| Stage              | `nodeID`, `startNumber`, `stageNumber`                                                 |
| A dropped item     | The closing entry's ID, `dropNumber`, and the item's base, as in `9f2c…:3:rusty-sword` |

**Keys** are 32 bytes of HKDF-SHA256, with no salt and with the UTF-8 bytes of a message as its
info.

| Key       | From         | Message                                  |
| --------- | ------------ | ---------------------------------------- |
| Loot key  | The root     | `vers/loot-key/v1\|<avatarID>`           |
| Node key  | The root     | `vers/node-key/v1\|<avatarID>\|<nodeID>` |
| Stage key | The loot key | `vers/stage-key/v1\|<entryID>`           |
| Craft key | The loot key | `vers/craft-key/v1\|<burntItemID>`       |

**Rolls** are HMAC-SHA256 over the UTF-8 bytes of a message.

| Roll           | Key                           | Message                                                                         | Result                                           |
| -------------- | ----------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------ |
| A node's seed  | The node key                  | `vers/node-seed/v1\|<cx>\|<cy>\|<mapSeed>`                                      | 16 bytes, as 32 hex characters                   |
| Its contents   | The node key                  | `vers/worldmap-descriptor/v1\|<cx>\|<cy>\|<mapSeed>`, as today                  | The first 4 bytes, big-endian, as `contentsRoll` |
| A fight's seed | The node's seed, as 16 bytes  | `vers/fight/v1\|<avatarID>\|<nodeID>\|<startNumber>\|<stageNumber>`             | 16 bytes, as 32 hex characters                   |
| A fight's roll | The fight's seed, as 16 bytes | `vers/fight-roll/v1\|<sourceID>\|<skillID>\|<effectID>\|<targetID>\|<rollName>` | 16 bytes, as the RNG's starting state            |
| A drop         | The stage key                 | `vers/drop-roll/v1\|<dropNumber>\|<name>`, with the name of what may drop       | All 32 bytes, into the roll stream               |
| A craft        | The craft key                 | `vers/craft-roll/v1\|<craft>`, the craft's name in content                      | All 32 bytes, into the roll stream               |

- [The drops design](./drops.md#constraints) gives each enemy of a stage its `dropNumber`, from 0.
- A 16-byte result is the first 16 bytes. When those are all zero, the result is the next 16,
  because the RNG can't start from zeros.
- The enemy pool is the one at `contentsRoll` modulo the number of pools, in the content's order.
- A fight's seed is the key of the fight's rolls and the seed of `buildEncounter`. Each start
  therefore rolls new enemies.
- [The effects design](./engine-effects.md#constraints) says what fills the parts of a fight's roll.
  Its source is always the fighter that rolls.
- A fight's roll starts a sequence. Each later roll with the same message is that RNG's next draw.
- The roll stream is `buildRollStream` with the domain `vers/roll-stream/position/v1`. It is in
  `modules/rolls`, with the RNG that a fight's rolls use. [The drops design](./drops.md#constraints)
  and [the items design](./items.md) say in what order a drop and a craft draw from it.
- A node's difficulty is `getDifficulty`, raised to 1 where that gives 0. Enemies, XP and drops all
  use the raised number, as they do in today's `buildSimulationInput`.

### Examples

For the fact
`{"contentsRoll":7,"id":"0_0","kind":"revealed-node","seed":"000102030405060708090a0b0c0d0e0f"}`:

- Its hash is `d3c39b432af9fc214d39df0cc5fa822d79b26a9ecd515751b53021a27d50bd45`.
- Avatar `avatar1` starts there for the first time. Its fight's seed is
  `6a4f12f57f350326fb569913988c2cfe`.
- In that fight, the first enemy's bleeding rolls when the avatar's weapon hits it, from
  `vers/fight-roll/v1|group-0-enemy-0|weapon|bleeding|avatar-0|open`. The starting state is
  `9999348599abc9b2ef958abe0d5e8597`. The first three rolls from 0 to 999,999 are 987,081, 689,603
  and 204,823.

`{ 2: 'b', 10: 'a' }` is written `{"10":"a","2":"b"}`. Hashed as a `fact`, that gives
`2b08b81d25891d6273a495f64bf07b63aea70afcb656f40b335d7bd35549f7c4`.

For a root of 32 bytes of `01`, avatar `avatar1`, and a closing entry whose ID is 64 times `a`:

| Value                                           | Result                                                             |
| ----------------------------------------------- | ------------------------------------------------------------------ |
| The key of node `0_0`                           | `a9c7af0d7cacbbdffe5132e9ec142905e78fe830837f8610abf020dd3341429d` |
| Loot key                                        | `d98f8b8f9c4c786d4a630b34d7ec080326c80880eba83a3899d6b1460932c514` |
| Stage key                                       | `971bc4cfd811f0f2ffa41c3297743cd98e5c8e9ce1fae8405bf257f298a82d43` |
| Drop 0's roll for `wolf-claw`                   | `acdfebceb25a4e39d950e614d90c5ce6fe867a3bb08624d20ea053063197a36d` |
| Drop 0's roll for `rusty-sword`                 | `5157b1965a4bc5cfb153868fc1fef97f845142cd30a35dcd8ab0823573b1a35a` |
| The ID of an item crafted from that sword alone | `e9d1cd37b4763adacf1397e1c65a0cfdf4a1584155eb74d0ba0ceb5c8aae725f` |
| That craft's key                                | `887917aafab90e6f0a92fb2208ac47144f0196f9de3207efd908be5416ba4830` |
| Its roll, for `crafting/sharpen`                | `a21e05629d36decd552e05c4e3e66e276ff771c721ee6affd2cc074ec0383974` |

The first three draws from 0 to 99 in each stream are 18, 23 and 29 for the claw, 32, 17 and 14 for
the sword, and 66, 54 and 74 for the craft.

## Constraints

**The envelope:**

- Online, the game service never pays by `stated`. The replay service compares its own result with
  `result`. [Proving](./proving.md#constraints) says what happens offline.
- An entry is at most 32 KiB as canonical JSON, with `stated` in it. Count UTF-8 bytes.
- `buildEntry` sorts the facts and the puts. It throws on a repeated key and on an entry over the
  limit.
- `libs/canonical-json` and `modules/rolls` import `@noble/hashes` alone. `modules/chain` imports
  `libs/canonical-json` alone. The keys service can therefore make a key with no simulation code.
- Refuse to hash a number that isn't a safe integer, an `undefined`, or a string that isn't
  well-formed Unicode.
- Adding a kind of entry never changes the envelope.
- One committed fixture of entries and their hashes passes in every engine that runs the rules.

**Keys and rolls:**

- Only the keys service holds an online root or an avatar's loot key. The game holds a stage key
  only while that stage is checked, and a craft key only while it makes that item. It stores and
  logs neither, and sends none to a device.
- An offline save makes its root once, from 32 random bytes.
- A stage key is named by the entry that closes the stage, because that entry pays. No other entry
  needs a key.
- `stated` holds how many drops a stage pays, and never a drop's roll or item. It feeds the closing
  entry's ID, and that ID feeds the stage key.
- The device never learns a drop's roll or its item before the stage settles. Otherwise a player
  could change the closing entry until its drops were good.
- A fight's seed takes only the avatar, the node and the counts that the rules keep. An entry's ID
  never feeds one, so a player can't roll a fight again by changing an entry.
- A craft's key and its new item's ID come from the burnt item, and never from the batch's key.
  Otherwise a feature could send a craft again under a new key, and get another roll.
- To replace a root, give the keys service another one. Everything not yet settled then rolls under
  it. Nothing settled is rolled again, because the ledger holds the items. Revealed nodes are
  stored, so only the hidden ones change.

## Decisions

- **The keys service alone holds the roots,** and gives the game a key for one stage or one craft.

## Designer's calls and assumptions

- **One root in use, with no version number in play.** Players never hold a key, so nothing played
  depends on which root was in use. A leaked root is then useless the moment it is replaced, even
  for play that is still unsent.
- **A dropped item's ID comes from its entry, and not from its place on the map.** A reset sets the
  counts of a node's starts back to 0, and the ledger refuses an item's ID that was used before.
- **A reveal takes a key for its node alone,** so the game never holds what shows an avatar's whole
  map.
- **An entry states its pay,** so that the offline game can roll its drops without playing the fight
  again, and a wrong count or figure is held online.
- **Every number is a whole number.** Canonical JSON then has one form in every engine.

## Accepted risks

- **After a dead disk, a player can change a closing entry that had settled in the lost second,**
  and roll its drops again. It needs a changed device and that same second, and the game keeps one
  result.
- **An offline player can work out every drop from their own save.** Nothing they have reaches
  another player.

## Builder decides

- How the fixture is laid out, and where it lives.
