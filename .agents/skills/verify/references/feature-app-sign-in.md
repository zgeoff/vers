# app-sign-in

The desktop app signs in through the player's browser. The app opens a link to `/app-sign-in`, the
player agrees there, and the browser goes back to the app with a code. The app swaps the code for a
session of its own, and the browser stays signed in.

## Sub-features

- Question: the page asks before it signs in the app, and says that the browser stays signed in.
- Way back: "Sign in to the app" sends the browser to the app's address on this computer, with a
  code and the app's own `state`.
- Swap: `POST /api/accounts/swapAppCode` gives the app its session, in place of any older one of the
  app's.
- Sign-out: `POST /api/accounts/endAppSession` ends the app's session alone.
- Signed-out browser: the link opens `/login` first, and comes back to the question after the login.
- Broken link: the page says that the link doesn't work, and offers no button.
- Desktop app: opens the link and swaps the code. Can't be driven: the app isn't built. Use a page
  of the web app as its address.

## How a user reaches it

- The desktop app opens the link. No page of the web app links to it.

## How to drive it

Sign up first, as in the [signup map](feature-signup.md). The link holds the address that the
browser goes back to. Use the port of the run's web app, which `bun verify status` prints in
`endpoints.web`. The challenge below matches a verifier of 43 letters `v`. Open the link with
`bun verify browser goto "/app-sign-in?challenge=7w_YNF9DSfIdPf_pRjSq646_kPr-2-o9NAl16JGghdM&redirectAddress=http%3A%2F%2F127.0.0.1%3A<port>%2Fback&state=ssssssssssssssssssssss"`,
then agree:

```wringer
bun verify browser snapshot --until-text "Sign in to the desktop app?"
bun verify browser click --role button --name "Sign in to the app"
bun verify browser snapshot --until-url /back
```

The code in the URL lasts a minute. Swap it with
`bun verify http request --method POST --path /api/accounts/swapAppCode --body <json>`. Put `code`,
the same `redirectAddress` and `verifier` in the JSON. Read the account's sessions before and after
the swap, then open the game to see the browser still signed in:

```wringer
bun verify action query-file --service accounts --query "select s.id, s.kind, s.created_at_ms from accounts_sessions s join accounts_users u on u.id = s.user_id where u.email = 'wv-heron@qa.versidle.com'"
bun verify browser goto /play
```

## Gotchas

- The web app has no `/back` page, so the browser shows "This page does not exist." there. Read the
  code from the URL.
- A swap with a wrong verifier answers `refused`, and the code still works.
