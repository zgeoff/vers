# signup

A new player signs up with an email address, types the 6-character code from the welcome email,
fills in a profile, and creates a first avatar. The game then opens on the world map, signed in.
Every other feature plays as the account this one makes.

## Sub-features

- Email step: `/signup` takes an email address, and moves to `/verify-otp`, which asks for the code.
- Welcome email: the accounts service sends a code, which the local stub captures.
- Code step: six code boxes. A code typed into the first box fills all six.
- Profile: `/onboarding` takes a username, a name, a password twice, the terms checkbox and
  "Remember me", which starts ticked. "Create an Account" stores the user and signs in.
- First avatar: `/avatars/create` takes a name and an economy mode, Trade or Self-Found. "Create
  Avatar" opens `/explore`, with a `Switch avatar (<name>)` link in the game's navigation.

## How a user reaches it

- The `Sign up` link on the landing page, or `/signup`.
- The `Create an account` link on `/login`.
- The link in the welcome email opens `/verify-otp` with the code filled in.

## How to drive it

Use the account name from the conventions, such as `heron`. The code changes with each email, so
read it with `bun verify action read-email --to wv-heron@qa.versidle.com`, and type it with
`bun verify browser type --role textbox --name "pin code 1 of 6" --value <code>`.

```wringer
bun verify browser goto /signup
bun verify browser type --role textbox --name Email --value wv-heron@qa.versidle.com
bun verify browser click --role button --name Signup
bun verify browser snapshot --until-url /verify-otp
bun verify browser click --role button --name Verify
bun verify browser snapshot --until-url /onboarding
```

On `/onboarding`, fill the profile, tick the terms, and wait for the avatar form. The URL moves to
`/avatars/create` before the form shows, so wait on its button's text:

```wringer
bun verify browser type --role textbox --name Username --value wv_heron
bun verify browser type --role textbox --name Name --value "Heron Wren"
bun verify browser type --role textbox --name Password --value Verify-pass-123
bun verify browser type --role textbox --name "Confirm Password" --value Verify-pass-123
bun verify browser check --label "Agree to terms"
bun verify browser click --role button --name "Create an Account"
bun verify browser snapshot --until-text "Create Avatar"
```

Name the first avatar, and wait for the game:

```wringer
bun verify browser type --role textbox --name Name --value Wvheron
bun verify browser click --role button --name "Create Avatar"
bun verify browser snapshot --until-url /explore
```

To show the account and its avatar exist beyond the page, read their rows before and after. Read the
account with `query-accounts`, because accounts live in the accounts service's own file. Read the
avatar from Postgres with `db query`:

```wringer
bun verify action query-accounts --query "select id, username from accounts_users where email = 'wv-heron@qa.versidle.com'"
bun verify db query "select user_id, name, mode from avatars where name = 'Wvheron'"
```

## Gotchas

- A taken email address still moves on to `/verify-otp`, and gets an email that says the account
  exists, with no code, so `read-email` times out. Pick another name, or run `action remove-account`
  on the old account first.
- A Signup click within 1.5 s of `browser goto` lands inside the form's window, as the conventions
  say. Click it again.
- The terms `browser check` takes about 15 s and then succeeds, because a styled box covers the
  input, and the check waits out its timeout before it clicks the input itself.
- `read-email` reads the last email to the address. After a second Signup click, it waits for the
  new email, and the older code no longer works.
- An avatar name with a digit or a space stays on the form, and marks the Name field invalid with a
  message under it.
