# Sign players in and sign their yes

The accounts service owns sign-in. Its forms, passwords, two-factor codes, step-up checks, takeover,
cookies, refresh, limits and emails work as [the sign-in doc](../../architecture/services/auth.md)
describes them. This design covers the three calls, two routes and desktop sign-in that the game
adds to them. The service holds no device, play or goods, and a completely offline game never uses
it.

## Signing in, and selling an item

```mermaid
sequenceDiagram
  participant D as device's side
  participant W as web
  participant A as accounts
  participant F as features
  participant G as game
  D->>W: readToken, with the session's cookie
  W->>A: readToken, with the refresh token
  A-->>D: a play token, for 5 minutes
  D->>F: a sale, with the token
  F-->>D: the key and the moves
  D->>W: signYes, once the player agrees
  W->>A: signYes
  A-->>D: the yes, with the account's ID in it
  D->>F: the same sale, with the yes
  F->>G: submit
```

## Contracts

### One service

`services/accounts` holds the session, user, verification and email code, and is the only thing that
runs it. `libs/accounts-contract` holds the sign-in's calls in four groups, and these three:

```ts
// libs/accounts-contract
await accounts.readToken({ refreshToken, use: 'play' }); // for the web service
// → { kind: 'token', token, accountID, expiresAtMs } | { kind: 'signed-out' }
await accounts.signYes({ refreshToken, by: avatarID, feature: 'shop', key: 'shop-12', moves }); // the same
// → { kind: 'signed', consent } | { kind: 'signed-out' }
await accounts.readSession({ accountID, sessionID }); // for the game
// → { kind: 'live', isQA } | { kind: 'ended' } | { kind: 'unknown' }, when no reply came
// isQA is true for an account whose email is at qa.versidle.com
```

- Each caller has a list of the calls that it may make. The web service has every call but
  `readSession`, and the game has that one alone.
- Each write to `accounts.db` is one transaction. The email queue is a table with a loop in the
  service. One machine always runs the loop, and no other machine can open the file, so the loop is
  the only sender.
- The first message in the queue is sent at once. `adapters/mail-resend` sends it, with the row's ID
  as Resend's idempotency key, so that a player gets one copy.

### The player token

