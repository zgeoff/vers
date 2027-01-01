# sign-in

A player with an account logs in with an email and a password, logs out from the game's settings or
the account page, and resets a forgotten password from a link in an email.

## Sub-features

- Log in: `/login` takes an email, a password and "Remember me". When the game sent the player to
  `/login`, the URL's `redirect` names its page, and login returns there. With no `redirect`, login
  opens a page of the original game, which `local` doesn't run.
- Log out: the "Log out" button on the Account tab of `/play/settings`, and the one on `/account`,
  each log out the site and the game, and open the landing page. The game asks first when play still
  waits to be sent, and the button on `/account` opens the game's settings to ask there.
- Forgot password: `/forgot-password` takes an email, and shows "Check your email" whether or not
  the account exists. The reset email holds a link to `/reset-password` with a token.
- Reset password: the link's page takes a new password twice, and you can then log in with it. A
  reset that began at the game's "Sign in" ends at `/play`.
- Two-factor login: an account with 2FA asks for an authenticator code after the password. Can't be
  driven: no command makes an authenticator code.
- Signed in elsewhere: a login while another device plays shows a prompt to take over. See
  [device-takeover](feature-device-takeover.md).

## How a user reaches it

- The `Log in` link on the landing page, or `/login`.
- "Sign in" on `/play` while signed out, which opens `/login` with a `redirect`.
- The `Forgot password?` link on `/login`.

## How to drive it

Sign up first, as in the [signup map](feature-signup.md). Log out, then log in:

```wringer
bun verify browser goto /play/settings
bun verify browser click --role button --name "Log out"
bun verify browser snapshot --until-text "Welcome to vers"
bun verify browser goto "/login?redirect=/play"
bun verify browser type --role textbox --name Email --value wv-heron@qa.versidle.com
bun verify browser type --role textbox --name Password --value Verify-pass-123
bun verify browser click --role button --name Login
bun verify browser snapshot --until-text "Switch avatar"
```

For a reset, open `/forgot-password?redirect=/play` signed out, type the email, and click "Reset
Password". Then run
`bun verify action read-email --to wv-heron@qa.versidle.com --kind reset-password`, which prints the
link's path in `data.path`, and open it with `bun verify browser goto <path>`. Type the new password
into "New Password" and "Confirm Password", click "Reset Password", and log in with the new password
on the login page that opens.

To show a session began or ended, read the account's sessions before and after:

```wringer
bun verify action query-file --service accounts --query "select s.id, s.created_at_ms from accounts_sessions s join accounts_users u on u.id = s.user_id where u.email = 'wv-heron@qa.versidle.com'"
```

## Gotchas

- A reset changes the password that every later map types. Note the new one, or reset it back.
- A login that fails shows its message under the form and stays on `/login`; a login within 1.5 s of
  the page loading shows "Something went wrong", as the conventions say.
