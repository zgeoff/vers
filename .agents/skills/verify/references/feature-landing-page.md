# landing-page

A visitor who isn't signed in gets the landing page at `/`, with links to log in and to sign up.
Behind the page, the web server answers `/health`, and passes calls on to the services. No command
here writes game data, so drive it on `local`, `live` or `prod`.

## Sub-features

- Landing page: the `Welcome to vers` heading, the `Log in` and `Sign up` links, and the sections
  about the game below them. The page raises no console error while it loads.
- Play completely offline: the section of that name links to `/play`, and to the newest desktop
  build for Windows and for Linux. Each download comes from the repo's GitHub releases.
- Health endpoint: `/health` answers whether the server is up, and which commit it serves. A `local`
  run serves no commit.
- Game calls: a call through `/api/game/` with no token reaches the game, which refuses it with
  a 401.
- Old addresses: a path such as `/respite` or `/explore` opens the same screen under `/play`.

## How a user reaches it

- Open the site's root, `/`, signed out. A signed-in player who opens `/` gets a "Welcome back"
  heading with their name instead, and an `Enter game` link to `/play` in place of `Log in`.
- The page and the game call `/health` and `/api/game/`. No link leads there.

## How to drive it

Drive it first after `up`, while the browser has no session. `load-page` waits until the page's
network is idle, and lists each console error and uncaught page error in `data.errors`.

```wringer
bun verify action load-page --path /
bun verify browser snapshot
bun verify http request --path /health
```

Call the game. Expect: status 401.

```wringer
bun verify http request --method POST --path /api/game/listAvatars --body '{"json":{}}'
```

Open an old address. Expect: `data.url` ends in `/play/respite`.

```wringer
bun verify browser goto /respite
```

## Gotchas

- On `prod`, the only POST that `http request` sends is the anonymous `listAvatars` call above,
  because it only reads. The target refuses every other POST.
- `browser goto /` returns before the page's network is idle, so it can miss a console error that a
  late request raises. Load the page with `load-page` when you check for errors.
