# What the services ask each other

This design sets out each call between [the services](./services.md), how a service knows who is
calling, and which secrets each one holds. The game's `contract.ts`, in `modules/play`, has every
type below but those marked `libs/caller`. Every other service may import it, and an adapter for
each port sends the call over oRPC.

## Contracts

### Calls between services

```ts
// libs/caller. No reply came, so the work may or may not have been done. Send the same call again
interface Unknown {
  readonly kind: 'unknown';
}

// modules/play → replay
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

// modules/play → keys
interface LootKeys {
  readonly readStageKey: (avatarID: AvatarID, closingEntryID: string) => Promise<KeyAnswer>;
  readonly readCraftKey: (avatarID: AvatarID, burntItemID: ItemID) => Promise<KeyAnswer>;
  readonly readNodeKey: (avatarID: AvatarID, nodeID: string) => Promise<KeyAnswer>; // to reveal it
}

// libs/caller, because the ledger's port gives it too
type KeyAnswer = Unknown | { readonly kind: 'key'; readonly key: Uint8Array }; // 32 bytes

// the game's link → accounts
interface Sessions {
  readonly readSession: (
    sessionID: string,
  ) => Promise<Unknown | { readonly kind: 'ended' | 'live' }>;
}

// services → game. features uses all of it, and accounts uses readAccountID alone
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
// accounts signs a player's, for 5 minutes, and both game and features take it. A service signs its
// own, for 1 minute and one other service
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

**Calls:**

- Every call between services is safe to send again. The ledger's batch key makes a payment happen
  once, and the others change nothing.
- An adapter sends each call once and never retries. The loop that asked retries, and a player's
  call passes `unknown` back, so that the device sends the same key again.
- An adapter gives up when it can't connect, and after 2 seconds with no reply from `keys`, 5 from
  the game and 35 from the replay service. The replay service plays a fight that differs twice, and
  gives each run 15 seconds.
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
  service and the keys service take `game` alone. `accounts` takes `game` for `readSession`. Its
  players' port takes the session's cookie, and never a token. The game takes `features`, and takes
  these callers for some calls alone:
  - `accounts`, for `readAccountID`;
  - `operator`, for [the holds](./proving.md#held-avatars) and for reading content;
  - `publisher`, for [`publishContent`](./workshop.md#the-port-and-the-wiring);
  - `release`, for [`addVersion`](./rules-versions.md#the-bucket-and-the-table) with no content.
- No service has the last three keys. Agents and the owner read theirs from 1Password, and the
  release job has its own. All three reach the game's services' port over the private network,
  because the web service passes nothing on to that port.
- A device sends every call to the web service, with the player token in the `Authorization` header.
  `/api/game/`, `/api/features/` and `/api/accounts/` each lead to that service's players' port, and
  the rest of the path goes on unchanged. The web service passes the call and its answer on
  unchanged. It checks no token, because each service does. It keeps today's limits on how many
  calls one address makes in a minute, in memory, and has [a lower one](./accounts.md#constraints)
  for signing in. It never repeats a call. It passes the session's cookie to `accounts` alone.
- `accounts` keeps the session in a cookie that page code can't read. A device swaps it for a player
  token, and asks for the next one a minute before that runs out.
- A player's call names an avatar, and the service checks that the account in the token owns it. The
  game reads that from its own file. The features service asks `readAccountID`, and remembers the
  answer, because an avatar never changes account.
- `accounts` signs a yes only for a live session, whose account owns the avatar. It asks
  `readAccountID` for every yes and remembers nothing, so a deleted avatar gets none.
  [The ledger design](./ledger.md#a-players-yes) has what it signs.
- `createSignInNumber`, `takeDevice` and `deleteAvatar` need a live session, and not only a token
  that hasn't run out. The game's link asks `readSession` before it passes the call on. It answers
  `UNAUTHORIZED` for an ended session, and `SERVICE_UNAVAILABLE` when no reply comes. An offline
  save has no session, so the page's link asks nothing.

**Secrets:**

| Service    | Holds                                                                                              |
| ---------- | -------------------------------------------------------------------------------------------------- |
| `game`     | Its signing key, and the key to the bucket for its file's copies                                   |
| `features` | Its signing key, the bucket's key, and any key that one feature needs for an outside system        |
| `accounts` | Three signing keys, for player tokens, a yes and its own calls, the bucket's key and the email key |
| `keys`     | The loot key roots                                                                                 |
| `replay`   | None                                                                                               |
| `web`      | None                                                                                               |

- Each service reads only its own secrets, apart from its settings. A public key is a setting.
- Every service but the replay service, `web` included, also holds the key that sends its telemetry.
  The replay service writes its log to standard output, and the game counts its answers.
- To replace a signing key, add the new public key everywhere, change the private one, then remove
  the old public key.

## Tests

Run these against the real services, as with the rest of [the services' tests](./services.md#tests):

| Case                                                  | What must hold                                                         |
| ----------------------------------------------------- | ---------------------------------------------------------------------- |
| Every pair of caller and service                      | A token for another service, a player's token or an old one is refused |
| A player names another account's avatar               | Both `game` and `features` refuse                                      |
| The replay service's environment and files are listed | They hold no secret                                                    |
| A session has ended, and its token hasn't run out     | It can't get a sign-in number, take the account or delete an avatar    |
| A reply to each call is lost                          | The next try gives the same result, and nothing is paid twice          |

## Designer's calls

- **Devices send every call through the web service,** so that one address is public, and no service
  needs rules for a browser on another site.
- **A player token is checked with no call,** so `accounts` can restart unseen. The game asks
  `accounts` before the three calls that can take an account away, because an ended session could
  otherwise use them.
- **The features service has one token, and states which feature pays.** All features share a
  process, so a token for each would protect nothing, and every new feature would need a secret.

## Accepted risks

- **A session that was ended can still read, and send play, for up to 5 minutes.** This affects a
  player whose device was taken. It can't sign a yes, take the account or delete an avatar, and a
  takeover ends its play at once.

## Builder decides

- How the game picks a copy of the replay service, and the oRPC paths.
