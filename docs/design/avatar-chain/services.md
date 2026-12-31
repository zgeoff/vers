# Run the five services

The five services in [the page](./architecture.md#the-services) and the web service in front of them
start in any order, and keep working as far as they can while another is down. This design settles
how each one starts and stops, who may save, and how the same code runs completely offline.
[What the services ask each other](./service-calls.md) has the calls, tokens and secrets.

## Shape

```mermaid
flowchart LR
  D["device"] -->|"every call"| W["web"]
  W -->|"player token"| G["game"]
  W -->|"player token"| F["features"]
  W -->|"sign in, sign a yes"| A["accounts"]
  F -->|"pay, read reports"| G
  G -->|"one fight"| C["replay"]
  G -->|"one key"| K["keys"]
  G -->|"is this session live?"| A
```

An arrow points from the caller to the service it calls. No other calls exist between them.

[One machine of each service](#constraints) is always running. The game, features and accounts
services can never run as several copies, because each has a file. The replay, keys and web services
have none, so they could. The web service is the one public address. It serves the page, and passes
a device's calls on to the game, features and accounts services. Devices can't reach the replay or
keys service at all.

## Contracts

### Starting and stopping

```ts
// services/game, in main.ts. Every service has this shape, and only main.ts builds adapters
const settings = readGameSettings(environment);
// → { kind: 'settings', … } | { kind: 'refused', field: 'REPLAY_URL', message: 'is not a URL' }
const adapters = { file, replay, signer, sessions, keys };
const game = await startGame({ ...adapters, limits, dayLimitMs, random, clock: systemClock });
const service = await serve(game.calls); // adapters/service-http: listens, and checks who is calling

// modules/play: delivery, owners, settling and reports. The local game calls startGame too
interface GameParts {
  readonly file: SQLiteFile; // the SQLite design's, open and migrated
  readonly replay: Replay & { readonly fightsAtOnce: number };
  readonly signer: Pick<LedgerPorts, 'isSigned'>; // whether accounts signed a yes
  readonly keys: LootKeys;
  readonly sessions: Sessions; // asks accounts whether a session is live. The local game's always is
  readonly limits: FeatureLimits; // of every feature in this build
  readonly dayLimitMs: number | null; // the most play that an account can save up. Null: no limit
  readonly random: (byteCount: number) => Uint8Array; // the platform's own, for new IDs and map seeds
  readonly clock: Clock;
}

// what a start file serves, over HTTP or on a port
interface GameCalls {
  readonly players: PlayerCalls; // a device's, each with the account that the caller's token names
  readonly services: CallsToGame;
  readonly tools: ToolCalls; // for the CLIs and the release
}

interface ToolCalls {
  readonly holds: Holds; // the proving design's, and fights
  readonly content: ContentStore; // the workshop design's
  readonly addVersion: AddVersion; // the versions design's
}

interface RunningGame extends RunningService {
  readonly calls: GameCalls;
  readonly addVersion: AddVersion; // the local game calls it as it starts
}

interface RunningService {
  readonly stop: () => Promise<void>;
  readonly replaced: Promise<void>; // resolves once a newer copy has started. Never, with no file
}
```

The other start functions take their adapters in the same way, and return their calls. Replay, keys
and accounts live in their own services, because nothing else runs them:

```ts
// modules/feature, the kit
declare function startFeatures(parts: FeaturesParts): Promise<RunningService>;
interface FeaturesParts {
  readonly file: SQLiteFile;
  readonly game: CallsToGame;
  readonly features: ReadonlyArray<ListedFeature>; // a generated list
  readonly clock: Clock;
}

// services/accounts
declare function startAccounts(parts: AccountsParts): Promise<RunningService>;
interface AccountsParts {
  readonly file: SQLiteFile;
  readonly keys: AccountsKeys; // the accounts design's: signs a player's token and a yes
  readonly mail: Mail; // the accounts design's
  readonly random: GameParts['random'];
  readonly clock: Clock;
}

// services/replay
declare function startReplay(parts: ReplayParts): Promise<RunningService>;
interface ReplayParts {
  readonly threads: number; // fights and chain checks share this limit
  readonly openThread: () => FightThread; // one Bun worker
  readonly clock: Clock;
}
interface FightThread {
  readonly play: (fight: FightToReplay) => Promise<Proof>; // one at a time
  readonly playChains: Replay['playChains'];
  // End the thread even during a fight. Release the slot only after the thread exits.
  readonly end: () => Promise<void>;
}

// services/keys
declare function startKeys(parts: KeysParts): Promise<RunningService>;
interface KeysParts {
  readonly root: Uint8Array; // the newest, 32 bytes
}
```

Settings hold the ports, service addresses and public keys. Fight proofs and rules checks share the
replay adapter's `fightsAtOnce` limit. Online, it counts the threads across all copies of the replay
service. Completely offline, the limit is one.

### The health call

```ts
// libs/caller. adapters/service-http answers it by itself, from the moment that it listens
type Health = {
  service: 'accounts' | 'features' | 'game' | 'keys' | 'replay' | 'web';
  release: string; // the commit it was built from
  startedAtMs: number;
};
```

Online it is `GET /health` on each port, with no token. Completely offline, each worker answers the
same call on its port. A service whose start failed doesn't listen, so it doesn't answer.

### Owners

```ts
// modules/play
const landed = await owners.run(avatarID, (tx) => tx.play.land(links));
const taken = await owners.runAll(avatarIDs, (txs) =>
  txs.map((tx) => tx.play.startHistory(deviceID)),
);

interface Owners {
  // one transaction, saved before the promise resolves. NotAPromise is the SQLite design's, and it
  // refuses work that waits
  readonly run: <Answer>(
    avatarID: AvatarID,
    work: (tx: OwnerTransaction) => NotAPromise<Answer>,
  ) => Promise<Answer>;
  // one transaction over several avatars, such as every avatar of an account at a takeover
  readonly runAll: <Answer>(
    avatarIDs: ReadonlyArray<AvatarID>,
    work: (txs: ReadonlyArray<OwnerTransaction>) => NotAPromise<Answer>, // in the order of avatarIDs
  ) => Promise<Answer>;
}

interface OwnerTransaction {
  readonly play: PlayTransaction; // this avatar's play, which the owner keeps in memory
  readonly ledger: LedgerTransaction; // read from the file each time
  readonly reports: ReportsTransaction;
}
```

## Constraints

**Machines:**

- Keep one machine of each service always running: accounts, game, features, keys, replay and web.
  In its `fly.toml`, set `auto_stop_machines = 'off'` and `auto_start_machines = false`. In
  `deploy.config.ts`, set `alwaysOn: true`, so that a release starts a stopped machine, removes a
  second one, and fails when one isn't running.
- Build nothing for a machine that sleeps or wakes. Add no call that wakes a service, no extra wait
  for a first request, and no test of sleeping or waking. Make each service start cleanly after a
  restart, a crash or a release, and make its callers try again.

**Starting:**

- Start each service in named steps, in this order. Load settings, start telemetry, open its file,
  start its loops and start its listener. If a step fails, stop the completed steps in reverse
  order, log which step failed and exit with code 1.
- A service never waits for another to start. Its health call reports on itself alone.

**Stopping:**

- On a signal, a service refuses new calls, finishes those in flight, stops its loops and closes its
  file, within 10 seconds.
- The game doesn't wait for a fight at the replay service. Its entry stays unpaid, so the next copy
  finds it.
- A thread beside the main one kills the service when the main one hasn't moved for 10 seconds. The
  platform then starts it again. The thread begins its watch once the file is open.

**The process number:**

- `game`, `features` and `accounts` each keep a number in their own file. A copy takes the next one
  as it opens the file, and every save checks it. [The SQLite design](./sqlite.md) has the function
  that does both, and throws once a newer copy has started. The call then answers
  `SERVICE_UNAVAILABLE`.
- A replaced copy stops, and exits with code 0. Fly starts it again, as it does after any exit. Two
  copies can't go on replacing each other, because a volume holds the file and only one machine can
  mount it.
- The number guards one file, so a restore stops the old machine before it starts the new one.

**Owners:**

- Only `run` and `runAll` write an avatar's play. Nothing else may, because the owner's memory would
  then be out of date. Rules versions and an account's sign-in number belong to no avatar, and are
  written with no owner.
- An owner remembers play, and never anything in the ledger. A sale changes the ledger with no
  owner.
- When `work` throws or the save is refused, nothing is saved, and the owner forgets what it knew.
- An owner that has had no request for 1 minute is dropped. It has nothing left to save.
- Work that waits, such as asking for a key or a fight, runs before `run`. Inside `run`, it checks
  again whatever it relied on.

**Settling:**

- A pass settles an avatar's next unpaid entry. One avatar has one pass at a time, and at most
  `fightsAtOnce` run. The avatar that has waited longest goes first.
- The settler, in `modules/play`, runs
  [the page's sketch](./architecture.md#one-owner-for-each-avatar) as one pass. It starts one for
  every avatar with an unpaid entry and no hold when the game starts, then only after a delivery,
  the end of a hold or a timer. Nothing polls.
- `busy` waits 1 second. `unknown` waits 10 seconds, then twice as long each time, up to 5 minutes.
  [The proving design](./proving.md#constraints) has the waits after `stopped`, and what a hold
  does.

## When a service is down

Play on the device never stops, for as long as [the day's limit](./delivery.md#constraints) allows.

| Down       | What waits                                                                    | What still works                                                  | How it catches up                                       |
| ---------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------- |
| `game`     | Delivery, loot, crafting, reveals and every payment                           | Fights on revealed nodes, sign-in, signing a yes, reading a quest | Devices send unsent play, and features read on          |
| `replay`   | XP, loot and reports                                                          | Delivery, sales, crafting                                         | The settler tries each avatar again                     |
| `keys`     | The same, and crafting and reveals                                            | Delivery, sales                                                   | The same                                                |
| `features` | Quests, the market and guilds                                                 | Fights, delivery, pay                                             | Each feature reads on from its last report              |
| `accounts` | Sign-in, a takeover, a new yes, and every call once the player token runs out | Everything else, for up to 5 minutes                              | Devices ask for a token again, then send what they hold |
| `web`      | Every call of a device, and a first visit                                     | Fights, in an open game or one the browser kept                   | Devices send unsent play                                |

- A screen says which part waits, and never shows an empty list in its place.
- A feature that throws is logged and tried again, and stops no other. One that never returns stops
  every feature, though the watching thread keeps starting the service again. It stops no fight.

## Completely offline

[`modules/local-game`](./offline-game.md) starts the same `startGame` and `startFeatures` in two
workers, on the device's side of each app. Its stand-ins and its missing day's limit are all that
differs. Only an app's start file imports it, as [the import rules](./walls.md#import-rules) check.
In a service, its stand-ins would let a player claim anything.

## Tests

A small version of this design, with a pretend fight, was killed at random and replaced by a newer
copy. It paid each entry once. The whole design has not run. Write these against the real services.
A case that starts real processes runs from a script in a CI job of its own, because one silent
replay service alone takes 35 seconds, and a `bun test` may take 5:

| Case                                                                 | What must hold                                          |
| -------------------------------------------------------------------- | ------------------------------------------------------- |
| The game is killed after each step of a pass                         | The entry is paid once                                  |
| Two copies of the game open one file                                 | The first stops with code 0, and stays stopped          |
| A takeover lands while a fight is being checked                      | The stored entry is paid once                           |
| A sign-out voids the entry that is being checked                     | The pass answers `moved`, and pays nothing              |
| `work` throws after it has written                                   | Nothing is saved, and the next request reads the file   |
| A sale of an avatar's item lands between two of its owner's requests | The second request sees the sale                        |
| Each service in turn is stopped for 10 minutes                       | The table above holds, and all is paid after it returns |
| One feature loops for ever                                           | No fight waits, and the features service starts again   |

## Designer's calls and assumptions

- **`modules/play` holds the game's own code,** because the game service and the local game both run
  it.
- **An owner is a memory of one avatar's play, and the one place that writes it.** SQLite runs each
  transaction to its end, and that alone takes requests in turn. `run` answers with a promise, so
  that saves can later share one write to disk.
- **Assumes Fly starts a machine again only after a failure code,** with its restart policy set to
  `on-failure`, as its documentation says. Before building on it, the builder ends a test machine
  with code 0 and then 1. If it restarts after 0, a replaced copy waits until it is stopped.
- **A thread can kill a Bun process whose main thread is stuck.** The watchdog's own test proves it.

## Accepted risks

- **While the web service restarts, no call lands.** Players see that trade and loot wait. Fights go
  on, and devices send their play once it is back.
- **A fight that kills a copy of the replay service takes that copy's other fights with it.** They
  are tried again, and their avatars' pay comes late.

## Builder decides

- Ports, setting names and the wording of a refusal.

## Out of scope

- [How a file is copied and restored](./sqlite.md#constraints),
  [how features store rows](./features.md#rows) and [how a player signs in](./accounts.md).
