# Run the five services

The five services in [the page](./architecture.md#the-services) and the web service in front of them
start in any order, and keep working as far as they can while another is down. This design settles
how each one starts and stops, who may save, and how the same code runs offline.
[What the services ask each other](./service-calls.md) has the calls, tokens and secrets.

## Shape

```mermaid
flowchart LR
  D["device"] -->|"every call"| W["web"]
  W -->|"player token"| G["game"]
  W -->|"player token"| F["features"]
  W -->|"sign in, sign a yes"| A["accounts"]
  F -->|"pay, read reports"| G
  A -->|"whose avatar is it?"| G
  G -->|"one fight"| C["replay"]
  G -->|"one key"| K["keys"]
  G -->|"is this session live?"| A
```

An arrow points from the caller to the service it calls. No other calls exist between them.

The game, features and accounts services each run as one copy, because each has a file. The replay
and keys services have none, so they can run as several. The web service has none either, and is the
one public address. It serves the page, and passes a device's calls on to the game, features and
accounts services. Devices can't reach the replay or keys service at all.

## Contracts

### Starting and stopping

```ts
// services/game, in main.ts. Every service has this shape, and only main.ts builds adapters
const settings = readGameSettings(environment);
// → { kind: 'settings', … } | { kind: 'refused', field: 'REPLAY_URL', message: 'is not a URL' }
const adapters = { link, file, replay, signer, keys };
const service = await startGame({ ...adapters, limits, dayLimitMs, random, clock: systemClock });

// modules/play: delivery, owners, settling and reports. The offline app calls startGame too
interface GameParts {
  readonly link: Link<GameCalls>; // over HTTP, or to the page
  readonly file: SQLiteFile; // the SQLite design's, open and migrated
  readonly replay: Replay & { readonly fightsAtOnce: number };
  readonly signer: Pick<LedgerPorts, 'isSigned'>; // whether accounts signed a yes
  readonly keys: LootKeys;
  readonly limits: FeatureLimits; // of every feature in this build
  readonly dayLimitMs: number | null; // the most play that an account can save up. Null offline: no limit
  readonly random: (byteCount: number) => Uint8Array; // the platform's own, for new IDs and map seeds
  readonly clock: Clock;
}

interface Link<Calls> {
  // checks who is calling, then passes the call on. The promise resolves once it takes calls
  readonly open: (calls: Calls) => Promise<{ readonly stop: () => Promise<void> }>;
}

interface GameCalls {
  readonly players: PlayerCalls; // a device's, each with the account that the link found
  readonly services: CallsToGame;
  readonly tools: ToolCalls; // for the CLIs and the release
}

interface ToolCalls {
  readonly holds: Holds; // the proving design's
  readonly content: ContentStore; // the workshop design's
  readonly addVersion: AddVersion; // the versions design's
}

interface RunningGame extends RunningService {
  readonly addVersion: AddVersion; // the offline app calls it as it starts
}

interface RunningService {
  readonly stop: () => Promise<void>;
  readonly replaced: Promise<void>; // resolves once a newer copy has started. Never, with no file
}
```

The other four start functions take their adapters in the same way:

```ts
// modules/solo/feature, the kit
declare function startFeatures(parts: FeaturesParts): Promise<RunningService>;
interface FeaturesParts {
  readonly link: Link<FeatureCalls>; // the features design's
  readonly file: SQLiteFile;
  readonly game: CallsToGame;
  readonly features: ReadonlyArray<ListedFeature>; // a generated list
  readonly clock: Clock;
}

// modules/accounts
declare function startAccounts(parts: AccountsParts): Promise<RunningService>;
interface AccountsParts {
  readonly link: Link<AccountsCalls>; // the accounts design's
  readonly file: SQLiteFile;
  readonly game: Pick<CallsToGame, 'readAccountID'>;
  readonly keys: AccountsKeys; // the accounts design's: signs a player's token and a yes
  readonly passwords: Passwords; // the accounts design's
  readonly mail: Mail; // the accounts design's
  readonly random: GameParts['random'];
  readonly clock: Clock;
}

// modules/replay
declare function startReplay(parts: ReplayParts): Promise<RunningService>;
interface ReplayParts {
  readonly link: Link<Replay>;
  readonly threads: number; // fights and chain checks share this limit
  readonly openThread: () => FightThread; // the adapter is fight-thread-bun
  readonly clock: Clock;
}
interface FightThread {
  readonly play: (fight: FightToReplay) => Promise<Proof>; // one at a time
  readonly playChains: Replay['playChains'];
  // End the thread even during a fight. Release the slot only after the thread exits.
  readonly end: () => Promise<void>;
}

// modules/keys
declare function startKeys(parts: KeysParts): Promise<RunningService>;
interface KeysParts {
  readonly link: Link<LootKeys>;
  readonly root: Uint8Array; // the newest, 32 bytes
}
```

Settings hold the ports, service addresses and public keys. Fight proofs and rules checks share the
replay adapter's `fightsAtOnce` limit. Online, it counts the threads across all copies of the replay
service. Offline, the limit is one.

### The health call

```ts
// libs/caller. The link answers it by itself, from the moment that it opens
type Health = {
  service: 'accounts' | 'features' | 'game' | 'keys' | 'replay' | 'web';
  release: string; // the commit it was built from
  startedAtMs: number;
};
```

Online it is `GET /health` on each port, with no token. Offline the page sends each worker the
message `{ kind: 'health' }` through its `MessagePort`. A service whose start failed has no link
open, so it doesn't answer.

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

**Starting:**

- A service starts in named steps: settings, telemetry, its file, its loops, its link. When a step
  fails, it stops the steps before it in reverse, logs which one failed, and exits with code 1.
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
- A replaced copy stops, and exits with code 0. The platform starts a service again only after
  another code, or two copies would replace each other for ever.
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

| Down       | What waits                                                                    | What still works                                   | How it catches up                                       |
| ---------- | ----------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------- |
| `game`     | Delivery, loot, crafting, reveals, a new yes and every payment                | Fights on revealed nodes, sign-in, reading a quest | Devices send unsent play, and features read on          |
| `replay`   | XP, loot and reports                                                          | Delivery, sales, crafting                          | The settler tries each avatar again                     |
| `keys`     | The same, and crafting and reveals                                            | Delivery, sales                                    | The same                                                |
| `features` | Quests, the market and guilds                                                 | Fights, delivery, pay                              | Each feature reads on from its last report              |
| `accounts` | Sign-in, a takeover, a new yes, and every call once the player token runs out | Everything else, for up to 5 minutes               | Devices ask for a token again, then send what they hold |
| `web`      | Every call of a device, and a first visit                                     | Fights, in an open game or one the browser kept    | Devices send unsent play                                |

- A screen says which part waits, and never shows an empty list in its place.
- A feature that throws is logged and tried again, and stops no other. One that never returns stops
  every feature, though the watching thread keeps starting the service again. It stops no fight.

## Completely offline

The page starts two workers. Each one calls the same start function as a service, and gets its calls
through a `MessagePort`.

- The game's worker calls `startGame` on `game.db`, with the trusting replay adapter and the saved
  keys inside the worker.
- The features worker calls `startFeatures` on `features.db`, with the solo features alone.
- For [Download](./offline-game.md#a-portable-download), use the game worker to coordinate both
  [save workers](./sqlite.md#the-offline-save). Send the account and download IDs to the kit over
  the workers' private link. Bind both IDs to that copy's `read()` and return them with the files.
  Discard replies from other attempts. In the game worker, use a private copy of the game files with
  its own owners and settler. After every entry settles, have `modules/play` call `owners.runAll` on
  the copy. Return the checkpointed bytes from the game worker. Reject `read` if settlement fails.
  Set a deadline for `read` and [refuse the download](./offline-game.md#a-portable-download) on
  timeout or worker exit. Read and write feature rows only in the kit. Keep files out of service
  calls and make any avatar changes for Download only in the copy.
- Fights run in the same fight worker as online. `signer-yes` has two ends: the page's gives every
  yes, and the game's accepts it.

```ts
// apps/offline, in the game's worker. Its five adapters and its day's limit are all that differs
const offlineGame = await startGame({
  link: pageLink, // names one account, made with the save, for every call
  file: browserFile,
  replay: trustingReplay,
  signer: yesSigner, // its isSigned is always true
  keys: savedKeys, // from the root in the save
  limits,
  dayLimitMs: null, // time away never runs out
  random,
  clock: systemClock,
});
await offlineGame.addVersion(builtInVersion); // the one rules file and content that the app carries
```

- [The proving design](./proving.md#constraints) says what the trusting replay adapter takes as
  true.
- The page asks each worker for its health. It ends a features worker that hasn't answered for 10
  seconds while the game's worker has, and starts another.
- No other app and no service imports these adapters, as [the walls](./walls.md#lint-rules) check.
  One of them online would let a player claim anything.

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

## Build steps

1. **Start five services.** Add each `main.ts`, the start functions, settings, health calls and
   `libs/caller`, the web service's three paths, and the test that starts them all in one process,
   on a simulated clock. The web service is today's `apps/web`. Its three paths are one handler in
   `src/forwarding`, which the test runs without the rest of the app. Until the switch, the
   addresses that the web service passes calls to are optional, and its `/health` keeps today's `ok`
   and `commit` beside the fields of `Health`. Declare the types that `GameParts` names. A call
   whose design isn't built yet throws. `verifyCaller` and the services' own tokens work from here
   on. Players' tokens and yeses come with [accounts' first step](./accounts.md#build-steps), so the
   accounts service starts with keys, passwords and mail that throw when they're used. Plant a loop,
   and see the watching thread kill the service. The game, features and accounts services open their
   files with [the SQLite design's first step](./sqlite.md#build-steps), and `process` is their only
   table. The offline app is a built page whose service worker keeps its files, so it starts with
   the network off after one visit. It starts both workers with a made-up account and a loot root
   made at each start, and saves neither.
2. **Add owners,** and stop a copy once a newer one has opened its file. Test both on a table of one
   number for each avatar, before any play exists.
3. **Settle play.** Add the settler, the replay service and the keys service, with
   [proving's first step](./proving.md#build-steps). Run the tests that kill the game on real
   processes.
4. **Play in the offline app,** with [the offline save](./sqlite.md#the-offline-save) in place of
   the temporary account and loot root from step 1. Use
   [the shared takeover](./change-device.md#build-steps) for Load in step 9.

None of these steps deploys a new service. `deploy.config.ts` gains no app, and changes only where
[an old package is renamed](./walls.md#build-steps).

## Designer's calls and assumptions

- **`modules/play` holds the game's own code.** The offline app can't import a service, so the code
  can't live in `services/game`. It may import `simulation`, `ledger` and `libs`, and only the game
  service and the offline app may import it.
- **The replay service and the keys service have a module each,** so neither one's program holds the
  game's code.
- **An owner is a memory of one avatar's play, and the one place that writes it.** SQLite runs each
  transaction to its end, and that alone takes requests in turn. `run` answers with a promise, so
  that saves can later share one write to disk.
- **Assumes Fly starts a machine again only after a failure code,** with its restart policy set to
  `on-failure`, as its documentation says. Before building on it, the builder ends a test machine
  with code 0 and then 1. If it restarts after 0, a replaced copy waits until it is stopped.
- **Assumes a thread can kill a Bun process whose main thread is stuck.** Step 1 tests it. If it
  can't, the start script runs the service as a child and watches it from there.

## Accepted risks

- **While the web service restarts, no call lands.** Players see that trade and loot wait. Fights go
  on, and devices send their play once it is back.
- **A fight that kills a copy of the replay service takes that copy's other fights with it.** They
  are tried again, and their avatars' pay comes late.

## Builder decides

- Ports, setting names and the wording of a refusal.

## Out of scope

- Volumes, the order of a release and undoing one, copies and restores, alerts, how features store
  rows, and how a player signs in. Each has a design of its own.
