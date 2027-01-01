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

**vers** is a browser idle RPG, and an excuse to over-engineer one. Your browser runs the game, and
the server believes your progress only after it replays it and gets the same answer.

It's a very slow work in progress.

## Run it

```sh
bun install
bun run stack start
bun run dev:app-web
```

`bun run stack stop` tears the backend down.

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

- **[Same seed, same world](./docs/architecture/game/game-simulation.md):** every roll comes from a
  seeded stream, so the same inputs give byte-identical results.
- **[Trust, but replay](./docs/architecture/game/replay-verification.md):** the server replays each
  stretch of play under the engine version that made it, then settles it or rejects it.
- **[Progress while you're away](./docs/architecture/game/offline-reconcile.md):** your device plays
  on offline, and the server checks the lot when you reconnect.
- **[A map that never ends](./docs/architecture/game/worldmap.md):** each avatar gets its own
  infinite world, and the server keeps what's in it sealed until you get there.
- **[Old versions still count](./docs/architecture/game/replay-verification.md#sim-version-registry):**
  older engine builds stay replayable, so an update never strands a save.
- **[Typed all the way down](./docs/architecture/services/service-contracts.md):** each service has
  its own oRPC contract, and every call carries a signed service token.

## Documentation

Read [docs/](./docs/README.md) for the architecture, the game design and the runbooks, and
[AGENTS.md](./AGENTS.md) for the checks and the rules for working in this repo.
