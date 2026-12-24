# Close the version gap

A version of today's game misses changes to the weapon, to life per level and to the encounter roll,
so honest play can be checked against numbers it wasn't played with. This work puts them all under
the version. It also fixes what happens when a version ends while a player has a fight open. It
works on today's activities and checkpoints, and needs nothing else in this folder.

## Shape

```mermaid
flowchart TD
  R["device sends a continuation"] --> S{"is the next activity already stored?"}
  S -->|yes| A["answer from the stored row"]
  S -->|no| V{"has its version ended?"}
  V -->|no| O["take the closing steps, open the next activity"]
  V -->|yes| C["take the closing steps, stop the activity"]
  C --> N["SIM_VERSION_EXPIRED: the device shows the reload notice"]
```

## Contracts

### What the version hashes, and what a checker is sent

```ts
// @vers/idle-core/replay: the entry point that the version hashes. The package's main one exports
// none of these
export {
  SIMULATION_TIMESTEP_MS,
  buildSimulationInput,
  createSimulation,
  createSimulationDriver,
  runAttempt,
  runSimulation,
};

// @vers/contract-replay: the raw inputs of a fight, never what the caller's own code made of them
const ReplaySegmentInputSchema = z.object({
  protocol: z.literal(2),
  simVersion: z.string(),
  content: EncounterContentSchema,
  source: z.object({
    id: z.string(),
    avatarID: z.string(),
    contentVersion: z.string(),
    encounterNode: EncounterNodeSchema,
    buildSnapshot: BuildSnapshotSchema,
    seed: z.string(),
  }),
  // …existing duration, expectedCheckpointCount and stopAtState. The failure action goes, because
  // the checker always aborts
});

// @vers/contract-activity: the level goes, because each version works it out from the XP
// The progress reply's optimisticBuild uses this schema too
const BuildSnapshotSchema = z.object({ xp: z.int() });
```

## Constraints

**What a version covers:**

- Changing the weapon's damage, life per level, an encounter roll or XP gives the version another
  hash. Here XP means the level curve, the XP for a completed fight and the loss on a defeat. The
  functions that add up recorded XP stay outside.
- A function that plays a fight or builds its input is exported only by the hashed entry point, and
  by one that a lint rule lets [the workshop](./workshop.md) alone import. The test corpus keeps its
  own export, as test code.

**When a version ends:**

- The live version never ends by its date.
- A replaced version's date stops new starts and new continuations, and nothing else. The replay
  service replays every version that isn't pruned, so a fight that opened in time still pays.
- The daily sweep keeps a version while an active activity names it, and doesn't fail because of it.
  Unproved steps still make it fail, as today.

**A continuation under an ended version:**

- The server takes the closing steps of the fight that is open, stops that activity as a player's
  stop does, and opens nothing. It commits all of that before it answers `SIM_VERSION_EXPIRED`. The
  rest of the request is dropped.
- A continuation whose next activity is already stored gets the stored answer, as today.
- A resend of a refused continuation gets `SIM_VERSION_EXPIRED` again, and changes nothing.
- The device shows the reload notice that a refused start shows. It never says that the run is
  active elsewhere.
- Steps sent for an open activity are taken whatever its version, as today.

**A fight from another version:**

- The device never plays or replays a fight whose version isn't the one built into the tab. The old
  version's checker would find a difference, and reject honest play.
- On a resync that would carry such a fight on, the device first sends the steps it still holds. It
  then stops the activity on the server, and tells the player that the game was updated and the
  fight has ended. The player can start again at once.
- A fight that is active on another device stays there, as today, until this one takes it over.

**The migration:**

- It marks every row of `sim_versions` as pruned. A date wouldn't end the live version, and the next
  deploy would restart its days.
- It rejects every activity that is active, parked or quarantined, whatever it had proved, and every
  other one with a checkpoint still unproved.
- It moves each chain's verified anchor to the furthest proved position on that chain, and its
  appended anchor onto that. The position comes from all of the chain's activities, including one
  that stopped fully proved and that the anchor hasn't caught up with. A `started` checkpoint
  doesn't count, because it draws nothing. The verified anchor never moves backwards, so nothing
  already paid can be earned twice.
- It clears each chain's replay flag, and leaves everything already paid as it is.
- It is plain SQL, because the status table allows no move out of `quarantined`.

**The migration's second run:**

