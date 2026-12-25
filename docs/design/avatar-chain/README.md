# The new core of vers

The designs in this folder build one game that is played in three ways, and move the live game onto
it. Read [how vers fits together](./architecture.md) first, then the design for the part that you
build. Where a design disagrees with that page, follow the page.

When the build shows that a design is wrong, correct the doc in the same pull request. You may
change tables and internal names, and say so there. Ask the owner before you change a call, a reply
or what a player can lose.

## The designs

| Doc                                                    | Read it to build                                                           |
| ------------------------------------------------------ | -------------------------------------------------------------------------- |
| [How vers fits together](./architecture.md)            | Anything. It has the areas, the services and what holds each boundary      |
| [Run the five services](./services.md)                 | A service's start and stop, its owners, or the offline app's workers       |
| [What the services ask each other](./service-calls.md) | A call between services, a token or a secret                               |
| [Sign players in and sign their yes](./accounts.md)    | Sign-in, a session, a token or a player's yes                              |
| [What an item is](./items.md)                          | A base, an affix or a craft                                                |
| [What a fight drops](./drops.md)                       | A drop, a counted thing such as claws, or a quest that a drop waits for    |
| [Build a feature](./features.md)                       | Anything in `modules/solo` or `modules/online`, with a shop as the example |
| [Tell features what happened](./reports.md)            | What reads a report, or a new figure                                       |
| [Open SQLite on both sides](./sqlite.md)               | A table, a migration, or the offline save                                  |
| [Who owns what](./ledger.md)                           | Anything that moves an item or a count                                     |
| [Refuse a change that breaks a boundary](./walls.md)   | A feature's folder, a lint rule or a check, and any change to the core     |
| [An avatar from start to end](./avatars.md)            | Making, naming, listing, choosing or deleting an avatar                    |
| [The avatar's rules](./avatar-rules.md)                | What starting and ending a fight does to an avatar                         |
| [Versions and the rules file](./rules-versions.md)     | A rules change, its release, and how each side runs it                     |
| [The exact formats](./formats.md)                      | An entry, and each hash, written ID, key and roll                          |
| [Send play to the server](./delivery.md)               | What a device sends, and what the game checks and stores                   |
| [Change device](./change-device.md)                    | Signing in, a takeover, signing out, and what play is lost                 |
| [Prove play and pay for it](./proving.md)              | How play is checked, paid and held                                         |
| [The device's half](./device.md)                       | Playing, saving and sending on the device, and time away                   |
| [What the device saves](./device-store.md)             | The device's storage                                                       |
| [Play a fight event by event](./engine.md)             | The fight's clock, the order of events and how a fight ends                |
| [Hits, effects and stats](./engine-effects.md)         | A skill, an effect or a stat                                               |
| [Try content from the command line](./workshop.md)     | A tool that plays fights, or a content publish                             |
| [Break the core](./verify.md)                          | An attack on the core, and the test it leaves behind                       |
| [Move the live game over](./switch.md)                 | The switch, the copy of the accounts, and each later wipe of avatars       |

## The build order

Build these steps in this order. Steps can overlap where the "After" column allows it. A step's docs
say what its tests must show. When one of those build steps names a part that comes later, make the
code throw or answer as that doc says. Never fake the part.

| Step                                                | After | Build steps of these docs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --------------------------------------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. The designs are merged                           |       |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 2. The areas and services exist, and the walls hold | 1     | [Services](./services.md#build-steps) 1, [SQLite](./sqlite.md#build-steps) 1, [walls](./walls.md#build-steps) 1, [items](./items.md#build-steps) 1, [features](./features.md#build-steps) 1                                                                                                                                                                                                                                                                                                                     |
| 3. SQLite is measured and migrates                  | 2     | [SQLite](./sqlite.md#build-steps) 2 and 3                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 4. An avatar's play is a chain                      | 2     | [The formats](./formats.md), and [the avatar's rules](./avatar-rules.md#build-steps) 1                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 5. A fight plays event by event                     | 2     | [The engine](./engine.md#build-steps) 1 and 2, [walls](./walls.md#build-steps) 2, for checks 10 and 11                                                                                                                                                                                                                                                                                                                                                                                                          |
| 6. The rules are one file                           | 4, 5  | [The avatar's rules](./avatar-rules.md#build-steps) 2 and 3, [versions](./rules-versions.md#build-steps) 1 and 2, [items](./items.md#build-steps) 2, [drops](./drops.md#build-steps) 1                                                                                                                                                                                                                                                                                                                          |
| 7. The ledger holds items and counted things        | 3     | [The ledger](./ledger.md#build-steps) 1 and 2                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 8. A fight is paid and its drop is sold, online     | 6, 7  | [Services](./services.md#build-steps) 2 and 3, [the ledger](./ledger.md#build-steps) 3, [drops](./drops.md#build-steps) 2, [versions](./rules-versions.md#build-steps) 3, [reports](./reports.md#build-steps) 1 and 2, [features](./features.md#build-steps) 2, [walls](./walls.md#build-steps) 2, for check 9 and the examples online, and step 1 of [delivery](./delivery.md#build-steps), [proving](./proving.md#build-steps), [avatars](./avatars.md#build-steps) and [accounts](./accounts.md#build-steps) |
| 8a. The device plays, saves and sends               | 8     | [The device](./device.md#build-steps) 1, [its store](./device-store.md#build-steps) 1 and 2, [`bun verify`](./verify.md#build-steps) 2                                                                                                                                                                                                                                                                                                                                                                          |
| 9. The same works with no server                    | 8a    | [Services](./services.md#build-steps) 4, [SQLite](./sqlite.md#build-steps) 4, [versions](./rules-versions.md#build-steps) 4, [features](./features.md#build-steps) 3, [walls](./walls.md#build-steps) 3, [`bun verify`](./verify.md#build-steps) 3                                                                                                                                                                                                                                                              |
| 10. Two agents who never saw this add two features  | 9     | An ailment and a quest, both at once, with no change to the core. [Reports](./reports.md#build-steps) 3 comes with the quest                                                                                                                                                                                                                                                                                                                                                                                    |
| 11. The first content is whole, and comes out again | 10    | [Drops](./drops.md#build-steps) 3, [items](./items.md#build-steps) 3 and 4: a sword, a vest, a craft and four quests                                                                                                                                                                                                                                                                                                                                                                                            |

The offline game then goes up at an address of its own, so that people play it while the rest is
built. Say on its page that [a save can be wiped](./switch.md#wiping-saved-avatars).

The first fight and sale don't need these parts, so build them after step 11:

- the other checks on a delivery, and the time meter;
- a second run of a fight that differs, and the commands for a held avatar;
- a second device, and renaming or deleting an avatar;
- the device's play in IndexedDB, and an online game that opens with no connection. The offline game
  keeps the device's unsent play in memory until then, so closing it can lose the last moment;
- real sign-in, the bucket for rules files, and publishing content.

## Words

Each doc uses these words with one meaning. Today's code and the docs in `docs/architecture/game/`
say "activity" for a run and "checkpoint" for a step.

**Playing:**

- An **activity run** is one attempt at an activity. It is made of **stages**. Today's fight is a
  run with one stage.
- A stage pays only when it closes. While it is open, it records **steps**, one at each cleared wave
  and one at its end.
- An **entry** is one link in an avatar's **chain**, such as a stage opened or closed. The device
  makes every entry.
- A **history** is a stretch of the chain that one sign-in may write. A takeover ends it.
- A **fact** is something that only the game service can state, such as a revealed node.
- An **avatar's core** is the small part of its play that is always loaded. A **record** is one row
  of the rest, such as a node.
- The **rules file** is the one built file that holds the rules and the engine. A **rules version**
  is that file and the content, under one number.
- An **effect** is a folder of code that changes fights, such as bleeding.
- The **simulation** is `modules/simulation`, the code whose results must come out the same each
  time they're worked out: fights, the chain, the avatar's rules and items. The **simulator** is a
  test tool that plays a whole game in one process.

**Paying:**

- The replay service **proves** an entry when it plays it again and gets the same result. The game
  then **settles** it, which pays for it.
- A **held avatar** has an entry that didn't match. Its pay waits for an agent.
- A **report** says what one settled fight did, as **figures**, such as three wolves killed.
- An **owner**, in code, takes one avatar's requests in turn. "The owner" in prose is the person who
  owns vers.

**Owning:**

- A **move** changes who has something, such as a sale. A **batch** is a list of moves that either
  all happen or all don't.
- A **counted thing** is one that the ledger keeps as a name and a number, such as gold or wolf
  claws. A **mark** is a counted thing that a drop needs, such as the mark of a wolf hunt.
- To **mint** is to make items and counted things from a fight. A **faucet** is a feature's daily
  allowance of new counted things, such as gold.
- A **hold** keeps an item for a feature, such as a listing in the market. A **term** in it says who
  may buy or borrow the item.
- A **yes** is a player's signed consent to a batch. In code it is a `Consent`.
- A **purse** holds what a feature keeps for a group, such as a guild's bank.
- An **economy** is a set of avatars that can trade with each other.

**Building:**

- A **feature** is one folder that adds something to the game, such as quests. The **kit** is the
  package that each solo or online feature is built on.
- The **core packages** are those that features stand on. The **overseer** is the agent that clears
  each change to them.
