# account-settings

A signed-in player sees their account on the Account tab of the settings screen, and changes its
email address or its password there.

## Sub-features

- Account tab: `/settings` shows the username, the name, the email, and whether 2FA is on, with the
  links "Change email", "Change password" and "Enable 2FA", and the "Log out" button.
- Change email: `/account/change-email` takes a new address, and emails a code to it. Enter the code
  to confirm the change, and the Account tab then shows the new address.
- Change password: `/account/change-password` takes the current password and the new one twice. You
  can then log in with the new password, and the old one fails.
- Step-up: on an account with 2FA, each change first asks for an authenticator code. Can't be
  driven: no command makes an authenticator code, so drive the changes on an account without 2FA.
- Enable 2FA: `/account/2fa/verify` shows a QR code and an `otpauth://` URI with a copy icon, and
  asks for an authenticator code. When the browser refuses the clipboard, a message under the URI
  asks you to copy it yourself, and it goes when you copy again. Can't be driven: no command makes
  an authenticator code, clicks the copy icon, which has no role or name, or refuses the clipboard.
- Failed send: when "Change email" or "Change password" can't reach the server, the form shows an
  error above the submit button, and you can send it again.
- Settings tabs: Game, Audio and Interface are placeholders, with nothing to drive.

## How a user reaches it

- The `Settings` link in the game's navigation, then the Account tab, which opens first.
- Each change page also opens from its path while signed in.

## How to drive it

Sign up first, as the [signup map](feature-signup.md) says, and open the change from the Account
tab:

```wringer
bun verify browser goto /settings
bun verify browser click --role link --name "Change email"
bun verify browser type --role textbox --name "New email address" --value wv-wren@qa.versidle.com
bun verify browser click --role button --name "Change email"
```

Then run `bun verify action read-email --to wv-wren@qa.versidle.com`, and type the code it prints as
the page asks. For a password, click "Change password", fill "Current password", "New password" and
"Confirm new password", and send the form.

To show a change reached the account, read its row before and after. Select it by username, which
stays the same when the email changes:

```wringer
bun verify action query-accounts --query "select id, email, updated_at_ms from accounts_users where username = 'wv_heron'"
```

Then log out and log in, as the [sign-in map](feature-sign-in.md) says, with the new email or
password. After a password change, check that the old password fails.

To see a failed send, use the `local` target, the only one `set-network` runs on. Open the change
and fill in the form. Then cut the network, and send the form:

```wringer
bun verify action set-network --network offline
bun verify browser click --role button --name "Change email"
bun verify browser snapshot --until-text "Something went wrong"
bun verify action set-network --network online
```

The snapshot shows the error. With the network back, click the button again to send the form.

## Gotchas

- A new address keeps the `wv-` prefix and the `qa.versidle.com` domain, as the conventions say, or
  the game's state hook stops answering for the account.
- Every later map types the account's email and password, so note the new ones after a change.
