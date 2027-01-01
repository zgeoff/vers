# signup

A new player signs up with an email address, types the 6-character code from the welcome email, and
fills in a profile. The player is then signed in, and `/play` asks for a first avatar. Use the
account this one makes for each feature that needs a login.

## Sub-features

- Email step: `/signup` takes an email address, and moves to `/verify-otp`, which asks for the code.
- Welcome email: the accounts service sends a code, which the local stub captures.
- Code step: six code boxes. A code typed into the first box fills all six.
- Profile: `/onboarding` takes a username, a name, a password twice, the terms checkbox and
  "Remember me", which starts ticked. "Create an Account" stores the user and signs in.
- After the profile: a sign-up that began at the game's "Sign in", or at a path with
  `redirect=/play`, ends at `/play`. Any other opens a page of the original game, which `local`
  doesn't run, so it shows "Something went wrong".
- First avatar: `/play` opens on a form that takes a name and an economy mode, Trade or Self-Found.
  "Create Avatar" opens the map, with a `Switch avatar (<name>)` link in the game's navigation.

## How a user reaches it

- The `Sign up` link on the landing page, or `/signup`.
- "Sign in" on `/play`, then the `Create an account` link on `/login`.
- The link in the welcome email opens `/verify-otp` with the code filled in.

## How to drive it

Use the account name from the conventions, such as `heron`. The code changes with each email, so
read it with `bun verify action read-email --to wv-heron@qa.versidle.com`, and type it with
`bun verify browser type --role textbox --name "pin code 1 of 6" --value <code>`.

```wringer
bun verify browser goto "/signup?redirect=/play"
bun verify browser type --role textbox --name Email --value wv-heron@qa.versidle.com
bun verify browser click --role button --name Signup
bun verify browser snapshot --until-url /verify-otp
bun verify browser click --role button --name Verify
bun verify browser snapshot --until-url /onboarding
```

On `/onboarding`, fill the profile, tick the terms, and wait for the game to open:

```wringer
bun verify browser type --role textbox --name Username --value wv_heron
bun verify browser type --role textbox --name Name --value "Heron Wren"
bun verify browser type --role textbox --name Password --value Verify-pass-123
bun verify browser type --role textbox --name "Confirm Password" --value Verify-pass-123
bun verify browser check --label "Agree to terms"
bun verify browser click --role button --name "Create an Account"
bun verify browser snapshot --until-text "Create Avatar"
```

Name the first avatar, and wait for the map:

```wringer
bun verify browser type --role textbox --name Name --value Wvheron
bun verify browser click --role button --name "Create Avatar"
bun verify browser snapshot --until-text "Clear the waves"
```

To show the account and its avatar exist beyond the page, read their rows before and after. Each
service keeps a file of its own:

```wringer
bun verify action query-file --service accounts --query "select id, username from accounts_users where email = 'wv-heron@qa.versidle.com'"
bun verify action query-file --service game --query "select account_id, name, way from play_avatars where name = 'Wvheron'"
```

## Gotchas

- When the email address is taken, you still reach `/verify-otp`, and the email has no code, only a
  note that the account exists, so `read-email` times out. Pick another name.
- The form refuses a Signup click within 1.5 s of `browser goto`, as in the conventions. Click it
  again.
- The terms `browser check` takes about 15 s and then succeeds, because a styled box covers the
  input, and the check waits out its timeout before it clicks the input itself.
- `read-email` reads the last email to the address. After a second Signup click, it waits for the
  new email, and the older code no longer works.
- With a digit or a space in the avatar name, you stay on the form, and it marks the Name field
  invalid with a message under it.
