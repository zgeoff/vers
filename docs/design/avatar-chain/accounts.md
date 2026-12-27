# Sign players in and sign their yes

The accounts service in [the page](./architecture.md#the-services) knows who a player is. It keeps
their credentials and at most one verified session, hands their device a token for the other
services, and signs the yes that lets goods leave their avatar. It knows nothing of devices, play or
goods. The completely offline game has no accounts.

## Signing in, and selling an item

```mermaid
sequenceDiagram
  participant P as page
  participant A as accounts
  participant F as features
  participant G as game
  P->>A: signIn, with the email and password
  A-->>P: pending sign-in if a code or confirmation is needed
  P->>A: complete any code challenge, then confirm any takeover
  A-->>P: the verified session, in a cookie
  P->>A: readToken
  A-->>P: a player token, for 5 minutes
  P->>F: a sale, with the token
  F-->>P: the key and the moves
  P->>A: signYes, once the player agrees
  A->>G: whose avatar is it?
  A-->>P: the signed yes
  P->>F: the same sale, with the yes
  F->>G: submit
```

The web service passes on each of the page's calls. Page code never sees the session's secret, and
the web service sends it to accounts alone.

## Contracts

### The page's calls

Keep the [existing authentication flows](../../architecture/services/auth.md) and their forms. Move
the session, user and verification work into accounts so one service owns the SQLite transactions.
Adapt the web handlers to forward calls. Reuse their validation and redirects. Keep account
credentials separate from the token the game accepts.

```ts
// Accounts, through the web service. The browser carries pending state in a sealed cookie.
await accounts.signIn({ email, password, remember: true }); // needs-code
await accounts.verifyLoginCode({ code }); // other-session
await accounts.confirmTakeover({ confirm: true }); // signed-in
await accounts.readToken(); // token for the game and features

// Accounts. Only a verified session can request a step-up for a sensitive change.
await accounts.verifyStepUp({ transactionID, code }); // grant
await accounts.stopTwoFactor({ grant }); // off

interface Profile {
  readonly accountID: AccountID;
  readonly email: string;
  readonly username: string;
  readonly name: string;
  readonly hasTwoFactor: boolean;
}

type SignInAnswer =
  | { readonly kind: 'needs-code' | 'other-session' | 'wrong' | 'signed-out' }
  | { readonly kind: 'signed-in'; readonly profile: Profile };

type StepUpAnswer =
  | { readonly kind: 'grant'; readonly grant: string }
  | { readonly kind: 'wrong' | 'used'; readonly remaining: number }
  | { readonly kind: 'gone' | 'signed-out' };

type SignedOut = { readonly kind: 'signed-out' };
```

Keep the account profile fields and existing calls for registration, recovery, settings and logout.
On a gated mutation without a valid grant, return a pending transaction ID for the challenge. The
browser resubmits only that mutation with the grant. It cannot issue a grant or select the acting
account.

### The player token

A player token is a JWT, signed with Ed25519. `verifyCaller` in
[the calls between services](./service-calls.md#checking-the-caller) checks it, and gives a `player`
caller.

```ts
// libs/caller. Accounts and the test signer both sign through it
const token = await signPlayerToken({ accountID, sessionID, nowMs }, tokenKey);

interface PlayerTokenClaims {
  readonly iss: 'accounts';
  readonly aud: ReadonlyArray<'features' | 'game'>; // both. Accounts takes the cookie, never a token
  readonly sub: AccountID;
  readonly sid: string; // the session's ID, which is no secret
  readonly iat: number; // in seconds, as the JWT standard has it
  readonly exp: number; // 300 seconds after iat
}

type TokenAnswer =
  | SignedOut
  | {
      readonly kind: 'token';
      readonly token: string;
      readonly accountID: AccountID; // the device drops a token for an account that it doesn't play
      readonly expiresAtMs: number;
    };

// the ID goes in a JWT's header, and picks the public key to check it with
interface SigningKey {
  readonly id: string;
  readonly privateKey: CryptoKey;
}
```

### What the service answers and needs

```ts
// modules/accounts. The ports of startAccounts that this design owns
interface Passwords {
  readonly hash: (password: string) => Promise<string>; // adapters/passwords-bun, with argon2id
  readonly check: (password: string, hash: string) => Promise<boolean>;
}
interface AccountsKeys {
  readonly token: SigningKey; // for player tokens alone
  readonly yes: SigningKey; // for yeses alone
}

// adapters/mail-resend. The id makes a repeat send no second copy
interface Mail {
  readonly send: (email: {
    readonly id: string;
    readonly to: string;
    readonly subject: string;
    readonly html: string;
    readonly text: string;
  }) => Promise<Unknown | { readonly kind: 'refused' | 'sent' }>;
}
```

### Signing a yes

```ts
// the feature gave the page the key and the moves. The page showed them, and the player agreed
const answer = await accounts.signYes({ by: avatarID, feature: 'market', key: 'order-81', moves });
// → { kind: 'signed', consent } | { kind: 'not-yours' } | { kind: 'signed-out' } | { kind: 'unknown' }

interface YesInput {
  readonly by: AvatarID;
  readonly feature: string;
  readonly key: string;
  readonly moves: Json; // the batch's, at most 64 KiB as canonical JSON
}
type YesAnswer =
  | SignedOut
  | Unknown // the game didn't say whose avatar it is
  | { readonly kind: 'not-yours' }
  | { readonly kind: 'signed'; readonly consent: Consent };

// libs/consent, beside writeYes. An Ed25519 signature of the text's UTF-8 bytes, as base64url
const signature = await signText(writeYes({ by: avatarID, feature, key, moves, untilMs }), yesKey);
```

[The ledger](./ledger.md#a-players-yes) owns `Consent` and `writeYes`, and says when a yes is
needed. The game's `isSigned` checks the signature against each of accounts' public keys for a yes.

### The test signer

`testing/test-signer` stands in for the accounts service until that service has its own sign-in. It
makes its own key pairs as it starts, and signs with the same functions, so the game and the
features service check real tokens and real yeses.

```ts
const signer = await startTestSigner({ port, clock, callsToGame });
await startGameProcess({ publicKeys: signer.publicKeys, accountsURL: signer.url });

const ada = signer.startSession(); // → { accountID, sessionID }
const adasToken = await signer.createToken(ada);
const adasYes = await signer.signYes(ada, { by: avatarID, feature: 'shop', key: 'shop-12', moves });
signer.endSession(ada.sessionID); // readSession now answers ended

interface TestSigner {
  readonly url: string; // answers readSession, as accounts does
  readonly publicKeys: Pick<PublicKeys, 'players' | 'yeses'>;
  // for a new account, or for the one named, whose last session it ends
  readonly startSession: (accountID?: AccountID) => TestSession;
  readonly createToken: (session: TestSession) => Promise<string>;
  readonly signYes: (session: TestSession, input: YesInput) => Promise<YesAnswer>;
  readonly endSession: (sessionID: string) => void;
}
interface TestSession {
  readonly accountID: AccountID;
  readonly sessionID: string;
}
```

Only tests import it, a rule that [the walls](./walls.md#lint-rules) enforce for every package in
`testing/`. The signer refuses another account's avatar as accounts does, so no test passes on a yes
that a player couldn't get.

### The tables

Keep the [copied account fields](./switch.md#copying-todays-accounts) and the current credential,
session and verification records in `accounts.db`. Only accounts writes them. Preserve the
authentication constraints when translating the tables to SQLite.

```text
sessions         pending or verified, unique per account only where verified
transactions     action, target, IP, session, expiry and attempts remaining
grants           unique token hash, action, target, session and expiry
accounts_emails  ID, recipient, message, tries, next attempt and expiry
```

## Constraints

### Sign-in and session takeover

- Start a pending session after a correct password. Preserve remember-me expiry (24 hours or 7 days)
  and the safe return path. For an account with two-factor authentication, ask for the code alone.
  Reject reused codes and missing, expired or mismatched pending state.
- After the required proof, ask before replacing another session. Cancel clears the pending sign-in
  and leaves the other session alone. Verify and evict competing sessions in one transaction. A
  racing completion cannot revive an evicted row.
- Keep
  [cookie sealing, refresh rotation, grace and expiry](../../architecture/services/auth.md#session-lifecycle).
  Only a live verified session gets a profile, player token or yes. A pending sign-in cannot
  authorize a game call.
- Keep registration, onboarding retries, emailed verification, authenticator setup, form limits and
  recovery. A password change preserves sessions. A successful reset consumes the hashed link token,
  ends all sessions and returns to login.
- Complete [device sign-out](./device.md#constraints) before clearing the account session. Never
  discard unsent play on a missing reply. Reject a refreshed token for another account.
- Keep the web request limits. Require the configured page origin on account mutations and token
  requests. Reject a different origin with 403.

### Step-up for account changes

- For email and password changes and disabling the authenticator, keep the
  [existing checks](../../architecture/services/auth.md#step-up-authorization). Without active
  two-factor verification, skip the extra code challenge.
- Reserve one of five attempts atomically before checking each code, even on concurrent submissions.
  Check no code after exhaustion. A correct fifth attempt can succeed. A failed check still costs
  its attempt.
- Consume the unexpired pending transaction once. Match action, target, IP and session. A mismatch
  at consumption burns the transaction. Issue a grant in the same transaction on success alone.
- Redeem by hash, action, target and session before expiry. One matching request deletes the grant.
  A mismatch leaves it available. Revoke pending transactions and grants with their session.
- Never accept a grant as a player token or a yes, or a yes as account proof.

### Email

- The row in `accounts_emails` is written in the same transaction as the code or the change. A loop
  sends it at once, and tries again after 10 seconds, then twice as long each time, up to 5 minutes.
- The loop drops a code's email when the code ends, and any other email after a day.
- A `refused` email is dropped. `unknown` is tried again, with the row's ID as Resend's idempotency
  key, so that the player gets one copy.

### A yes

- A yes lasts 5 minutes. A yes to list an item covers the listing's terms until the listing ends.
- For every yes, accounts asks the game whose avatar it is. It never keeps the answer, so a deleted
  avatar gets no yes.
- Accounts signs only the text that `writeYes` makes, with a key that signs nothing else. It doesn't
  judge the moves. The ledger does.
- The web app asks for a yes in one place, outside every feature's folder. It draws the moves
  themselves, and no words from the feature, so a player agrees to what the ledger will do. No
  feature's screen calls `signYes`.

### The live session

- `readSession` answers the game alone, as [the calls between services](./service-calls.md) say. A
  session is live only while its verified row exists and has yet to expire.
- Completing sign-in evicts the old session. A replaced device therefore can't get a sign-in number,
  take the account or delete an avatar, though its token lasts 5 minutes more.

### After a restore

- The file's [`onRestore`](./sqlite.md#constraints) deletes every session, grant, challenge, reset
  link, pending code and unsent email. Each player signs in again.
- When `lostMs` is more than 60,000, it also clears every `password_hash`. A password that a player
  had replaced would otherwise work again.

### Metrics

- Count sign-ins, sign-ups, wrong passwords, wrong codes, waits, yeses and refused origins. Count
  each email by how it ended, and alert when one is dropped.

## Tests

Carry these cases to the replacement handlers before retiring their callers. Run the same journeys
against the existing forms and the isolated accounts service.

| Existing suite                                                                         | What to preserve                                                                |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Web routes, `run-login` and `run-force-logout`                                         | Pending code, cancel, confirm and safe return                                   |
| Session handlers, `verify-session` and `refresh-tokens`                                | Single verified session, expiry and racing refresh                              |
| Web auth, `check-step-up` and `verify-step-up-handler`                                 | Challenge only when required, code reuse and five checks across ten submissions |
| Session handlers, `reserve-attempt`, `consume-pending-transaction` and `consume-grant` | Last attempt, rollback, binding, expiry and one redemption                      |
| Web `reset-password-handler` and user `reset-password`                                 | Invalid or expired link, session removal and redirect                           |
| Web `journey-signup` and `verify-two-factor-setup-handler`                             | Registration and authenticator setup                                            |

Add the following cases for the game and the move to SQLite.

| Case                                                                 | What must hold                                       |
| -------------------------------------------------------------------- | ---------------------------------------------------- |
| A laptop's session ends, and its token asks for a sign-in number     | Refused, and so are a takeover and a delete          |
| Two devices confirm takeover at once                                 | One session is left, and the other gets `signed-out` |
| A yes for another account's avatar, or for a deleted one             | `not-yours`                                          |
| The game is down while a player asks for a yes                       | `unknown`, and the same call works later             |
| One character of the moves, the key or the end time changes          | The ledger answers `no-consent`                      |
| A player token is sent as a yes, and a yes as a token                | Both are refused                                     |
| A form on another site, and on another subdomain, posts to `signYes` | 403                                                  |
| An authenticator code is used twice                                  | Reject the second use                                |
| Accounts is killed after it writes a code, before it sends the email | The email goes once it is back                       |
| A file is restored                                                   | No old cookie, code or link works                    |
| A copied account signs in with its old password and authenticator    | Its yes moves an item                                |
| In a second tab, another account signs in                            | The first tab's device sends nothing under its token |

## Build steps

1. **Sign and check.** Add `signPlayerToken`, `signText`, `isSigned` and the test signer. The
   accounts service only starts and reports its health. The first sale needs no more than this.
2. **Sign players in.** Add the tables, sign-up, sign-in, the session, `readToken`, `readSession`,
   `signYes` and the email loop.
3. **Add resets, changes and the authenticator,** for each account page that exists today.
4. **[Copy the accounts](./switch.md#copying-todays-accounts),** and add what a restore does. Run
   the command on a copy of the old database.

## Designer's calls and assumptions

- **Assumes Resend keeps an idempotency key for 24 hours,** as its documentation says. Check it in
  step 2. If it's shorter, drop an unsent email that much sooner.

## Accepted risks

- **When the disk dies within a minute of a password change, the old password works again.**
  Somebody who knew it can sign in with it until the player sees that the new one fails, and sets it
  once more.
- **When a sign-in's reply is lost, the next try asks about another device,** which is this one. The
  player goes on, and it works.

## Builder decides

- The words in each email and form, how an answer maps to HTTP, and the email payload format.

## Out of scope

- The forms and the place that shows a yes, in [the web app](./web-app.md).
- Deleting an account, signing in through another company, and an app outside a browser.
