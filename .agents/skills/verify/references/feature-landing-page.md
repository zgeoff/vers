# landing-page

A visitor who isn't signed in gets the landing page at `/`, with links to log in and to sign up.
Behind the page, the web server answers `/health`, and its RPC proxy passes calls on to the
services. No command here writes game data, so drive it on `local` or on `prod`.

## Sub-features

- Landing page: the `Welcome to vers` heading, the `Log in` and `Sign up` links, and the sections
  about the game below them. The page raises no console error while it loads.
- Health endpoint: `/health` answers whether the server is up, and which commit it serves. A `local`
  run serves no commit.
- RPC proxy: a call to a service through `/api/rpc/` with no session gets the contract's typed
  `UNAUTHORIZED` error, with the reason `missing-session`.

## How a user reaches it

- Open the site's root, `/`, signed out. A signed-in player who opens `/` gets a "Welcome back"
  heading with their name instead, and no `Log in` link.
- `/health` and `/api/rpc/` are what the page and the game call; no link leads there.

## How to drive it

Drive it first after `up`, while the browser has no session. `load-page` waits until the page's
network is idle, and lists each console error and uncaught page error in `data.errors`.

```wringer
bun verify action load-page --path /
bun verify browser snapshot
bun verify http request --path /health
bun verify http request --method POST --path /api/rpc/avatar/getAvatars --body '{"json":{}}'
```

`http request` prints the parsed body as `data.json`. oRPC wraps each body in a `json` field of its
own, so the service's error sits under `data.json.json`.

## Gotchas

- On `prod`, `http request` refuses every write but the anonymous `getAvatars` call above, which the
  target allows because it writes nothing.
- `browser goto /` returns before the page's network is idle, so it can miss a console error that a
  late request raises. Load the page with `load-page` when you check for errors.
