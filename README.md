<div align="center">
  <h1>vers</h1>

  <p>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue" alt="AGPL-3.0 license"></a>
  </p>

  <p>
    <a href="https://versidle.com">Play</a> •
    <a href="./docs/README.md">Documentation</a> •
    <a href="./docs/architecture/overview.md">Architecture</a>
  </p>
</div>

**vers** is an idle RPG for the browser and the desktop, and an excuse to over-engineer one. Your
own computer runs the game, and the server pays for an online fight only after it plays that fight
again.

It's a very slow work in progress.

## Run it

```sh
bun install
bun run verify:install-browser
bun verify use --target local
bun verify up --human
```

The last command builds the site, starts it with its five services on empty files, and prints its
address. Sign up there and play at `/play`. No email leaves your machine, so read the code it sends
with `bun verify action read-email --to <your_email>`. `bun verify down` stops everything.

## Try a fight

[The workshop](./docs/design/avatar-chain/workshop.md) plays fights from the command line, on the
rules in your checkout's `modules/rules`. Run `bun install` first. You don't need the backend. Watch
one fight against the woods pool, hit by hit:

```sh
bun workshop fight explain --content-file modules/play/starting-content.json --pool woods \
  --difficulty 1 --build '{"level":1}' --fight 0 --human
```

Compare level 1 with level 2 against the same pool, over 1,000 fights each:

```sh
bun workshop fight compare --content-file modules/play/starting-content.json --pool woods \
  --difficulty 1 --build '{"level":1}' --second-build '{"level":2}' --human
```

To compare the pool with your own version of it, edit a copy of `starting-content.json` and keep its
IDs. Then run `compare` with `--second-content-file <copy>` in place of `--second-build`. Run
`bun workshop fight --help` for the other commands.

## Features

- **[Same seed, same fight](./docs/design/avatar-chain/engine.md):** every roll in a fight comes
  from its seed, so the same inputs give the same fight on every machine.
- **[Trust, but replay](./docs/design/avatar-chain/proving.md):** the server plays each fight again,
  and pays only when it gets the same answer. A completely offline avatar never meets the server.
- **[Progress while you're away](./docs/design/avatar-chain/fight-to-pay.md):** your device plays on
  offline, and the server checks that play when you reconnect.
- **[A map that never ends](./docs/architecture/game/worldmap.md):** each avatar gets its own
  infinite world, and the server keeps what's in it sealed until you get there.
- **[Old rules still count](./docs/design/avatar-chain/rules-versions.md):** a fight is checked
  under the rules it started with, so an update never spoils a fight that is under way.
- **[Typed all the way down](./docs/design/avatar-chain/service-calls.md):** each service has its
  own oRPC contract, and every call to its procedures carries a signed token.

## Documentation

Read [docs/](./docs/README.md) for the architecture, the game design and the runbooks, and
[AGENTS.md](./AGENTS.md) for the checks and the rules for working in this repo.
