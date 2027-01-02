# The design of vers

Start with [how vers fits together](./architecture.md) for the design of the finished game, and
follow that page wherever the designs disagree. For the work that is left, see
[the build plan](https://github.com/zgeoff/vers/issues/1921).

| Doc                                                    | Read it to build                                                        |
| ------------------------------------------------------ | ----------------------------------------------------------------------- |
| [How vers fits together](./architecture.md)            | Anything. It has the layers, the folders and the toys                   |
| [Refuse a change that breaks a boundary](./walls.md)   | An import rule, a check, or a change to the core                        |
| **What a player opens**                                |                                                                         |
| [The game in the browser](./web-app.md)                | The game's page, its screens, the worker, updates and time away         |
| [The game on the desktop](./desktop.md)                | The window, the Bun program and its files                               |
| [Play completely offline](./offline-game.md)           | The local game, its save, and download and load                         |
| **The device**                                         |                                                                         |
| [The device's half](./device.md)                       | Playing, saving and sending, and what crosses to the screens            |
| [What the device saves](./device-store.md)             | The device's storage                                                    |
| [Follow a fight to its pay](./fight-to-pay.md)         | Anything that a fight passes through, and each way that play is lost    |
| [Change device](./change-device.md)                    | Signing in, a takeover and signing out                                  |
| **The servers**                                        |                                                                         |
| [Run the five services](./services.md)                 | A service's start and stop, and its owners                              |
| [What the services ask each other](./service-calls.md) | A contract, a call between services, a token or a secret                |
| [Sign players in and sign their yes](./accounts.md)    | Sign-in, a session, a token or a player's yes                           |
| [Send play to the server](./delivery.md)               | What a device sends, and what the game checks and stores                |
| [Prove play and pay for it](./proving.md)              | How play is checked, paid and held, and the cheat detector              |
| [Open SQLite on both sides](./sqlite.md)               | A table, a migration or a restore                                       |
| **The avatar and its fights**                          |                                                                         |
| [An avatar from start to end](./avatars.md)            | Making, naming, listing, choosing or deleting an avatar                 |
| [What an avatar wears and uses](./avatar-build.md)     | Gear, skills and how they count in a fight                              |
| [The avatar's rules](./avatar-rules.md)                | What starting and ending a fight does to an avatar                      |
| [Play a fight event by event](./engine.md)             | The fight's clock, the order of events, and a kind of encounter         |
| [Hits, effects and stats](./engine-effects.md)         | A skill, an effect or a stat                                            |
| [The exact formats](./formats.md)                      | An entry, and each hash, written ID, key and roll                       |
| [Versions and the rules file](./rules-versions.md)     | A rules change, its release, and how each side runs it                  |
| **Items and features**                                 |                                                                         |
| [What an item is](./items.md)                          | A base, a rarity, an affix or a craft                                   |
| [What a fight drops](./drops.md)                       | A drop, a counted thing such as claws, or a quest that a drop waits for |
| [Who owns what](./ledger.md)                           | Anything that moves an item or a count                                  |
| [Add a feature](./features.md)                         | A quest, a craft, a shop, a market or a guild                           |
| [Tell features what happened](./reports.md)            | What reads a report, or a new figure                                    |
| **Proving it**                                         |                                                                         |
| [Try content in the workshop](./workshop.md)           | The workshop's core, its CLI and page, or a content publish             |
| [Break the core](./verify.md)                          | An attack on the core, and the test it leaves behind                    |
| [What each test proves](./tests.md)                    | Core tests, the numbered play situations and test time limits           |
| [Wipe saved avatars](./switch.md)                      | A change to what stored play means                                      |

If you find a design error while building, correct it in the same pull request. Ask the technical
lead to decide on a contract change.
