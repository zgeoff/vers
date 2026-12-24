# Sign players in and sign their yes

The accounts service in [the page](./architecture.md#the-services) knows who a player is. It keeps
their password and their one session, hands their device a token for the other services, and signs
the yes that lets goods leave their avatar. It knows nothing of devices, play or goods. The
completely offline game has no accounts.

## Signing in, and selling an item

```mermaid
sequenceDiagram
  participant P as page
  participant A as accounts
  participant F as features
  participant G as game
  P->>A: signIn, with the email and password
  A-->>P: the session, in a cookie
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

Accounts reads the session from the cookie, so no call names an account or a session. A call that
needs a session answers `signed-out` without a live one.

```ts
// modules/accounts, in its contract
await accounts.signIn({ email, password, code: null, remember: true, endsOther: false });
// → { kind: 'signed-in', profile }, and the cookie is set
//   | { kind: 'needs-code' }     the password was right. Ask for the authenticator's code, call again
//   | { kind: 'other-session' }  another device is signed in. Warn the player, call again with endsOther
await accounts.readToken(); // → { kind: 'token', token, accountID, expiresAtMs } | { kind: 'signed-out' }

interface PageCalls {
  readonly signIn: (input: SignInInput) => Promise<SignInAnswer>;
  readonly signOut: () => Promise<SignedOut>; // a repeat answers the same
  readonly readToken: () => Promise<TokenAnswer>;
  readonly readProfile: () => Promise<
    SignedOut | { readonly kind: 'profile'; readonly profile: Profile }
  >;
  readonly signYes: (input: YesInput) => Promise<YesAnswer>;

  readonly startSignUp: (input: { email: string }) => Promise<CodeSent>;
  // uses nothing up, so the page can ask for the rest once the code is right
  readonly checkSignUpCode: (input: { email: string; code: string }) => Promise<CodeAnswer>;
  readonly finishSignUp: (input: SignUpInput) => Promise<SignUpAnswer>;
  readonly startReset: (input: { email: string }) => Promise<CodeSent>;
  readonly finishReset: (input: ResetInput) => Promise<{ readonly kind: 'link-gone' | 'reset' }>;

  readonly changePassword: (
    input: Proven & { next: string },
  ) => Promise<ProvenAnswer | { readonly kind: 'changed' }>;
  readonly startEmailChange: (
    input: Proven & { email: string },
  ) => Promise<CodeSent | ProvenAnswer>;
  readonly finishEmailChange: (input: { email: string; code: string }) => Promise<EmailAnswer>;
  // uri carries the secret into the player's authenticator app
  readonly startTwoFactor: (
    input: Proven,
  ) => Promise<ProvenAnswer | { readonly kind: 'started'; readonly uri: string }>;
  readonly finishTwoFactor: (input: {
    code: string;
  }) => Promise<SignedOut | { readonly kind: 'code-wrong' | 'on' }>;
  readonly stopTwoFactor: (input: Proven) => Promise<ProvenAnswer | { readonly kind: 'off' }>;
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
  readonly code: string | null; // from the authenticator app
  readonly remember: boolean; // the session lasts 7 days, or 24 hours without it
  readonly endsOther: boolean;
}

type SignInAnswer =
  | CodeNeeded
  | { readonly kind: 'signed-in'; readonly profile: Profile }
  | { readonly kind: 'other-session' | 'wrong' }; // wrong never says if it was the email or the password

// how a player proves who they are again, before a change that a stolen session could use
interface Proven {
  readonly password: string; // the one they have now
  readonly code: string | null;
}
type ProvenAnswer = CodeNeeded | SignedOut | { readonly kind: 'wrong' };
type CodeNeeded =
  | { readonly kind: 'code-wrong' | 'needs-code' }
  | { readonly kind: 'wait'; readonly untilMs: number }; // too many wrong codes

type SignedOut = { readonly kind: 'signed-out' };
type CodeSent = { readonly kind: 'code-sent' }; // the same whether or not the email has an account
type CodeAnswer = { readonly kind: 'code-gone' | 'code-right' | 'code-wrong' }; // gone: ask for another

interface SignUpInput {
  readonly email: string;
  readonly code: string;
  readonly username: string;
  readonly name: string;
  readonly password: string;
}
type SignUpAnswer =
  | { readonly kind: 'signed-in'; readonly profile: Profile }
  | { readonly kind: 'code-gone' | 'code-wrong' | 'username-taken' };

interface ResetInput {
  readonly email: string;
  readonly token: string; // from the link in the email
  readonly password: string;
}
type EmailAnswer =
  | SignedOut
  | { readonly kind: 'changed' | 'code-gone' | 'code-wrong' | 'email-taken' };
```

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
  readonly secret: string | null; // from the request
  readonly write: (session: { secret: string; expiresAtMs: number } | null) => void; // null clears it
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

Only tests import it, as [the walls](./walls.md#lint-rules) hold for every package in `testing/`. It
refuses another account's avatar as accounts does, so no test passes on a yes that a player couldn't
get.

### The tables

```sql
-- accounts.db. modules/accounts alone writes it. Every hash but the password's is SHA-256
CREATE TABLE accounts_accounts (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  password_hash TEXT,                        -- null: the player has to reset it
  two_factor_secret TEXT,                    -- null when off
  next_two_factor_secret TEXT,               -- started, and not yet proved with a code
  last_code_period INTEGER,                  -- no code of this 30-second period or before works again
  wrong_code_count INTEGER NOT NULL DEFAULT 0, codes_wait_until_ms INTEGER,
  created_at_ms INTEGER NOT NULL) STRICT;
CREATE TABLE accounts_sessions (id TEXT PRIMARY KEY, secret_hash TEXT NOT NULL UNIQUE,
  account_id TEXT NOT NULL UNIQUE REFERENCES accounts_accounts (id), -- so an account has one session
  created_at_ms INTEGER NOT NULL, expires_at_ms INTEGER NOT NULL) STRICT;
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

**The session:**

- `signIn` answers `other-session` when the account has a live session. With `endsOther`, one
  transaction deletes it and writes the new one.
- The cookie holds a random secret of 32 bytes, and the table its hash. The session's ID is another
  random value, for tokens and logs. The secret goes in neither.
- The cookie is `__Host-session`, with `HttpOnly`, `Secure`, `SameSite=Strict` and `Path=/`. It
  lasts as long as the session, and nothing makes a session longer.
- `signOut` deletes the row and clears the cookie. The device
  [leaves the account](./device.md#constraints) before the page calls it.
- A password reset ends the session. A password change keeps it, because the player is there.

**Calls from the page:**

- Every call is a `POST` of JSON. Accounts answers 403 unless the `Origin` header is the page's
  address, which is a setting, so no other site can use a player's cookie.
- Two tabs share the cookie. When another account signs in, the device drops a token whose
  `accountID` isn't its own, and acts as it does with no session.
- The web service allows one address 10 calls a minute, together, to `signIn`, `startSignUp`,
  `checkSignUpCode`, `finishSignUp`, `startReset` and `finishReset`. It counts them in memory.

**Passwords and codes:**

- For an unknown email or an account with no password, accounts checks a fixed hash, so that every
  `wrong` takes as long.
- Hashing runs before the transaction, which then checks that the row still holds the hash it read.
- An authenticator code works in its own 30 seconds and the 30 before and after. Accounts checks it
  only after a right password.
- Five wrong authenticator codes in a row stop the account's codes for 15 minutes, right ones
  included. A right one starts the count again.
- An emailed code has 6 characters, letters and digits with no `0`, `O` or `I`. A reset link holds a
  random token of 32 bytes. Both last 10 minutes and work once, and the fifth wrong try ends them.
- An email address gets at most one email of each purpose a minute. A sooner call answers
  `code-sent` and sends nothing.
- `startSignUp` for an email that has an account sends a message that says so, and no code.
  `startReset` for one that has none sends nothing. The answers don't differ.
- `finishSignUp` uses up the code, writes the account and starts its session in one transaction.
  When the reply is lost, the player signs in with the password that they chose.
- An email change and a new password each send a message to the address that the account had before.

**Email:**

- The row in `accounts_emails` is written in the same transaction as the code or the change. A loop
  sends it at once, and tries again after 10 seconds, then twice as long each time, up to 5 minutes.
- The loop drops a code's email when the code ends, and any other after a day.
- A `refused` email is dropped. `unknown` is tried again, with the row's ID as Resend's idempotency
  key, so that the player gets one copy.

**A yes:**

- A yes lasts 5 minutes. A yes to list an item covers the listing's terms until the listing ends.
- Accounts asks the game whose avatar it is for every yes, and keeps no answer, so a deleted avatar
  gets none.
- Accounts signs only the text that `writeYes` makes, with a key that signs nothing else. It doesn't
  judge the moves. The ledger does.
- The web app asks for a yes in one place, outside every feature's folder. It draws the moves
  themselves, and no words from the feature, so a player agrees to what the ledger will do. No
  feature's screen calls `signYes`.

**The live session:**

- `readSession` answers the game alone, as [the calls between services](./service-calls.md) say. A
  session is live while its row is there and its time hasn't come.
- Accounts deletes the old session before it answers a new sign-in. A replaced device therefore
  can't get a sign-in number, take the account or delete an avatar, though its token lasts 5 minutes
  more.

**After a restore:**

- The file's [`onRestore`](./sqlite.md#constraints) deletes every session, code and unsent email.
  Each player signs in again.
- When `lostMs` is more than 60,000, it also clears every `password_hash`. A password that a player
  had replaced would otherwise work again.

**Metrics:**

- Count sign-ins, sign-ups, wrong passwords, wrong codes, waits, yeses and refused origins. Count
  each email by how it ended, and alert when one is dropped.

## Copying today's accounts

A command in the accounts service's image does it once, during [the switch](./switch.md#the-switch),
before the service first starts on its file.

| Today, in Postgres                | In `accounts.db`                                          |
| --------------------------------- | --------------------------------------------------------- |
| `users.id`                        | `id`, unchanged                                           |
| `users.email`, `username`, `name` | The same                                                  |
| `users.password_hash`             | The same. `Bun.password.verify` reads argon2id and bcrypt |
| `users.created_at`                | `created_at_ms`                                           |
| `verifications` of type `2fa`     | `two_factor_secret`                                       |

- Sessions, reset tokens, unfinished codes and `users.seed` stay behind. So do avatars, because the
  new game starts with none. Everyone signs in once.
- The command reads the old database in one read-only transaction, and writes the new file in one.
  It refuses a file that has an account.
- It writes nothing when an email or a username clashes, or when an authenticator isn't SHA-256 with
  6 digits and 30 seconds. It then prints the account's ID, and never the row.
- It ends by reading both sides again, and fails unless every account matches.
- The old database's address is a secret of that run alone. The pull request after the switch
  deletes the command and the secret.

## Tests

| Case                                                                 | What must hold                                       |
| -------------------------------------------------------------------- | ---------------------------------------------------- |
| A laptop's session ends, and its token asks for a sign-in number     | Refused, and so are a takeover and a delete          |
| Two devices sign in at once with `endsOther`                         | One session is left, and the other gets `signed-out` |
| A yes for another account's avatar, or for a deleted one             | `not-yours`                                          |
| The game is down while a player asks for a yes                       | `unknown`, and the same call works later             |
| One character of the moves, the key or the end time changes          | The ledger answers `no-consent`                      |
| A player token is sent as a yes, and a yes as a token                | Both are refused                                     |
| A form on another site, and on another subdomain, posts to `signYes` | 403                                                  |
| An authenticator code is used twice                                  | The second is `code-wrong`                           |
| Five wrong codes, then the right one                                 | `wait`, until 15 minutes have passed                 |
| `wrong` for an unknown email and for a wrong password                | The same answer, and one hash checked for each       |
| Accounts is killed after it writes a code, before it sends the email | The email goes once it is back                       |
| A file is restored                                                   | No old cookie, code or link works                    |
| A copied account signs in with its old password and authenticator    | Its yes moves an item                                |
| Another account signs in in a second tab                             | The first tab's device sends nothing under its token |

## Build steps

1. **Sign and check.** Add `signPlayerToken`, `signText`, `isSigned` and the test signer. The
   accounts service only starts and reports its health. The first sale needs no more than this.
2. **Sign players in.** Add the tables, sign-up, sign-in, the session, `readToken`, `readSession`,
   `signYes` and the email loop.
3. **Add resets, changes and the authenticator,** for each account page that exists today.
4. **Copy the accounts,** and add what a restore does. Run the command on a copy of the old
   database.

## Designer's calls and assumptions

- **A call that needs an authenticator code is sent again whole, with the code.** Accounts then
  stores no half-finished sign-in.
- **The session is one secret that never changes,** and a player token comes from it alone. Tokens
  that rotate would need rules for two tabs that refresh at once.
- **A new email, a new password and a change to the authenticator each ask for the password.** An
  open browser alone then can't take an account.
- **One session, its 24 hours or 7 days, and the limits on names are today's.**
- **Assumes Resend keeps an idempotency key for 24 hours,** as its documentation says. Check it in
  step 2. If it's shorter, drop an unsent email that much sooner.

## Accepted risks

- **Somebody who has a password can stop its codes for 15 minutes at a time.** The player sees it at
  sign-in, and a new password ends it.
- **A stranger can use up the tries of a sign-up code,** or make an email arrive each minute. The
  person asks for another code.
- **A password changed in the last minute before a dead disk is the old one again.** The player sees
  that the new one fails, and sets it once more.
- **When a sign-in's reply is lost, the next try asks about another device,** which is this one. The
  player goes on, and it works.

## Builder decides

- The words in each email and form, how an answer maps to HTTP, and the shape of `values_json`.

## Out of scope

- The forms and the place that shows a yes, which `web-app.md` designs.
- Deleting an account, signing in through another company, and an app outside a browser.
