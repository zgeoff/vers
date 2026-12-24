# The exact formats

Use these formats for every hash, written ID and roll that the designs in this folder store or send.
You need them to build `@vers/chain` and the rules, to reveal a node and to open a drop. Find the
types in the [overview](./README.md#contracts).

## Formats

To change one, raise [`PLAY_FORMAT`](./README.md#wiping-saved-avatars), because stored play can't be
read under another. A test checks the examples below. Each hash and roll has a version in its
prefix, so a later format takes a new one. A written ID has no version, so its parts never change.
An avatar, activity, node or roll ID uses only ASCII letters, digits, `_` and `-`. So does each ID
and name in the message of a fight's roll. Numbers are written in base 10. Every hash is lowercase
hex.

**Hashes** are SHA-256 over the UTF-8 bytes of `vers/<kind>/v1|` followed by the canonical JSON of a
value. Canonical JSON has no spaces. It lists each object's keys sorted by UTF-16 code unit, so the
key `"10"` comes before `"2"`. Strings and numbers are written as `JSON.stringify` writes them, so
`-0` is `0`. Write the keys out in that order yourself, because `JSON.stringify` always puts
number-like keys first, in number order.

| Field                | `<kind>`      | Value                                                                   |
| -------------------- | ------------- | ----------------------------------------------------------------------- |
| `Entry.id`           | `entry`       | Every field except `id`, `stated` and `deviceAtMs`                      |
| `Entry.result`       | `stated`      | `stated`, with one put for each key, sorted by the key's canonical JSON |
| `Entry.facts[].hash` | `fact`        | The whole fact, its `kind` and `id` included                            |
| `Step.id`            | `step`        | Every field except `id`                                                 |
| `Step.result`        | `stage-state` | `{ atMs, drops, end, life, rng, waves, xp }`                            |

In the last row, `rng` is [worked out from every sequence of rolls](./engine.md#constraints) as 32
hex characters, `life` is the avatar's in thousandths of a point, `waves` counts the cleared ones,
and `end` is a `StageOutcome`'s. Until [the event-by-event engine](./engine.md#build-steps) arrives,
`rng` is today's RNG state. The engine's own bookkeeping stays out, so another engine can produce
the same fields.

**Written IDs** join their parts with `:`.

| ID                 | Parts                                                                     |
| ------------------ | ------------------------------------------------------------------------- |
| `Entry.facts[].id` | The fact's kind and ID, as in `revealed-node:0_1`. Facts are sorted by it |
| Stage              | `nodeID`, `startNumber`, `stageNumber`                                    |
| Item               | `avatarID`, `nodeID`, `startNumber`, `stageNumber`, `dropNumber`          |
| Drop grant         | `drop`, `avatarID`, then the stage's three parts                          |

**Rolls** are HMAC-SHA256 over the UTF-8 bytes of a message.

| Roll           | Key                           | Message                                                                                       | Result                                           |
| -------------- | ----------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| A node's seed  | The scope secret              | `vers/node-seed/v1\|<cx>\|<cy>\|<mapSeed>`                                                    | 16 bytes, as 32 hex characters                   |
| Its contents   | The scope secret              | `vers/worldmap-descriptor/v1\|<cx>\|<cy>\|<mapSeed>`, as today                                | The first 4 bytes, big-endian, as `contentsRoll` |
| A fight's seed | The node's seed, as 16 bytes  | `vers/fight/v1\|<rollID>\|<nodeID>\|<startNumber>\|<stageNumber>`                             | 16 bytes, as 32 hex characters                   |
| A fight's roll | The fight's seed, as 16 bytes | `vers/fight-roll/v1\|<sourceID>\|<skillID>\|<effectID>\|<targetID>\|<rollName>`               | 16 bytes, as the RNG's starting state            |
| A drop         | The loot key                  | `vers/roll-position/v2\|drop\|<rollID>\|<nodeID>\|<startNumber>\|<stageNumber>\|<dropNumber>` | All 32 bytes, into today's roll stream           |

- A 16-byte result is the first 16 bytes. When those are all zero, which the RNG can't start from,
  it is the next 16.
- The enemy pool is the one at `contentsRoll` modulo the number of pools, in the content's order.
- A fight's seed is the key of the fight's rolls and the seed of `buildEncounter`. Each start
  therefore rolls new waves.
- A fight's roll starts a sequence. Each later roll with the same message is that RNG's next draw.
- The roll stream is `buildRollStream` with the domain `vers/roll-stream/position/v1`. An item draws
  in the order that `rollItemInDrawOrder1` uses, whatever the content's version.
- The scope secret and the loot key are derived as today, with `rollID` in place of the avatar's ID.
- A node's difficulty is `getDifficulty`, and never below 1.

Examples, for the fact
`{"contentsRoll":7,"id":"0_0","kind":"revealed-node","seed":"000102030405060708090a0b0c0d0e0f"}`:

- Its hash is `d3c39b432af9fc214d39df0cc5fa822d79b26a9ecd515751b53021a27d50bd45`.
- Avatar `avatar1` starts there for the first time. With `rollID` the same, its fight's seed is
  `6a4f12f57f350326fb569913988c2cfe`.
- In that fight, the avatar's swings at the first enemy roll from
  `vers/fight-roll/v1|avatar|weapon|hit|wave-0-enemy-0|damage`. The starting state is
  `c8893299e06612fe47ba19a4d69286b6`. The first three rolls from 10,000 to 20,000 are 19,724, 18,426
  and 17,638.
- With a loot key of 32 bytes of `01`, the first drop's digest is
  `76f3daf3844f9601d4a30938dfd5ea1005bb86a784667bf663ac94abb44eec33`.

`{ 2: 'b', 10: 'a' }` is written `{"10":"a","2":"b"}`. Hashed as a `fact`, that gives
`2b08b81d25891d6273a495f64bf07b63aea70afcb656f40b335d7bd35549f7c4`.

## Constraints

- Refuse to hash a number that isn't a safe integer, an `undefined`, or a string that isn't
  well-formed Unicode.
- One committed fixture of entries and their hashes passes in every engine that runs the rules.
- A roll takes only IDs and counts from an entry: the avatar, the node and the item, and the numbers
  the rules count. The entry's own ID, its history and its hashes never feed one.

## Designer's calls and assumptions

- **A drop's message starts with `v2`.** Today's rolls use the same key with a chain index, under
  `v1`, so no new drop can repeat an old one. Turned down: keeping `v1` with the new parts.
- **An item draws in one fixed order.** Today's table picks a draw order by content version, so each
  publish would need a code change. Turned down: carrying that table over.
- **Every number is a whole number.** Canonical JSON then has one form in every engine. Turned down:
  a number format that also covers fractions.

## Builder decides

- How the fixture is laid out, and where it lives.
