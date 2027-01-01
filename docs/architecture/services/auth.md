# Auth

The web edge and the domain services split authentication and step-up authorization by role. The
edge runs the credential and code flows, holds the session cookie, and signs the service-to-service
token for its own outbound calls. Durable state lives in the accounts service: sessions, step-up
transactions and grants, password credentials, reset tokens and TOTP verifications. It holds them in
one SQLite file, `accounts.db`, makes each change in one transaction, and runs one transaction at a
time. The accounts service also sends the emails that carry a code or a reset link. A queued email
is a row in the same file, so a restart loses none. Services never authenticate with cookies. The
edge validates the session and passes each service a short-lived token naming the acting user when
the call has one. A service trusts the token's claims and nothing else
([service contracts](./service-contracts.md)).

## Session lifecycle

```mermaid
stateDiagram-v2
  [*] --> unverified: login or onboarding writes the session row
  unverified --> unverified: 2FA on the account, the code prompt holds the pending session id
  unverified --> verified: sign-in verifies the session, which mints the token pair and evicts the user's other sessions
  unverified --> [*]: expiry, eviction by a newer verify, a password reset, or a password change on another session
  verified --> verified: a refresh re-mints the access token, and rotates the refresh token once the session outlives its short lifetime
  verified --> [*]: logout, eviction by a newer verify, a password reset, a password change on another session, or revocation
```

A login validates the honeypot and the fields, then checks the email and password against the
accounts service. A wrong email or password reports one form-level error, never which was wrong. The
accounts service then writes an unverified session row, with a longer lifetime when the player asks
to be remembered. With 2FA on the account, the edge redirects to the code prompt carrying the
pending session id; without it, sign-in completes directly. Onboarding creates the user, then the
session, then completes the same sign-in. An onboarding retry that finds the email already taken
checks the submitted password: a match signs the player in through the same path, and a mismatch
reports that the account exists.

Sign-in redirects to a force-logout prompt when the account already has another session row;
otherwise it verifies the session and seals the cookie. Verifying a session mints the first access
and refresh token pair, marks the row verified, and evicts every other session of the same user in
one transaction. A unique index refuses a second verified session for one user. Each token is a JWT
subject-bound to the user and signed with the accounts service's private key. The edge verifies the
access token's signature against the accounts service's published key set, selected by the token's
key id, and requires the token's subject to match the cookie's user before it trusts any claim; a
token no published key signed, or whose subject is not the cookie's user, reads as signed out.

Access tokens are short-lived. A refresh call re-mints the access token, and rotates the refresh
token only once the session has outlived its short lifetime. A rotation opens a bounded grace window
on the session, and the accounts service answers the previous refresh token presented inside that
window with the current refresh token and a fresh access token, so two refresh calls racing on one
session converge on the same refresh token. The previous refresh token presented after the window
closes, or an expired session, revokes the session.

A signing key rotates through an overlap window in which the service signs with the new key and
publishes both, and a refresh token is matched against the session row rather than verified by
signature, so a rotation never invalidates a live session. A service token can outlive its session
by its own short lifetime, so the edge re-confirms the session still exists when resolving the
caller with a fresh access token, and an evicted device is signed out the next time the edge
resolves its session.

The session cookie is httpOnly, same-site lax, secure in production, and sealed by an app secret
with iron-session. Each write seals the cookie for the time left until the session's stored expiry,
so a later write never extends it, and a write after that expiry clears the cookie instead. An
unseal failure never throws, and an absent token is how the edge observes "signed out". The edge
logs a warning for a cookie that fails to unseal for any reason other than its expiry, because that
is the only sign of a tampered cookie or a changed secret. A partial session, one missing any of the
session id, access token, or refresh token, reads the same way. The edge runs the logout path before
it redirects to login. A service's defined `UNAUTHORIZED` caught by `withRequiredSession` takes the
same logout path and redirect.

When a player logs out, the edge clears the cookie only after the accounts service has deleted the
session, so a logout never reports success while the session still exists.

## Step-up authorization

```mermaid
flowchart TD
  M["sensitive mutation<br>email change, password change, disabling 2FA"] --> A{"live 2FA verification<br>for the target?"}
  A -->|no| R[the mutation runs]
  A -->|yes| T{"valid, unused step-up grant<br>on the resubmission?"}
  T -->|yes| R
  T -->|no| P[the edge asks the accounts service for a pending transaction]
  P --> Q[challenge for a code]
  Q --> F{"attempt reserved on<br>the pending transaction?"}
  F -->|yes| C{"code valid?"}
  F -->|none left| X[abandoned]
  C -->|yes| K["consume the pending transaction,<br>issue a step-up grant"] -->|resubmission| M
  C -->|no| Q
```

A sensitive mutation runs behind a fresh code check when its target has live 2FA verification.

One handler verifies the challenge for every gated mutation, and a valid code consumes the pending
transaction atomically. It reserves one of the pending transaction's five attempts before it checks
a code, and checks nothing once none are left. The accounts service reserves in a single update, so
submissions sent at once share the same five.

A pending transaction is a row with its action, target, IP, and owning session, and the database
cascade-deletes it with the session. The accounts service ignores an expired row at consume time and
sweeps expired rows on the next create, and consuming a row rejects a request whose action, IP,
session, or target does not match it.

