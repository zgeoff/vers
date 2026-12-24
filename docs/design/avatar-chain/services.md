# Run the five services

The five services in [the page](./architecture.md#the-services) and the web service in front of them
start in any order, and keep working as far as they can while another is down. This design settles
how each one starts and stops, who may save, how they call each other, which secrets each holds, and
how the same code runs offline.

## Shape

```mermaid
flowchart LR
  D["device"] -->|"every call"| W["web"]
  W -->|"player token"| G["game"]
  W -->|"player token"| F["features"]
  W -->|"sign in, sign a yes"| A["accounts"]
  F -->|"pay, read reports"| G
  A -->|"whose avatar is it?"| G
  G -->|"one fight"| C["checker"]
  G -->|"one key"| K["keys"]
```

An arrow points from the caller to the service it calls. No other calls exist between them.

`game`, `features` and `accounts` each run as one copy, because each has a file. `checker` and
`keys` have none, so they can run as several. `web` has none either, and is the one public address.
It serves the page, and passes a device's calls on to `game`, `features` and `accounts`. Devices
can't reach `checker` or `keys` at all.

## Contracts

### Starting and stopping

```ts
// services/game, in main.ts. Every service has this shape, and only main.ts builds adapters
const settings = readGameSettings(environment);
// → { kind: 'settings', … } | { kind: 'refused', field: 'CHECKER_URL', message: 'is not a URL' }
const adapters = { link, file, checker, signer, keys };
const service = await startGame({ ...adapters, limits, dayLimitMs, random, clock: systemClock });

// modules/play: delivery, owners, settling and reports. The offline app calls startGame too
interface GameParts {
  readonly link: Link; // over HTTP, or to the page
  readonly file: SQLiteFile; // the SQLite design's, open and migrated
  readonly checker: Checker;
  readonly signer: Pick<LedgerPorts, 'isSigned'>; // whether accounts signed a yes
  readonly keys: LootKeys;
  readonly limits: FeatureLimits; // of every feature in this build
  readonly dayLimitMs: number | null; // the most play that an account can save up. Null offline: no limit
  readonly random: (byteCount: number) => Uint8Array; // the platform's own, for new IDs and map seeds
  readonly clock: Clock;
}

interface Link {
  // checks who is calling, then passes the call on. The promise resolves once it takes calls
  readonly open: (calls: GameCalls) => Promise<{ readonly stop: () => Promise<void> }>;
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
  readonly replaced: Promise<void>; // resolves once a newer copy has started
}
```

Settings hold the ports, the addresses of other services, the public keys, and `fightsAtOnce`, which
is how many threads the checkers have between them. The kit for features has a `startFeatures` of
the same shape.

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

### Calls between services

Each interface is a port in the module that calls it. An adapter reaches the service over oRPC.

```ts
// no reply came, so the work may or may not have been done. Send the same call again
interface Unknown {
  readonly kind: 'unknown';
}

// modules/play → checker
interface Checker {
  readonly play: (fight: FightToCheck) => Promise<Proof>;
  // plays a new file's shared chains before any player gets it
  readonly playChains: (source: string, chains: FileResults['chains']) => Promise<ChainsAnswer>;
}

type ChainsAnswer =
  | Unknown
  | { readonly kind: 'busy' | 'match' | 'stopped' }
  | { readonly kind: 'differs'; readonly chain: string }; // its name

interface FightToCheck {
  readonly settled: SettledState; // the avatar after the last settled entry
  readonly entry: PlayedEntry; // with its steps and the facts it names
  readonly rulesFile: { readonly hash: string; readonly source: string };
  readonly stageKey: Uint8Array | null; // null unless the entry closes a stage
}

type Proof =
  | Unknown
  | { readonly kind: 'busy' } // every thread has a fight
  | { readonly kind: 'differs'; readonly differences: ReadonlyArray<Difference> }
  | {
      readonly kind: 'proved';
      readonly state: SettledState;
      readonly figures: ReadonlyArray<Figure>;
      readonly items: ReadonlyArray<Item>; // rolled with the stage's key
    }
  | { readonly kind: 'stopped'; readonly reason: 'crashed' | 'deadline' | 'file-broken' };

// modules/play → keys. 32 bytes each, by the formats design
interface LootKeys {
  readonly readStageKey: (avatarID: AvatarID, closingEntryID: string) => Promise<Uint8Array>;
  readonly readCraftKey: (avatarID: AvatarID, burntItemID: ItemID) => Promise<Uint8Array>;
  readonly readNodeKey: (avatarID: AvatarID, nodeID: string) => Promise<Uint8Array>; // to reveal it
}

// services → game. features uses all of it, and accounts uses readAccountID alone
interface CallsToGame {
  readonly openLedger: (feature: string) => FeatureLedger; // the ledger design's, for one feature
  readonly readReports: (after: number, limit: number) => Promise<ReportPage | Unknown>;
  readonly readAccountID: (avatarID: AvatarID) => Promise<AccountAnswer>;
}

interface ReportPage {
  readonly kind: 'reports';
  readonly reports: ReadonlyArray<Report>; // play's alone, in the order they were saved
  readonly last: number; // pass it as the next call's after
}

type AccountAnswer =
  | Unknown
  | { readonly kind: 'found'; readonly accountID: AccountID }
  | { readonly kind: 'not-found' }; // or the avatar was deleted
```

The calls to the keys service and the reads in a feature's ledger have no `unknown` in their
answers, so an adapter throws `NoReplyError` for them. [The formats](./formats.md#the-keys) say how
each key is made.

### Checking the caller

```ts
// libs/caller. Tokens are signed with Ed25519 and checked with public keys, so no check needs a call.
// accounts signs a player's, for 5 minutes. A service signs its own, for 1 minute and one other service
const caller = await verifyCaller(request, { publicKeys, to: 'game', nowMs });

type Caller =
  | { readonly kind: 'player'; readonly accountID: AccountID; readonly sessionID: string }
  | { readonly kind: 'refused' }
  | { readonly kind: 'service'; readonly from: CallingService };

// operator is an agent's CLI. publisher makes content live, and release makes a rules file live. Those
// two can do nothing else
type CallingService = 'accounts' | 'features' | 'game' | 'operator' | 'publisher' | 'release';

interface PublicKeys {
  readonly players: ReadonlyArray<string>; // accounts' keys for player tokens
  readonly yeses: ReadonlyArray<string>; // accounts' keys for a signed yes
  readonly services: Readonly<Record<CallingService, ReadonlyArray<string>>>;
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
- The game doesn't wait for a fight at the checker. Its entry stays unpaid, so the next copy finds
  it.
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
  then be old. Rules versions and an account's sign-in number belong to no avatar, and are written
  with no owner.
- An owner remembers play, and never anything in the ledger. A sale changes the ledger with no
  owner.
- When `work` throws or the save is refused, nothing is saved, and the owner forgets what it knew.
- An owner that has had no request for 1 minute is dropped. It has nothing left to save.
- Work that waits, such as asking for a key or a fight, runs before `run`. Inside `run`, it checks
  again whatever it relied on.

**Settling:**

- A pass settles an avatar's next unpaid entry. One avatar has one pass at a time, and at most
  `fightsAtOnce` run. The avatar that has waited longest goes first.
- The settler, in `modules/play`, runs the page's sketch as one pass. It starts one for every avatar
  with an unpaid entry and no hold when the game starts, then only after a delivery, the end of a
  hold or a timer. Nothing polls.
- `busy` waits 1 second. `unknown` and `NoReplyError` wait 10 seconds, then twice as long each time,
  up to 5 minutes. [The proving design](./proving.md#constraints) has the waits after `stopped`, and
  what a hold does.

**Calls:**

- Every call between services is safe to send again. The ledger's batch key makes a payment happen
  once, and the others change nothing.
- An adapter sends each call once and never retries. The loop that asked does, and a player's call
  passes `unknown` back, so that the device sends the same key again.
- An adapter gives up after 2 seconds with no reply from `keys`, 5 from the game and 35 from the
  checker, and when it can't connect. The checker plays a fight that differs twice, and gives each
  run 15 seconds.
- An adapter throws when the other service refuses its token or its input. That is a bug or a wrong
  setting, so an agent hears of it.
- The checker loads a rules file only when its bytes match its hash, and keeps it for the next
  fight. A thread that crashed or passed its deadline is never used again.
- Every call carries the trace header, so one trace covers a tap and all that it caused.
- The game and the features service are built with the same list of features. The game refuses a
  feature that isn't in its list, so a release starts the game first.

**Who may call:**

- The players' port takes player tokens alone, and the services' port service tokens alone. Each
  call from a service also lists who may make it. The checker and the keys service take `game`
  alone. The game takes `features`, and these for some calls alone:
  - `accounts`, for `readAccountID`;
  - `operator`, for [the holds](./proving.md#held-avatars) and for reading content;
  - `publisher`, for [`publishContent`](./workshop.md#the-port-and-the-wiring);
  - `release`, for [`addVersion`](./rules-versions.md#the-bucket-and-the-table) with no content.
- No service has the last three keys. Agents and the owner read theirs from 1Password, and the
  release job has its own. All three reach the game's services' port over the private network,
  because the web service passes nothing on to that port.
- A device sends every call to the web service, with the player token in the `Authorization` header.
  The web service passes the call and its answer on unchanged, and checks nothing: each service
  checks the token itself. It never repeats a call. It passes the session's cookie to `accounts`
  alone.
- `accounts` keeps the session in a cookie that page code can't read. A device swaps it for a player
  token, and asks for the next one a minute before that runs out.
- A player's call names an avatar, and the service checks that the account in the token owns it. The
  game reads that from its own file. The features service asks `readAccountID`, and remembers the
  answer, because an avatar never changes account.
- `accounts` signs a yes only for a live session, whose account owns the avatar. It learns the owner
  as the features service does. [The ledger design](./ledger.md#a-players-yes) has what it signs.

**Secrets:**

| Service    | Holds                                                                                              |
| ---------- | -------------------------------------------------------------------------------------------------- |
| `game`     | Its signing key, and the key to the bucket for its file's copies                                   |
| `features` | Its signing key, the bucket's key, and any key that one feature needs for an outside system        |
| `accounts` | Three signing keys, for player tokens, a yes and its own calls, the bucket's key and the email key |
| `keys`     | The loot key roots                                                                                 |
| `checker`  | None                                                                                               |
| `web`      | None                                                                                               |

- Each service reads only its own secrets, apart from its settings. A public key is a setting.
- Every service but the checker, `web` included, also holds the key that sends its telemetry. The
  checker writes its log to standard output, and the game counts its answers.
- To replace a signing key, add the new public key everywhere, change the private one, then remove
  the old public key.

## When a service is down

Play on the device never stops, for as long as [the day's limit](./delivery.md#constraints) allows.

| Down       | What waits                                                        | What still works                                   | How it catches up                                       |
| ---------- | ----------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------- |
| `game`     | Delivery, loot, crafting, reveals, a new yes and every payment    | Fights on revealed nodes, sign-in, reading a quest | Devices send unsent play, and features read on          |
| `checker`  | XP, loot and reports                                              | Delivery, sales, crafting                          | The settler tries each avatar again                     |
| `keys`     | The same, and crafting and reveals                                | Delivery, sales                                    | The same                                                |
| `features` | Quests, the market and guilds                                     | Fights, delivery, pay                              | Each feature reads on from its last report              |
| `accounts` | Sign-in, a new yes, and every call once the player token runs out | Everything else, for up to 5 minutes               | Devices ask for a token again, then send what they hold |
| `web`      | Every call of a device, and a first visit                         | Fights, in an open game or one the browser kept    | Devices send unsent play                                |

- A screen says which part waits, and never shows an empty list in its place.
- A feature that throws is logged and tried again, and stops no other. One that never returns stops
  the features service until the watching thread kills it, and stops no fight.

## Completely offline

The page starts two workers. Each one calls the same start function as a service, and gets its calls
through a `MessagePort`.

- The game's worker calls `startGame` on `game.db`, with the checker and the keys as adapters in it.
- The features worker calls `startFeatures` on `features.db`, with the solo features alone.
- Fights run in the same fight worker as online. `signer-yes` has two ends: the page's gives every
  yes, and the game's accepts it.

```ts
// apps/offline, in the game's worker. Its five adapters and its day's limit are all that differs
const offlineGame = await startGame({
  link: pageLink, // names one account, made with the save, for every call
  file: browserFile,
  checker: trustingChecker,
  signer: yesSigner, // its isSigned is always true
  keys: savedKeys, // from the root in the save
  limits,
  dayLimitMs: null, // time away never runs out
  random,
  clock: systemClock,
});
await offlineGame.addVersion(builtInVersion); // the one rules file and content that the app carries
```

- [The proving design](./proving.md#constraints) says what the trusting checker takes as true.
- The page asks each worker for its health. It ends a features worker that hasn't answered for 10
  seconds while the game's worker has, and starts another.
- Only `apps/offline` imports these adapters, as [the walls](./walls.md#lint-rules) check. One of
  them online would let a player claim anything.

## Tests

A small copy with a pretend fight was killed at random and replaced by a newer copy, and paid each
entry once. The whole design has not run. Write these against the real services:

| Case                                                                 | What must hold                                                         |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| The game is killed after each step of a pass                         | The entry is paid once                                                 |
| A reply to each call is lost                                         | The next try gives the same result, and nothing is paid twice          |
| Two copies of the game open one file                                 | The first stops with code 0, and stays stopped                         |
| A takeover lands while a fight is being checked                      | The pass answers `moved`, and pays nothing                             |
| `work` throws after it has written                                   | Nothing is saved, and the next request reads the file                  |
| A sale of an avatar's item lands between two of its owner's requests | The second request sees the sale                                       |
| Each service in turn is stopped for 10 minutes                       | The table above holds, and all is paid after it returns                |
| One feature loops for ever                                           | No fight waits, and the features service starts again                  |
| Every pair of caller and service                                     | A token for another service, a player's token or an old one is refused |
| A player names another account's avatar                              | Both `game` and `features` refuse                                      |
| The checker's environment and files are listed                       | They hold no secret                                                    |

## Build steps

1. **Start five services.** Add each `main.ts`, the start functions, settings, health calls and
   `libs/caller`, and the test that starts them all in one process, on a simulated clock. Plant a
   loop, and see the watching thread kill the service.
2. **Add owners and the process number,** on [the SQLite design's](./sqlite.md) opener. Test them on
   a table of one number for each avatar, before any play exists.
3. **Settle play.** Add the settler, the checker and the keys service, with
   [proving's first step](./proving.md#build-steps). Run the first four rows of the tests on real
   processes.
4. **Start the offline app** with the same start functions.

## Designer's calls and assumptions

- **`modules/play` holds the game's own code.** The offline app can't import a service, so the code
  can't live in `services/game`. It may import `replayed`, `ledger` and `libs`, and only the game
  service and the offline app may import it.
- **Devices send every call through the web service,** so that one address is public, and no service
  needs rules for a browser on another site. Turned down: a public address for each of three
  services.
- **A player token is checked with no call,** so `accounts` can restart unseen. Turned down: asking
  `accounts` on every call, which would stop delivery with it.
- **The features service has one token, and states which feature pays.** All features share a
  process, so a token for each would protect nothing, and every new feature would need a secret.
- **An owner is a memory of one avatar's play, and the one place that writes it.** SQLite runs each
  transaction to its end, which alone takes requests in turn. `run` answers with a promise, so that
  saves can later share one write to disk.
- **Assumes Fly starts a machine again only after a failure code,** with its restart policy set to
  `on-failure`, as its documentation says. Before building on it, the builder ends a test machine
  with code 0 and then 1. If it restarts after 0, a replaced copy waits until it is stopped.
- **Assumes a thread can kill a Bun process whose main thread is stuck.** Step 1 tests it. If it
  can't, the start script runs the service as a child and watches it from there.

## Accepted risks

- **A session that was ended can still call for up to 5 minutes.** It reaches a player whose device
  was taken. It can't sign a yes, so nothing leaves the avatar, and a takeover ends its play at
  once.
- **While the web service restarts, no call lands.** Players see that trade and loot wait. Fights go
  on, and devices send their play once it is back.
- **A fight that kills the whole checker takes the others in flight with it.** They are tried again,
  and their avatars' pay comes late.

## Builder decides

- Ports, setting names, the wording of a refusal, and how the game picks a checker.

## Out of scope

- Volumes, the order of a release and undoing one, copies and restores, alerts, how features store
  rows, and how a player signs in. Each has a design of its own.
