# The new core of vers

Follow the boundaries and proof requirements in [how vers fits together](./architecture.md) wherever
the designs disagree. Build the mechanisms with
[small, removable examples](./architecture.md#what-the-examples-prove). The owner designs the game
by playing it after [the audit](./architecture.md#how-the-rebuild-ends).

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
| [Bring the fight into vers](./web-app.md)              | The preview, shared screens, consent and time away                         |
| [The device's half](./device.md)                       | Playing, saving and sending on the device, and time away                   |
| [What the device saves](./device-store.md)             | The device's storage                                                       |
| [Play without a connection](./offline-game.md)         | Offline builds and saves, and opening the online game in flight mode       |
| [Play a fight event by event](./engine.md)             | The fight's clock, the order of events and how a fight ends                |
| [Hits, effects and stats](./engine-effects.md)         | A skill, an effect or a stat                                               |
| [Try content from the command line](./workshop.md)     | A tool that plays fights, or a content publish                             |
| [Break the core](./verify.md)                          | An attack on the core, and the test it leaves behind                       |
| [What each test proves](./tests.md)                    | Core tests, the in-process simulator and test time limits                  |
| [Move the live game over](./switch.md)                 | The switch, the copy of the accounts, and each later wipe of avatars       |

## The build order

These milestones group the issue steps. Each design numbers its own build steps separately.

1. Build the services, walls and storage. Build [avatar state](./avatar-rules.md#build-steps) and
   the fight engine independently in steps 4 and 5. Combine them in step 6.
2. Start the [web preview](./web-app.md#build-steps) in step 22a after steps 6 and 18. In 8a,
   connect the preview's fight view to settlement after steps 8 and 22a. Build offline play in 9 and
   durable saves in 16 in parallel. Until the [device store](./device-store.md) saves unsent play,
   closing the offline game can lose the most recent play.
3. Add an ailment and a quest independently. Publish the offline game with the
   [warning about wipes](./switch.md#wiping-saved-avatars).
4. Check recovery, delivery and replay before [the switch](./switch.md). Run the
   [removal and feature trials](./architecture.md#how-the-rebuild-ends) before the owner audits the
   core and tools.

Write each part's tests first. Correct a design in the same pull request when the build proves it
wrong. Take contract changes to
[the technical lead](./architecture.md#who-decides-during-the-rebuild). For a call scheduled in a
later step, throw unless its design specifies a reply.
