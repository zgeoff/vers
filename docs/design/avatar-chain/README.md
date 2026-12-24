# The new core of vers

The designs in this folder build one game that is played in three ways, and move the live game onto
it. Read [how vers fits together](./architecture.md) first, then the design for the part that you
build. The page wins where a design disagrees with it.

When the build shows that a design is wrong, correct the doc in the same pull request. You may
change tables and internal names, and say so there. Ask the owner before you change a call, a reply
or what a player can lose.

## The designs

| Doc                                                  | Read it to build                                                              |
| ---------------------------------------------------- | ----------------------------------------------------------------------------- |
| [How vers fits together](./architecture.md)          | Anything. It has the areas, the services and what holds each boundary         |
| [Run the five services](./services.md)               | A service's start and stop, owners, calls between services, tokens or secrets |
| [Open SQLite on both sides](./sqlite.md)             | A table, a migration, or the offline save                                     |
| [Who owns what](./ledger.md)                         | Anything that moves an item or money                                          |
| [Refuse a change that breaks a boundary](./walls.md) | A feature's folder, a lint rule or a check, and any change to the core        |
| [An avatar from start to end](./avatars.md)          | Making, naming, listing, choosing or deleting an avatar                       |
| [The avatar's rules](./avatar-rules.md)              | What starting and ending a fight does to an avatar                            |
| [Versions and the rules file](./rules-versions.md)   | A rules change, its release, and how each side runs it                        |
| [The exact formats](./formats.md)                    | An entry, and each hash, written ID, key and roll                             |
| [Send play to the server](./delivery.md)             | What a device sends, and what the game checks and stores                      |
| [Prove play and pay for it](./proving.md)            | How play is checked, paid and held                                            |
| [The device's half](./device.md)                     | Playing, saving and sending on the device, and time away                      |
| [What the device saves](./device-store.md)           | The device's storage                                                          |
| [Play a fight event by event](./engine.md)           | The fight's clock, the order of events and how a fight ends                   |
| [Hits, effects and stats](./engine-effects.md)       | A skill, an effect or a stat                                                  |
| [Try content from the command line](./workshop.md)   | A tool that plays fights, or a content publish                                |
| [Break the core](./verify.md)                        | An attack on the core, and the test it leaves behind                          |
| [Move the live game over](./switch.md)               | The switch, and each later wipe of saved avatars                              |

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

**Paying:**

- The checker **proves** an entry when it plays it again and gets the same result. The game then
  **settles** it, which pays for it.
- A **held avatar** has an entry that didn't match. Its pay waits for an agent.
- A **report** says what one settled fight did, as **figures**, such as three wolves killed.
- An **owner**, in code, takes one avatar's requests in turn. "The owner" in prose is the person who
  owns vers.

**Owning:**

- A **move** changes who has something, such as a sale. A **batch** is a list of moves that all
  happen or don't.
- To **mint** is to make an item from a fight. A **faucet** is a feature's daily allowance of new
  gold.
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