- It takes one fixed moment, when the last old service stopped. It starts from the activities under
  the old versions that began before that moment and aren't settled, and rejects them.
- On the chains of those activities, it also rejects the unproved play that came later, under any
  version. That play builds on a rejected fight, so it could never be proved.
- It moves the anchors of those chains alone. Every other chain keeps all its play.

## Build steps

This is one PR, because the migration, the contracts and the new hash only work together. It ships
to production and closes play there, so it needs the owner's go-ahead when it merges. The fix that
keeps the live version from ending by its date ships first.

1. Move the functions listed [above](#what-the-version-hashes-and-what-a-checker-is-sent) into the
   hashed entry point.
2. Send a provider the raw inputs, so each version works out its own weapon, life, level and
   encounter.
3. Take the level out of the build snapshot, and compare XP alone. The server's own level curve may
   be newer than the start's.
4. Record the test corpus once more. Where a case's XP is too low for its level, raise it to the
   lowest for that level. Every other case keeps its XP, so the two at the level-up threshold still
   test it.
5. Refuse a continuation under an ended version, and stop a fight from another one, on the server
   and the device. Let the replay service and the sweep keep a version for a fight that is still
   open.
6. Write the migration, and update the architecture docs on
   [replay](../../architecture/game/replay-verification.md),
   [reconcile](../../architecture/game/offline-reconcile.md) and
   [the simulation](../../architecture/game/game-simulation.md), which cover the build snapshot.
7. After the deploy, [run the migration's rejections once more](#constraints), and delete the old
   versions' provider apps by hand. The sweep deletes only the apps of versions it prunes itself.

## Tests

- **The hash:** make each change to the weapon, life, an encounter roll and XP in a copy, and check
  that the hash differs.
- **The gap:** record a fight in a copy of the engine with another weapon. A provider process runs
  that copy, and the service runs the unchanged engine. The two must give the fight different XP,
  and the fight must settle at the copy's XP.
- **A late close:** it arrives after its version's date and after a sweep, and the fight settles and
  pays.
- **A refused continuation:** the closing steps are stored and settle, the activity is stopped, and
  a new start on the same node is admitted. A resend changes nothing.
- **A reloaded tab:** an open fight from another version is stopped without a tick being played, and
  the steps already sent settle.
- **The migration:** run it on one activity in each status, with and without proved checkpoints, and
  on a chain whose verified anchor lags behind a stopped activity. A new start on the same node must
  be admitted, draw no position already proved, and settle. Run it a second time with newer unproved
  play on another chain, and check that the play still settles.

## Decisions

- **No contract keeps an old shape.** vers counts as having no users, so this release may end the
  play before it. Fix it forward only, and never roll back past it.
- **A fight that opened in time is paid, however late its close arrives.** There are two exceptions:
  - the migration rejects the fights that are open or unproved when it runs;
  - a start that crosses the daily sweep can lose its fight, as [Accepted risks](#accepted-risks)
    says.

## Designer's calls and assumptions

- **The server stops the activity itself when it refuses the next one.** Turned down: leaving that
  to the device, which could close before it sends the stop.
- **A fight from another version is stopped, never carried on.** The tab holds one engine until it
  can load others. Turned down: replaying it with the tab's own engine.

## Accepted risks

- **Play that hasn't been proved when the migration runs is lost.** It reaches anyone playing then.
  The game asks them to reload, and they play again.
- **Starts are refused for the minutes between the migration and its deploy.** Players see the
  reload message, and it clears when the deploy ends.
- **The old service can make a continuation in those minutes.** It reaches a player whose last fight
  had already landed. Their activity is parked until the last build step rejects it.
- **A fight that nobody comes back to keeps its version's provider app running.** That costs one app
  for each such version, until the fight ends or stored files replace the apps.
- **A start that crosses the daily sweep can lose its fight.** It must pass the date check just
  before its version ends, and be stored just after the sweep.
- **Time away is cut short when the game's rules change during it.** It reaches a player who comes
  back in a tab with the new version, or after the old one's days are up. What the server had is
  kept, and the rest isn't played. This ends when a device can load an older version's file.

## Builder decides

- How the test gives its provider process another copy of the engine.
- The new notice's name and exact words, and the reasons on the refusal's metric.
- The migration's lock order, which must match the one the running services use.

## Out of scope

- The rules file, its bucket and its versions, which are in
  [Versions and the rules file](./rules-versions.md).
