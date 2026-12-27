# Sign players in and sign their yes

The [accounts service](./architecture.md#the-services) identifies players. It keeps their
credentials and at most one verified session per account, issues a player token for the other
services and signs consent to move goods out of an avatar. Keep device, play and goods state outside
accounts. The completely offline game has no accounts.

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

| What the player is doing             | Proof the caller presents                                                                   |
| ------------------------------------ | ------------------------------------------------------------------------------------------- |
| Finishing login                      | The pending cookie identifies the challenge through the code and takeover checks.           |
| Returning to a signed-in page        | Accounts checks the verified session's access token and uses the refresh token to renew it. |
| Playing                              | The device presents the five-minute game token.                                             |
| Changing a protected account setting | The caller presents a verified session and a one-use grant for the action and target.       |
| Selling                              | The feature submits the signed yes for the exact moves the player approved.                 |

## Contracts

### The page's calls

Keep the [existing authentication flows](../../architecture/services/auth.md) and their forms. Move
the session, user and verification work into accounts so one service owns the SQLite transactions.
Adapt the web handlers to forward calls. Reuse their validation and redirects. Keep account
credentials separate from the token the game accepts. Resolve the session from cookies alone. Return
`signed-out` for a protected call without a live session.

```ts
// Accounts, through the web service. The browser carries pending state in a sealed cookie.
await accounts.signIn({ email, password, remember: true }); // needs-code
await accounts.verifyLoginCode({ code }); // other-session
await accounts.confirmTakeover({ confirm: true }); // signed-in
await accounts.readToken(); // token for the game and features

// Accounts. Only a verified session can request a step-up for a sensitive change.
await accounts.verifyStepUp({ transactionID, action, target, code }); // grant
await accounts.stopTwoFactor({ grant }); // off

interface PageCalls {
  readonly signIn: (input: SignInInput) => Promise<SignInAnswer>;
  readonly verifyLoginCode: (input: { code: string }) => Promise<SignInAnswer>;
  readonly confirmTakeover: (input: { confirm: boolean }) => Promise<SignInAnswer>;
  readonly verifyStepUp: (input: {
    transactionID: string;
    action: SecureAction;
    target: string;
    code: string;
  }) => Promise<StepUpAnswer>;
  readonly signOut: () => Promise<SignedOut>; // a repeat answers the same
  readonly readToken: () => Promise<TokenAnswer>;
  readonly readProfile: () => Promise<
    SignedOut | { readonly kind: 'profile'; readonly profile: Profile }
  >;
  readonly signYes: (input: YesInput) => Promise<YesAnswer>;

  readonly startSignUp: (input: { email: string }) => Promise<CodeSent>;
  // consume the code before showing the profile form
  readonly checkSignUpCode: (input: { email: string; code: string }) => Promise<CodeAnswer>;
  readonly finishSignUp: (input: SignUpInput) => Promise<SignUpAnswer>;
  readonly startReset: (input: { email: string }) => Promise<CodeSent>;
  readonly finishReset: (input: ResetInput) => Promise<{ readonly kind: 'link-gone' | 'reset' }>;

  readonly changePassword: (
    input: Proof & { currentPassword: string; next: string },
  ) => Promise<Challenge | { readonly kind: 'changed' }>;
  readonly startEmailChange: (input: Proof & { email: string }) => Promise<CodeSent | Challenge>;
  readonly finishEmailChange: (input: { email: string; code: string }) => Promise<EmailAnswer>;
  // uri carries the secret into the player's authenticator app
  readonly startTwoFactor: () => Promise<
    SignedOut | { readonly kind: 'started'; readonly uri: string }
  >;
  readonly finishTwoFactor: (input: {
    code: string;
  }) => Promise<SignedOut | { readonly kind: 'code-wrong' | 'on' }>;
  readonly stopTwoFactor: (input: Proof) => Promise<Challenge | { readonly kind: 'off' }>;
}

interface Profile {
  readonly accountID: AccountID;
  readonly email: string; // 3 to 100 characters, in lowercase
  readonly username: string; // 3 to 20 of a to z, 0 to 9 and _, in lowercase
  readonly name: string; // 3 to 40 characters
  readonly hasTwoFactor: boolean;
}

interface SignInInput {
  readonly email: string;
  readonly password: string; // 8 to 100 characters
  readonly remember: boolean; // the session lasts 7 days, or 24 hours without it
}

type SignInAnswer =
  | CodeNeeded
  | SignedOut
  | { readonly kind: 'signed-in'; readonly profile: Profile }
  | { readonly kind: 'other-session' | 'cancelled' | 'wrong' }; // wrong never says if it was the email or the password

// Accounts preserves the three gated actions from the session contract.
type SecureAction = 'ChangeEmail' | 'ChangePassword' | 'TwoFactorAuthDisable';
interface Proof {
  readonly grant: string | null;
}
type Challenge =
  | SignedOut
  | { readonly kind: 'wrong' }
  | { readonly kind: 'step-up'; readonly transactionID: string };
type StepUpAnswer =
  | { readonly kind: 'grant'; readonly grant: string }
  | { readonly kind: 'wrong' | 'used'; readonly remaining: number }
  | { readonly kind: 'gone' | 'signed-out' };

type CodeNeeded =
  | { readonly kind: 'code-wrong' | 'code-used' | 'needs-code' }
  | { readonly kind: 'wait'; readonly untilMs: number }; // too many wrong codes

type SignedOut = { readonly kind: 'signed-out' };
type CodeSent = { readonly kind: 'code-sent' }; // the same whether or not the email has an account
type CodeAnswer = { readonly kind: 'code-gone' | 'code-right' | 'code-wrong' }; // gone: ask for another

// Profile fields only. Settle the sealed proof handoff before implementing finishSignUp.
interface SignUpInput {
  readonly email: string;
  readonly username: string;
  readonly name: string;
  readonly password: string;
}
type SignUpAnswer =
  | SignInAnswer
  | { readonly kind: 'code-gone' | 'code-wrong' | 'username-taken' | 'email-taken' };

interface ResetInput {
  readonly email: string;
  readonly token: string; // from the link in the email
  readonly password: string;
}
type EmailAnswer =
  | SignedOut
  | { readonly kind: 'changed' | 'code-gone' | 'code-wrong' | 'email-taken' };
```

If a protected change lacks a required grant, return the pending transaction ID. Resubmit only that
change with the grant. Only accounts can issue a grant. Derive the acting account from the verified
cookie.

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
// modules/accounts. What startAccounts hands its link
interface AccountsCalls {
  readonly page: (cookie: SessionCookie) => PageCalls;
  readonly services: Sessions; // the calls between services
}
interface SessionCookie {
  readonly secret: string | null; // from the sealed session cookie
  readonly accessToken: string | null;
  readonly refreshToken: string | null;
  readonly pending: string | null; // separate sealed verification cookie
  readonly writePending: (pending: string | null) => void;
  readonly write: (
    session: {
      secret: string;
      accessToken: string;
      refreshToken: string;
      expiresAtMs: number;
    } | null,
  ) => void; // null clears it
}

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

```sql
-- accounts.db. modules/accounts alone writes it. Every hash but the password's is SHA-256
CREATE TABLE accounts_accounts (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  password_hash TEXT,                        -- null: the player has to reset it
  two_factor_secret TEXT,                    -- null when off
  next_two_factor_secret TEXT,               -- started, and not yet proved with a code
  last_code_hash TEXT, last_verified_at_ms INTEGER,
  wrong_code_count INTEGER NOT NULL DEFAULT 0, codes_wait_until_ms INTEGER,
  created_at_ms INTEGER NOT NULL) STRICT;
CREATE TABLE accounts_sessions (id TEXT PRIMARY KEY, secret_hash TEXT NOT NULL UNIQUE,
  account_id TEXT NOT NULL REFERENCES accounts_accounts (id),
  state TEXT NOT NULL CHECK (state IN ('code', 'takeover', 'verified')),
  refresh_token TEXT, previous_refresh_token TEXT, grace_until_ms INTEGER,
  created_at_ms INTEGER NOT NULL, expires_at_ms INTEGER NOT NULL) STRICT;
CREATE UNIQUE INDEX accounts_verified ON accounts_sessions(account_id) WHERE state = 'verified';
CREATE TABLE accounts_transactions (id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES accounts_sessions(id) ON DELETE CASCADE,
  action TEXT NOT NULL, target TEXT NOT NULL, ip TEXT NOT NULL,
  attempts_left INTEGER NOT NULL DEFAULT 5, expires_at_ms INTEGER NOT NULL) STRICT;
CREATE TABLE accounts_grants (token_hash TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES accounts_sessions(id) ON DELETE CASCADE,
  action TEXT NOT NULL, target TEXT NOT NULL, expires_at_ms INTEGER NOT NULL) STRICT;
CREATE TABLE accounts_codes (email TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('change-email', 'reset', 'sign-up')),
  account_id TEXT REFERENCES accounts_accounts (id), -- null for a sign-up
  code_hash TEXT NOT NULL, wrong_count INTEGER NOT NULL DEFAULT 0,
  sent_at_ms INTEGER NOT NULL, expires_at_ms INTEGER NOT NULL,
  PRIMARY KEY (email, purpose)) STRICT;      -- a new code replaces the last one
CREATE TABLE accounts_emails (id TEXT PRIMARY KEY, kind TEXT NOT NULL, to_email TEXT NOT NULL,
  values_json TEXT NOT NULL,                 -- it can hold a code, so the row goes once it is sent
  try_count INTEGER NOT NULL DEFAULT 0, next_try_at_ms INTEGER NOT NULL,
  useful_until_ms INTEGER NOT NULL) STRICT;
```

## Constraints

### Sign-in and session takeover

- Match the behaviour of [the login handler](../../../apps/web/src/routes/-login/run-login.ts),
  [code completion](../../../apps/web/src/routes/-verify-otp/run-2fa.ts) and
  [the takeover decision](../../../apps/web/src/lib/auth/run-session-sign-in.ts). Bind the pending
  cookie to the session secret, challenge stage and account. Keep the validated return path in the
  web handler. Rotate the secret on verification. Use separate cookies for pending and verified
  sessions.
- Generate a random 32-byte session secret and store its hash. Use a separate random ID in tokens.
  Never log the secret. Clear the cookie and delete the row on sign-out.
- Set `__Host-session` with `HttpOnly`, `Secure`, `SameSite=Lax` and `Path=/`. Keep the current
  same-site policy for navigation from email. Seal both cookies for at most the remaining session
  lifetime. Refresh never extends it.
- Start a pending session after a correct password. Preserve remember-me expiry (24 hours or 7 days)
  and the safe return path. For an account with two-factor authentication, ask for the code alone.
  Reject reused codes and missing, expired or mismatched pending state.
- After proof, check for any other session row, including pending rows. Ask before takeover. If the
  player cancels, clear this pending sign-in, return `cancelled` and send the player home. On
  confirmation, mark this session verified and delete every other session row for the account in one
  transaction. Reject stale or repeated completions.
- Keep
  [cookie sealing, refresh rotation, grace and expiry](../../architecture/services/auth.md#session-lifecycle).
  Only a live verified session gets a profile, player token or yes. A pending sign-in cannot
  authorize a game call.
- Keep registration, onboarding retries, emailed verification, authenticator setup, form limits and
  recovery. A password change preserves sessions. A successful reset consumes the hashed link token,
  ends all sessions and returns to login. Keep
  [the reset handler](../../../apps/web/src/routes/-reset-password/reset-password-handler.ts) and
  its invalid-link and service-failure cases.
- Complete [device sign-out](./device.md#constraints) before clearing the account session. Never
  discard unsent play on a missing reply. Reject a refreshed token for another account.

### Calls from the page

- Accounts seals and opens both cookies. The web forms and server loaders use the same
  [accounts forwarding path](./service-calls.md#constraints) as page calls. Forward cookies to
  accounts alone and propagate each `Set-Cookie` separately. Keep validated redirects in the web
  handler. Never accept an absolute return URL.
- Preserve the browser origin for mutations. Use the configured page origin for server-only loader
  reads. Strip caller-supplied IP overrides. Pass the trusted request IP from the edge in private
  request metadata. Use one [form budget](../../../apps/web/src/lib/auth/limit-account-form.ts) for
  both forwarding paths. Charge each request once.
- On a protected call, accounts verifies its own session access token and current row. Refresh the
  pair on expiry using the existing rotation and grace rules. On failed authentication clear the
  cookie, return `signed-out` and redirect protected pages to login. Propagate a service outage as
  an error.

- Every call is a `POST` of JSON. Accounts answers 403 unless the `Origin` header is the page's
  address, which is a setting, so no other site can use a player's cookie.
- Two tabs share the cookie. When another account signs in, the device drops a token whose
  `accountID` isn't its own, and acts as it does with no session.
- Keep the [production limit](../../../apps/web/src/server/make-rate-limiter.ts) of ten requests per
  client address per minute in memory across sign-in, login codes, takeover, sign-up, onboarding,
  password recovery and reset, step-up verification, password changes, email changes and their
  codes, authenticator setup verification and disable. Test both forwarding paths with the
  [existing limiter cases](../../../apps/web/src/lib/auth/limit-account-form.test.ts). Alternate
  forms and paths for one address. Ten requests consume ten slots. Reject the eleventh on either
  path. Keep the login wait and challenge attempt counts independent.

### Passwords and codes

- For an unknown email or an account with no password, accounts checks a fixed hash, so that every
  `wrong` answer takes the same time.
- Hashing runs before the transaction, which then checks that the row still holds the hash it read.
- An authenticator code works in its own 30 seconds, in the 30 before and in the 30 after. Accounts
  checks the login code only for the pending sign-in after password verification. Keep
  [the replay check](../../../services/verification/src/handlers/verify-code.ts) for the last
  accepted code.
- After five consecutive wrong login authenticator codes, reject login codes for that account for 15
  minutes. Clear the count on a correct code outside the wait. Clear the wait on password reset.
- An emailed code has 6 characters, letters and digits with no `0`, `O` or `I`. A reset link holds a
  random token of 32 bytes. Both last 10 minutes and work once, and the fifth wrong try ends them.
- An email address gets at most one email of each purpose a minute. A sooner call answers
  `code-sent` and sends nothing.
- `startSignUp` for an email that has an account sends a message that says so, and no code.
  `startReset` for one that has none sends nothing. Each call answers the same whether or not the
  email has an account.
- Keep [code completion](../../../apps/web/src/routes/-verify-otp/run-onboarding.ts) and the
  [onboarding guard](../../../apps/web/src/routes/-onboarding/require-onboarding-session.ts).
  Consume the email code once before the profile form. Carry the verified address in the sealed
  verification session. Bind `finishSignUp` to that proof and create the account and session
  together. On a retry for an existing email, check the password before resuming sign-in. Keep the
  full code and takeover flow for that account. A mismatch returns `email-taken`. After a lost
  reply, sign in with the chosen password.
- An invalid or expired reset token returns `link-gone`. Propagate a service failure to the error
  boundary.
- An email change and a new password each send a message to the address that the account had before.

Keep the
[email-change link and verification code](../../../apps/web/src/routes/-account-change-email/run-change-email.ts).
On completion,
[update the signed-in account](../../../apps/web/src/routes/-verify-otp/run-change-email.ts) only
after verification. Enforce email uniqueness at the write. If another account has claimed the
address, return `email-taken` and keep the current address. For onboarding, reject a missing
verification session or an address that differs from its verified address. Confirm the private
transport and proof signatures before implementing 21. Verify one charge per request through both
paths. Reject mutations without a trusted origin. Test interrupted verification against the existing
handlers and recheck the session after a lost reply. Never promote a pending cookie on its own.

### Step-up for account changes

- Keep [the challenge handler](../../../apps/web/src/lib/auth/verify-step-up-handler.ts) and
  [grant redemption](../../../services/session/src/handlers/consume-grant.ts) behaviour.
  Transactions and grants each expire after five minutes. Derive the IP at the trusted web edge. A
  password change still requires the current password.
- For email and password changes and disabling the authenticator, keep the
  [existing checks](../../architecture/services/auth.md#step-up-authorization). Without active
  two-factor verification, skip the extra code challenge.
- Match the submitted action and target against the pending transaction. Reject a target other than
  the signed-in account before checking a code. On redemption derive the action from the mutation
  and the target from the session. The grant covers that account and action. The signed sale covers
  exact moves.
- Preserve the last accepted code and time from setup when enabling two-factor authentication. Login
  and step-up share replay detection for that authenticator. The login wait does not consume or
  block a step-up attempt.
- Reserve one of five attempts atomically before checking each code, even on concurrent submissions.
  Check no code after exhaustion. A correct fifth attempt can succeed. A failed check still costs
  its attempt.
- Consume the unexpired pending transaction once. Match action, target, IP and session. If a field
  mismatches at consumption, discard the pending transaction. Issue the grant in the same database
  transaction only on successful verification with every field matching.
- Redeem by hash, action, target and session before expiry. One matching request deletes the grant.
  Leave the grant available when a request fails to match. Revoke pending transactions and grants
  with their session. Keep the
  [current password check](../../../apps/web/src/routes/-account-change-password/run-change-password.ts)
  before redemption. A wrong password leaves the grant available. Redemption precedes the mutation
  and a later failure never restores the grant. After a lost response, reread the settings. If the
  change still needs to run, require fresh proof.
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

Carry these cases to the replacement handlers. Run the existing form journeys against the isolated
accounts service before retiring the old handlers.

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

- Check one hash and the same error for an unknown email and a wrong password.
- After five wrong login codes, expect `wait` for 15 minutes even with the right code. Test the
  independent step-up limit separately. During a login wait, submit ten concurrent step-up codes on
  a verified session. Check at most five reservations and a valid fifth attempt. Reuse a login code
  during step-up and expect `used`.
- Run [the OTP tests](../../../apps/web/src/routes/-verify-otp/verify-otp-handler.test.ts),
  [concurrent attempts](../../../services/session/src/handlers/reserve-attempt.test.ts),
  [one-use grants](../../../services/session/src/handlers/consume-grant.test.ts) and
  [reset cases](../../../services/user/src/handlers/reset-password.test.ts) before and after the
  move.

## Build steps

1. **Sign and check.** Add `signPlayerToken`, `signText`, `isSigned` and the test signer. The
   accounts service only starts and reports its health. The first sale needs no more than this.
2. **Sign players in.** Add the tables, sign-up, sign-in, the session, `readToken`, `readSession`,
   `signYes` and the email loop.
3. **Add resets, changes and the authenticator,** for each account page that exists today.
4. **[Copy the accounts](./switch.md#copying-todays-accounts),** and add what a restore does. Run
   the command on a copy of the old database.

## Designer's calls and assumptions

- Keep the [session token pair](../../../services/session/src/handlers/refresh-tokens.test.ts) so
  concurrent refreshes still converge. The separate five-minute game token carries no cookie secret.
- Preserve the existing prompts. The
  [password form](../../../apps/web/src/routes/-account-change-password/change-password-form-schema.ts)
  requires the current password. The
  [email form](../../../apps/web/src/routes/-account-change-email/change-email-form-schema.ts) does
  not.

- **Assumes Resend keeps an idempotency key for 24 hours,** as its documentation says. Check it in
  step 2. If it's shorter, drop an unsent email that much sooner.

## Accepted risks

- Somebody with the password can block login codes for 15 minutes. The player sees the wait and can
  reset the password.
- A stranger can exhaust the attempts on a sign-up code. The player can request another code after
  one minute.
- **When the disk dies within a minute of a password change, the old password works again.**
  Somebody who knew it can sign in with it until the player sees that the new one fails, and sets it
  once more.
- **When a sign-in's reply is lost, the next try asks about another device,** which is this one. The
  player goes on, and it works.

## Builder decides

- The words in each email and form, how an answer maps to HTTP, and the shape of `values_json`.

## Out of scope

- The forms and the place that shows a yes, in [the web app](./web-app.md).
- Deleting an account, signing in through another company, and an app outside a browser.