A step-up grant is the proof that a code check passed, and it round-trips through the browser
between the code check and the mutation. Consuming a pending transaction issues the grant: the
accounts service stores a row with the transaction's action, target, and owning session under the
hash of a random opaque token, and returns the token once. The edge holds no step-up state, so any
edge process, including one started after a deploy or a restart, redeems a grant that another
process issued. Redeeming deletes the row in one statement that matches the token's hash, the
action, the target, and the caller's session, and that skips an expired row. A grant therefore
redeems once, and only for the pending transaction's mutation and session. A redemption that does
not match leaves the grant in place. The database cascade-deletes a grant with its session, so a
logout revokes it, and the accounts service sweeps expired grants each time it issues one.

Only the edge's server code requests a grant, after it checks the code. The browser proxy
([service contracts](./service-contracts.md#the-client-side)) refuses every call to the accounts
service, so a browser cannot consume a pending transaction it created itself.

## TOTP verification

The accounts service issues and checks TOTP codes, one verification row per target and type. An
emailed code (onboarding and an email change) carries an expiry; an authenticator code (2FA and 2FA
setup) is checked in the current TOTP period and the two adjacent periods. Verifying consumes an
emailed code on success and deletes its row. An authenticator row stays and records its last
verified code and time, so a repeat of the last verified code within the replay window matches zero
rows. The service also returns the authenticator-app URI for a pending 2FA setup.

## Credentials and password reset

The accounts service verifies a password at login. A password reset rewrites the hash and deletes
every session of that user in one transaction. A password change does the same, but keeps the
session that the caller's service token names, and changes nothing when that session is gone. Each
one raises the account's password version. The password check returns the account's ID and the
version it checked against. The edge signs the player in to that account without looking the email
up again. The service refuses to create a session or change the password with an older version, so
nothing that began with the old password takes effect after a reset or a change. The service stores
a reset token as its hash, the token reaches the user only through the URL in the reset email, and
the reset matches it in constant time. A reset or a change clears the stored token.

## Service-to-service tokens

Every service RPC over the private network carries a short-lived JWT signed with an Ed25519 keypair.
The issuer claim and the key id both name the minting service, the subject names the acting user and
is omitted for a verified-anonymous call, an optional session claim names the acting session, and
the audience is the target service's registered audience. A scope claim marks a token the edge mints
for one route only, and a procedure that requires a scope refuses a token without it. Every issuer
holds a private key that no other app holds: the web edge for its outbound calls, the replay service
for its calls toward the keys service and the version-pinned replay providers, and the activity
service for its calls toward the keys service and the wake call a committed append sends toward the
replay service.

The service runtime verifies every token sent to `/rpc` before any RPC handler runs, against a key
set registering every issuer's public key under its key id. A token's claimed issuer must be a known
issuer and equal its key id, and the signature validates only against that issuer's registered key.
Each service declares the issuers it accepts, so a leaked minting key reaches only the services that
name its issuer. The runtime rejects a bad token with a plain 401 and a token from an issuer the
service does not accept with a plain 403 ([service contracts](./service-contracts.md)).

## QA seeding route

The `qa:seed` script asks the edge's `/api/qa` route for a QA account: a test account whose email
address ends in `@qa.versidle.com`, with an avatar at level 1
([manual QA](../../runbooks/qa.md#run-a-pass)). The script sends a bearer token in place of a
session cookie. On its first call, the accounts service creates the user. On its second, the game
service creates the avatar. The `qa:reset` script finds the user through the same route, and the
game service deletes each of its avatars. A new avatar of the same name takes the place of each,
unless the script removes the user too.

The edge checks each request to `/api/qa` in this order:

1. While the web app's `QA_SEED_TOKEN` variable is unset, the edge answers 404.
2. When the bearer token differs from `QA_SEED_TOKEN`, the edge answers 401. It compares SHA-256
   digests of the two tokens in constant time.
3. When the URL path after `/api/qa/` names no QA procedure, the edge answers 404. The procedures
   are the game service's `createTestAvatar` and `resetTestAccount`, and `createUser`, `getUser` and
   `removeUser` of the accounts service's `qa` group. The edge also answers 404 to a game procedure
   while the web app's `GAME_URL` or `SIGNING_KEY` variable is unset.
4. When a request for the game names a user ID that the accounts service doesn't hold as a QA user,
   the edge answers 403. The game service can't check this, because it stores no email address.

The edge sends an admitted request to the service that owns the procedure, and the QA token never
leaves the edge. An accounts call carries a service token with no subject and the scope claim
`qa:seed`. The `qa` group refuses an email address outside `qa.versidle.com`, so the QA token
reaches no player's account. The edge signs a game call with the web app's own key, as
[a call between the new services](../../design/avatar-chain/service-calls.md#calls-between-services)
is signed. These checks keep a browser out of the QA procedures:

- The browser proxy answers a browser call to a QA procedure with 404
  ([service contracts](./service-contracts.md#the-client-side)).
- At `/rpc`, the accounts service answers `FORBIDDEN` to a token without the `qa:seed` scope. The
  browser proxy never mints that scope. At `/services`, it takes a QA call from the web service's
  key alone, on a path that the edge never forwards for a browser.
- The game service takes both calls from the web app's key alone, on a path that the edge never
  forwards for a browser.

In production, each web app machine gives each client IP 10 requests a minute to any path under
`/api/qa`, whatever the method, the same budget as a sign-in form submission.
