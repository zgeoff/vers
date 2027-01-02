# What the services ask each other

This design sets out each call between [the services](./services.md), how a service knows who is
calling, and which secrets each one holds. Each API is one oRPC contract of zod schemas in a lib of
its own, with a committed snapshot that CI compares. The module that calls a service declares the
port, and one small typed client fills it.

## Contracts

| Contract                             | Who calls it                                                               | Client                                                                                    |
| ------------------------------------ | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `device-contract`                    | The game client. The device's side answers it                              | A message port, or lines of JSON                                                          |
| `game-contract`                      | The device, the features service and the operators' tools                  | `device-http`, `game-http`                                                                |
| `feature-contract`                   | The device. The contract's one call carries a call to any feature          | `device-http`                                                                             |
| `shop-contract`, and one per feature | That feature's screen                                                      | None. `feature-contract` carries the call, and the kit checks what it holds               |
| `replay-contract`, `keys-contract`   | The game                                                                   | `replay-http`, `keys-http`                                                                |
| `accounts-contract`                  | The web service, and the game for `readSession`                            | `accounts-http`                                                                           |
| `workshop-contract`                  | [The workshop's](./workshop.md) CLI and page                               | None. Each app runs the router, and the page asks its local server for drafts and content |
| `ledger-contract`                    | Nobody. It holds the item, the moves and the answers, and others import it | None                                                                                      |

A CLI needs no client of its own, because its commands are generated from the contract. Two things
cross as plain JSON: what an entry of the avatar's history says, and the game's content. Each rules
version decides their shape and checks them, and several versions run at once.

### Calls between services

```ts
// libs/caller. No reply came, so the work may or may not have been done. Send the same call again
interface Unknown {
  readonly kind: 'unknown';
}

// modules/play → replay. In libs/replay-contract
interface Replay {
  readonly play: (fight: FightToReplay) => Promise<Proof>;
  // plays a new file's shared chains before any player gets it
  readonly playChains: (
    rulesFile: RulesSource,
    chains: FileResults['chains'],
  ) => Promise<ChainsAnswer>;
}

type ChainsAnswer =
  | Unknown
  | { readonly kind: 'busy' | 'match' | 'stopped' }
  | { readonly kind: 'differs'; readonly chain: string }; // its name

interface RulesSource {
  readonly hash: string; // of the source
  readonly source: string;
}

interface FightToReplay {
  readonly settled: SettledState; // the avatar after the last settled entry
  readonly entry: PlayedEntry; // with its steps and the facts it names
  readonly rulesFile: RulesSource;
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
      readonly drops: ReadonlyArray<Drop>; // rolled with the stage's key. The game checks their marks
    }
  | { readonly kind: 'stopped'; readonly reason: 'crashed' | 'deadline' | 'file-broken' };

// modules/play → keys. In libs/keys-contract
interface LootKeys {
  readonly readStageKey: (avatarID: AvatarID, closingEntryID: string) => Promise<KeyAnswer>;
  readonly readCraftKey: (avatarID: AvatarID, burntItemID: ItemID) => Promise<KeyAnswer>;
  readonly readNodeKey: (avatarID: AvatarID, nodeID: string) => Promise<KeyAnswer>; // to reveal it
}

// libs/caller, because the ledger's port gives it too
type KeyAnswer = Unknown | { readonly kind: 'key'; readonly key: Uint8Array }; // 32 bytes

// the game → accounts
interface Sessions {
  readonly readSession: (input: {
    readonly accountID: AccountID;
    readonly sessionID: string;
  }) => Promise<
    Unknown | { readonly kind: 'ended' } | { readonly kind: 'live'; readonly isQA: boolean }
  >;
}

// modules/feature → game. In libs/game-contract
interface CallsToGame {
  readonly openLedger: (feature: string) => FeatureLedger; // the ledger design's, for one feature
  readonly openAvatarLedger: (avatarID: AvatarID) => AvatarLedger; // what one avatar has
  readonly readCompletion: (
    feature: string,
    avatarID: AvatarID,
    key: string,
  ) => Promise<Completion>;
  readonly readReports: (after: number, limit: number) => Promise<ReportPage | Unknown>;
  readonly readAccountID: (avatarID: AvatarID) => Promise<AccountAnswer>;
  readonly readAvatarID: (name: string) => Promise<AvatarAnswer | Unknown>;
  readonly readItemContent: () => Promise<ItemContent>; // the live content's items and recipes
}

type Completion =
  | { readonly kind: 'completed'; readonly receipt: Extract<LedgerAnswer, { kind: 'done' }> }
  | { readonly kind: 'absent' }
  | Unknown;

interface ReportPage {
  readonly kind: 'reports';
  readonly reports: ReadonlyArray<Report>; // play's alone, in the order they were saved
  readonly last: number; // pass it as the next call's after
}

type AccountAnswer =
  | Unknown
  | { readonly kind: 'found'; readonly accountID: AccountID }
  | { readonly kind: 'not-found' }; // or the avatar was deleted

type AvatarAnswer =
  | { readonly kind: 'found'; readonly avatarID: AvatarID }
  | { readonly kind: 'not-found' }; // no avatar has the name now
```

The game accepts only the operations of the requested ledger.

The kit binds the feature and the calling avatar after checking ownership. The caller gets only
`readCompletion(key)`. The game looks up the feature and key together. It returns the original
receipt only when the recorded moves require exactly one signer and that signer is the caller. Extra
consents confer no access. The game returns `absent` only when it confirms there is no row. On
`unknown`, keep the offer pending and retry the read. Never price a new sale while the result is
uncertain.

Other ledger reads have no `unknown` in their answer. When no reply comes, the adapter throws
`NoReplyError`. The kit alone catches it: it answers a player's call with `unknown`, and tries
background work again. [The formats](./formats.md#the-keys) say how each loot key is made.

### Checking the caller

```ts
// libs/caller. Tokens are signed with Ed25519 and checked with public keys, so no check needs a call.
// accounts signs a player's, as the accounts design says. A service signs its own, for 1 minute and
// one other service. The check takes a token from a clock up to 5 seconds ahead
const caller = await verifyCaller(request, { publicKeys, to: 'game', nowMs });

type Caller =
  | {
      readonly kind: 'player';
      readonly accountID: AccountID;
      readonly sessionID: string;
      readonly use: TokenUse; // 'play', or the one call that an account token is for
    }
  | { readonly kind: 'refused' }
  | { readonly kind: 'service'; readonly from: CallingService; readonly player?: ActingPlayer };

// whom the web service acts for. The session is null while the player signs in. Only the web
// service's tokens for accounts carry one
interface ActingPlayer {
  readonly accountID: AccountID;
  readonly sessionID: string | null;
}

// operator is an agent's CLI, and release checks the live content and makes a rules file live
type CallingService = 'features' | 'game' | 'operator' | 'release' | 'web';

interface PublicKeys {
  readonly players: ReadonlyArray<string>; // accounts' keys for player tokens
  readonly yeses: ReadonlyArray<string>; // accounts' keys for a signed yes
  readonly services: Readonly<Record<CallingService, ReadonlyArray<string>>>;
}
```

## Constraints

**Calls:**

- Every call between services is safe to send again. A repeated write answers as the first did. The
  ledger's batch key does that for a payment. A repeated `createAppCode` gives another code instead,
  because the file holds only a hash of the first, and the first swap ends both. A repeated publish
  or release gets `stale` and adds nothing. A repeated `resetTestAccount` starts the avatars again.
- An adapter sends each call once and never retries. The loop that asked retries, and a player's
  call passes `unknown` back, so that the device sends the same key again.
- An adapter gives up when it can't connect, and after 2 seconds with no reply from `keys`, 5 from
  the game or accounts, and 35 from the replay service. The replay service plays a fight that
  differs twice, and gives each run 15 seconds. The operator and the release give the game 40
  seconds, because it waits for the replay service before it adds a version.
- An adapter throws when the other service refuses its token or its input. That is a bug or a wrong
  setting, so an agent hears of it.
- The replay service loads a rules file only when its bytes match its hash, and keeps it for the
  next fight. A thread that crashed or passed its deadline is never used again.
- Every call carries the trace header, so one trace covers a tap and all that it caused.
- The game and the features service are built with the same list of features. The game refuses a
  feature that isn't in its list, so a release starts the game first.

**Who may call:**

- The players' port of `game` and of `features` takes player tokens alone, and each services' port
  takes service tokens alone. Each call from a service also lists who may make it. The replay
  service and the keys service take `game` alone. `accounts` takes `web`, and `game` for
  `readSession` alone. The game takes `features`, and takes these callers for some calls alone:
  - `operator`, for [the holds](./proving.md#held-avatars),
    [the settled fights](./proving.md#the-cheat-detector), reading a rules file, and reading and
    [publishing content](./workshop.md#publishing);
  - `release`, for reading content, and for [`addVersion`](./rules-versions.md#the-tables);
  - `web`, for making and resetting
    [a test account's avatars](../../architecture/services/auth.md#qa-seeding-route).
- No service has the keys of `operator` and `release`. Agents and the owner read the operator's from
  1Password, and the release job has its own. Both reach the game's services' port over the private
  network, because the web service passes no outside call on to that port.
- A device sends every call for the game and the features to the web service, with the player token
  in the `Authorization` header. `/api/game/` and `/api/features/` each lead to that service's
  players' port, and the rest of the path goes on unchanged. The web service answers
  [the routes under `/api/accounts/`](./accounts.md#the-web-services-two-routes) itself, and
  [the desktop's swap](./accounts.md#signing-in-from-the-desktop-app). The web service passes on the
  call's body with the headers that a service reads, and gives back the answer. It checks no token,
  because each service does. It limits how many calls one address makes in a minute, and allows the
  fewest for signing in. Leave room for two accounts that play from one address. It never repeats a
  call.
- A player's call names an avatar, and the service checks that the account in the token owns it. The
  game reads that from its own file. The features service asks `readAccountID`, and remembers the
  answer, because an avatar never changes account.
- `createSignInNumber`, `takeDevice`, `leaveDevice` and `deleteAvatar` need an account token and a
  live session. The game asks `readSession` before it passes the call on. It answers `UNAUTHORIZED`
  for an ended session, and `SERVICE_UNAVAILABLE` when no reply comes. A completely offline game has
  no session, and asks nothing.

**Secrets:**

| Service    | Holds                                                                                    |
| ---------- | ---------------------------------------------------------------------------------------- |
| `game`     | Its signing key                                                                          |
| `features` | Its signing key, and any key that one feature needs for an outside system                |
| `accounts` | [Two signing keys](./accounts.md#the-keys), the key for session tokens and the email key |
| `keys`     | The loot key roots                                                                       |
| `replay`   | None                                                                                     |
| `web`      | Its signing key, and the keys that seal its cookies                                      |

- Each service reads only its own secrets, apart from its settings. A public key is a setting.
- Every service but the replay service, `web` included, also holds the key that sends its telemetry.
  The replay service writes its log to standard output, and the game counts its answers.
- A service that keeps a file also holds the key for where its copies go.
- [How to replace a signing key](./accounts.md#the-keys) is with the keys.

## Tests

Run these against the real services, as with the rest of [the services' tests](./services.md#tests):

| Case                                                  | What must hold                                                         |
| ----------------------------------------------------- | ---------------------------------------------------------------------- |
| Every pair of caller and service                      | A token for another service, a player's token or an old one is refused |
| A player names another account's avatar               | Both `game` and `features` refuse                                      |
| The replay service's environment and files are listed | They hold no secret                                                    |
| A session has ended, and its token hasn't run out     | It can't get a sign-in number, take the account, leave or delete       |
| A reply to each call is lost                          | The next try gives the same result, and nothing is paid twice          |

## Designer's calls

- **Devices send every call through the web service,** so that one address is public, and no service
  needs rules for a browser on another site.
- **A player token is checked with no call,** so `accounts` can restart unseen. The game asks
  `accounts` before the four calls that can take an account or its play away, because an ended
  session could otherwise use them.
- **The features service has one token, and states which feature pays.** All features share a
  process, so a token for each would protect nothing, and every new feature would need a secret.

## Accepted risks

- **A session that was ended can still read, and send play, for up to 5 minutes.** This affects a
  player whose device was taken. It can't sign a yes, take the account or delete an avatar, and a
  takeover ends its play at once.

## Builder decides

- How the game picks a copy of the replay service, and the oRPC paths.
