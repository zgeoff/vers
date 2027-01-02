# account-settings

A signed-in player sees the account on `/account`, and changes its email address, its password or
its two-factor sign-in, each on a page of its own.

## Sub-features

- Account page: `/account` shows the email and whether two-factor is on. It links to each change and
  back to the game, and holds "Log out", which the [sign-in map](feature-sign-in.md) covers.
- Change email: `/account/change-email` takes a new address, and emails a code to it. Enter the code
  to confirm the change. The site then opens `/account`.
- Change password: `/account/change-password` takes the current password and the new one twice, then
  opens `/account`. You can then log in with the new password, and the old one fails.
- Step-up: on an account with 2FA, each change first asks for an authenticator code. Can't be
  driven: no command makes an authenticator code, so drive the changes on an account without 2FA.
- Enable 2FA: `/account/2fa/verify` shows a QR code and an `otpauth://` URI with a copy icon, and
  asks for an authenticator code. When the browser refuses the clipboard, you see a message under
  the URI to copy the URI yourself, and the message goes when you copy again. Can't be driven: no
  command makes an authenticator code, clicks the copy icon, which has no role or name, or refuses
  the clipboard.
- Failed send: when "Change email" or "Change password" can't reach the server, the form shows an
  error above the submit button, and you can send it again.
- Settings tabs: Game lists the items that are ready offline, from the [gear map](feature-gear.md).
  For a completely offline avatar, it holds the download and load of the save, in the
  [roster map](feature-avatar-roster.md). Audio and Interface are placeholders, with nothing to
  drive.

## How a user reaches it

- "Open your account" on the Account tab of `/play/settings`, or `/account`, then the link of the
  change.

## How to drive it

Sign up first, as in the [signup map](feature-signup.md), and open the change:

```wringer
bun verify browser goto /play/settings
bun verify browser click --role button --name "Open your account"
bun verify browser click --role link --name "Change email"
bun verify browser snapshot --until-url /account/change-email
bun verify browser type --role textbox --name "New email address" --value wv-wren@qa.versidle.com
bun verify browser click --role button --name "Change email"
```

Then run `bun verify action read-email --to wv-wren@qa.versidle.com`, type the code it prints into
"pin code 1 of 6", and click "Verify". For a password, open `/account/change-password`, fill
"Current password", "New password" and "Confirm new password", and send the form.

To show a change reached the account, read its row before and after. Select it by username, which
stays the same when the email changes:

```wringer
bun verify action query-file --service accounts --query "select id, email, updated_at_ms from accounts_users where username = 'wv_heron'"
```

Then log out, and log in with the new email or password, as in the
[sign-in map](feature-sign-in.md). After a password change, check that the old password fails.

To see a failed send, use the `local` target. `set-network` runs on `live` too, but never change the
account there, because every agent signs in to it. Open the change and fill in the form. Then cut
the network, and send the form:

```wringer
bun verify action set-network --network offline
bun verify browser click --role button --name "Change email"
bun verify browser snapshot --until-text "Something went wrong"
bun verify action set-network --network online
```

With the network back, click the button again to send the form.

## Gotchas

- Every later map types the account's email and password, so note the new ones after a change.