A **play token** lets the device use the game and the features. An **account token** covers a call
that could throw play away. Both are JWTs, signed with Ed25519, and
[`verifyCaller`](./service-calls.md#checking-the-caller) checks both.

```ts
// libs/caller. The accounts service and the test signer both sign through it
const token = await signPlayerToken({ accountID, sessionID, use: 'play', nowMs }, tokenKey);

type TokenUse = 'play' | AccountCall;
type AccountCall = 'createSignInNumber' | 'deleteAvatar' | 'leaveDevice' | 'takeDevice';

interface PlayerTokenClaims {
  readonly iss: 'accounts';
  readonly aud: ReadonlyArray<'features' | 'game'> | 'game-account'; // both for play, or an account token
  readonly call?: AccountCall; // the one call that an account token is for
  readonly sub: AccountID;
  readonly sid: string; // the session's ID, which is no secret
  readonly iat: number; // in seconds, as the JWT standard has it
  readonly exp: number; // 300 seconds after iat for play, and 60 for an account token
}

// the ID goes in a JWT's header, and says which key signed it. The check tries each public key
interface SigningKey {
  readonly id: string;
  readonly privateKey: CryptoKey;
}
```

The game refuses a play token for the four calls, and an account token for any call that it doesn't
name.

### The web service's two routes

The device's side calls these. They come before the forwarder, because they open the cookie.

```http
POST /api/accounts/readToken?use=play
Cookie: <the session's>

200 { "kind": "token", "token": "eyJ…", "accountID": "…", "expiresAtMs": 1790000300000 }
200 { "kind": "signed-out" }

POST /api/accounts/signYes
Cookie: <the session's>
{ "by": "…", "feature": "shop", "key": "…", "moves": [ … ] }

200 { "kind": "signed", "consent": { … } }
200 { "kind": "signed-out" }
```

- `use` is one `TokenUse`. `readToken` takes no body.
- The web service opens the sealed cookie, renews nothing and writes no cookie. A background request
  therefore can't sign a player out or put an old session back.
- The accounts service checks for a verified, unexpired session. The refresh token must be the
  current one, or the last one within its two-minute grace. Any other gets `signed-out`, and deletes
  nothing.
- Refuse a request with a cookie whose `Origin` isn't the page's address, with 403.
- Answer with `Cache-Control: no-store`.
- Before reading a body, refuse one over 128 KiB for `signYes`, and any at all for `readToken`.
- The web service refuses to start without the accounts service's address.

### A yes

```ts
// libs/ledger-contract, beside writeYes. An Ed25519 signature of the text's UTF-8 bytes, as base64url
const text = writeYes({ accountID, by: avatarID, feature, key, moves, untilMs });
const signature = await signText(text, yesKey);
```

- The account's ID comes from the session, never from the page. The accounts service never asks
  whose avatar it is.
- The game finds the avatar's account in its own file, builds the text again and checks the
  signature against each of the public keys for a yes. A yes from another account, or for a deleted
  avatar, therefore fails.
- A yes lasts 5 minutes. A yes to list an item covers the listing's terms until the listing ends.
- The accounts service signs only the text that `writeYes` makes, with a key that signs nothing
  else. It doesn't judge the moves. [The ledger](./ledger.md#a-players-yes) does.
- The client asks for a yes in one place, outside every feature's folder. It draws the moves
  themselves, and no words from the feature, so a player agrees to what the ledger will do. No
  feature's screen calls `signYes`.
- A yes asks for no step-up code, because it covers one exact set of terms.

### The keys

| Key              | Signs                              | Fly app                 | Secret                     |
| ---------------- | ---------------------------------- | ----------------------- | -------------------------- |
| Player token key | Play tokens and account tokens     | `vers-service-accounts` | `PLAYER_TOKEN_SIGNING_KEY` |
| Yes key          | Yeses                              | `vers-service-accounts` | `YES_SIGNING_KEY`          |
| Game service key | The game's calls to other services | `vers-service-game`     | `SIGNING_KEY`              |

- All three are Ed25519. The game and the features service hold lists of public keys, and the
  accounts service holds the game's.
- To replace a key, add the new public key to every service that checks it, and confirm that each
  one runs with it. Swap the private key. Remove the old public key 5 minutes after its last
  signature.
- After a leak, remove the old public key from all of them at once.
- A service refuses to start when a list of public keys holds a private one.

### Signing in from the desktop app

The app signs in through the player's own browser, and the browser returns to a one-time address on
the same computer, as [RFC 8252](https://www.rfc-editor.org/rfc/rfc8252) asks.

```ts
// libs/accounts-contract
await accounts.createAppCode({ refreshToken, redirectAddress, challenge }); // for the web service
// → { kind: 'code', code } | { kind: 'signed-out' }
await accounts.swapAppCode({ code, redirectAddress, verifier }); // passed on for the app
// → { kind: 'session', session } | { kind: 'refused' }
```

1. The Bun program makes a secret and its S256 challenge (PKCE) and a random `state`. It listens on
   a loopback address alone, stops when the attempt ends, and opens the hosted sign-in in the
   system's browser.
2. The player signs in as usual. A page then asks before it signs in the app. The browser stays
   signed in.
3. The browser returns to the local address with the `state` and a code. The code lasts one minute,
   and is tied to the browser's session, that exact address and the challenge.
4. The program takes the callback only at that exact address, checks `state`, then swaps the code
   with its secret. In one write transaction, the accounts service checks that the browser's session
   is live, and puts a new app session in place of any older one. A takeover or a password reset
   therefore ends the code.
5. When the reply is lost, the same program can repeat the swap within that minute, and gets the
   same app session. Once either session has ended, the repeat is refused.

The program keeps the session in the system's keychain, and sends it in a header to the two routes
above at a fixed address. Those routes skip the `Origin` check for a request with that header and no
cookie. To sign out in the app, the device leaves first. The program then sends the same header to a
sign-out route, which ends that session alone. The web view gets no session and no token.

### The test signer

`testing/test-signer` stands in for the accounts service in tests that need no sign-in. It makes its
own key pairs, and signs with the same functions, so the game and the features service check real
tokens and real yeses.

```ts
const signer = await startTestSigner({ port, clock });
await startGameProcess({ publicKeys: signer.publicKeys, accountsURL: signer.url });

const ada = signer.startSession(); // → { accountID, sessionID }
const adasToken = await signer.createToken(ada, 'play');
const adasYes = await signer.signYes(ada, { by: avatarID, feature: 'shop', key: 'shop-12', moves });
signer.endSession(ada.sessionID); // readSession now answers ended
```

## Constraints

**The session:**

- An account has at most one session in a browser and one in the app. A new one replaces only the
  older one of its own kind, in the transaction that creates it.
- A session's end is fixed when it starts, and play never renews it. The app's session lasts 7 days.
- The device asks for a play token a minute before the last one runs out, or after a 401. It asks
  for an account token right before the call that needs it. It keeps both in memory alone.
- With no connection, play and saving go on, and sending waits.
- To sign out, [the device leaves first](./change-device.md#constraints). The web service then ends
  the session.
- After a takeover, a password reset, a password change on another device or an expiry, the device
  gets no new token. The old one works for up to 5 minutes.
- When another account signs in, the device drops a token whose `accountID` isn't its own.
- The game asks `readSession` before each of the four calls, and answers `SERVICE_UNAVAILABLE` when
  it can't. The call's own transaction refuses an answer that is more than 5 seconds old.

**Passwords and sign-out:**

- Raise the account's password version on every reset or change. Return the account and its password
  version from the password check. Sign in only to the account the check returned.
- In the transaction that writes the new password, a reset deletes every session of the account. A
  change deletes every session but the one that made it. When that session is already gone, refuse
  the change. Both cancel a reset link that was sent earlier.
- `createSession` reads the version in its own transaction and refuses an old one. A sign-in that
  checked the old password just before a reset or a change can therefore never outlive it.
- Upgrading an old bcrypt hash writes only over the hash that it checked.
- When sign-out can't delete the session, keep the cookie, say that sign-out didn't finish, and
  offer it again. A session that is already gone counts as deleted.

**After a restore:**

- The file's [`onRestore`](./sqlite.md#constraints) deletes every session, code, reset link and
  unsent email. Each player signs in again.
- After the game's file is restored, start the game only once every yes that was signed before it
  stopped has run out.

Count sign-ins, wrong passwords, wrong codes, yeses and refused origins. Count the emails that
failed to deliver and those that expired before they were sent, and alert on either.

## Attacks

| Attacker                                 | What stops them, or what they can do                                                                                                                                                      |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Another website                          | The `Origin` check and the same-site cookie                                                                                                                                               |
| A player who names someone else's avatar | The game checks its own file                                                                                                                                                              |
| Somebody with a stolen play token        | Can read and send play for up to 5 minutes. Can't take over, delete or leave. **Accepted**                                                                                                |
| A replaced session with a call under way | That one call can finish, within 5 seconds. **Accepted:** the same device could have made it 5 seconds earlier                                                                            |
| Somebody at an unlocked computer         | Can sell. **Accepted**                                                                                                                                                                    |
| Script injected into the page            | Could ask for a yes unseen, or sign in an app of its own until the player changes the password. **Accepted,** while the game page keeps [its strict policy](./web-app.md#one-static-page) |
| Whoever controls the web service         | Can act as visiting players. **Accepted**                                                                                                                                                 |
| Whoever controls the game                | Can't make sessions, tokens or yeses                                                                                                                                                      |
| Another program on the player's computer | PKCE makes a stolen code useless. One that runs as the player is **accepted**                                                                                                             |

## Tests

Beside each procedure's own tests, keep a test for each of these:

| Case                                                                       | What must hold                                               |
| -------------------------------------------------------------------------- | ------------------------------------------------------------ |
| A laptop's session ends, and its device asks for a sign-in number          | Refused, and so are a takeover, a delete and a leave         |
| Two browsers confirm a takeover at once                                    | One browser session is left, and the other gets `signed-out` |
| A yes signed by another account, or for a deleted avatar                   | The ledger answers `no-consent`, and nothing moves           |
| One character of the moves, the key or the end time changes                | The same                                                     |
| A play token is sent to delete an avatar, or as a yes                      | Refused                                                      |
| The game's key tries to create a session                                   | Refused                                                      |
| A form on another site posts to `signYes`                                  | 403                                                          |
| Two tabs ask for tokens while a page renews the session                    | Both get one, and the session stays                          |
| The password is reset while a sign-in with the old one is under way        | No session from the old password is left                     |
| The password is changed while another device is signed in, or signing in   | Only the device that changed it stays signed in              |
| An email moves to another account during a sign-in                         | The account whose password was checked is signed in          |
| Deleting the session fails during a sign-out                               | The player is told, and is still signed in                   |
| The desktop's code is used twice by the app                                | The same app session within a minute, and then refused       |
| The desktop's code comes with another secret                               | Refused                                                      |
| The desktop's code is repeated after either session ended                  | Refused                                                      |
| Two desktop programs swap their codes at once                              | One app session is left                                      |
| The app signs in, and then the account signs in on another browser         | The app's session stays, and the older browser's ends        |
| A password is reset between the desktop's code and its swap                | Refused                                                      |
| The service is killed after it writes a code, before it sends the email    | The email goes once the service is back                      |
| An account with two-factor on signs in with its password and authenticator | It gets a session, a token and a yes                         |

## Decisions

- **The client never asks for a two-factor code when two players trade.** A player who has
  two-factor on gave a code to sign in.
- **The three keys exist.** The technical lead creates each one and sets it on its Fly app.

## Designer's calls and assumptions

- **The game checks avatar ownership against its own records.** The accounts service can sign a yes
  without calling the game.
- **One file for accounts, and no hosted database.** Sign-in would be the only part of the game that
  needs one.
- **Return the browser to a local address.** A `vers://` link would require registration during
  installation and extra setup for some Linux packages.
- **Assumes `Bun.secrets` works in a compiled program.** Save and read one secret in the first
  desktop build, on each system. Where that fails, or a system has no keychain, the app keeps the
  session in memory, and says so.

## Accepted risks

- **Each release of the accounts service stops sign-in for seconds.** A player sees an error and
  tries again.
- **A restore can bring back a password that was changed since the copy.** Every session has ended,
  so the player sees the new one fail and resets it.

## Builder decides

- The names of the pages and routes for the desktop sign-in, and the words on each.
