<div align="center">
  <h1>vers documentation</h1>

  <p>Platform documentation for the vers system.</p>

  <p>
    <a href="./architecture/overview.md">Architecture</a> •
    <a href="./game-design/core-themes-world-fiction.md">Game Design</a> •
    <a href="../AGENTS.md">Agent Guidelines</a>
  </p>
</div>

## Architecture

How vers is built and run.

- [How vers fits together](./design/avatar-chain/architecture.md) — the layers, the folders, the
  services, and how a fight becomes pay. Start here
- [Overview](./architecture/overview.md) — what runs in production, and the path of a request
- [Auth](./architecture/services/auth.md) — sessions, step-up 2FA, and OTP/TOTP verification
- [Avatar rules](./architecture/game/avatar-rules.md) — what starting and ending a fight does to an
  avatar
- [World map](./architecture/game/worldmap.md) — the per-avatar infinite graph: public hex-lattice
  geometry, server-sealed content, reveal projection, and biome terrain

## Designs

What the finished game is.

- [The design of vers](./design/avatar-chain/README.md) — every design, by what you want to build:
  the apps, the device, the servers, the avatar and its fights, items and features, and the tests
- [Follow a fight from the tap to the pay](./design/avatar-chain/fight-to-pay.md) — what happens to
  a fight watched, away, offline or on a second device, and every way that play is lost

## Runbooks

Procedures an operator or an agent runs by hand.

- [Rules file](./runbooks/rules-file.md) — play the same recorded chains on each engine
- [SQLite trials](./runbooks/sqlite-trials.md) — time forced writes and check recovery on Fly and in
  Safari
- [Provisioning](./runbooks/provisioning.md) — rebuild production after losing its Fly apps or the
  trackers' databases
- [Infra](./runbooks/infra.md) — the vers-infra Pulumi program's resource sets, credentials, setup,
  and deploy
- [Restore a server's file](./runbooks/server-files.md) — bring back a service's SQLite file from
  its copy in R2, and give a new service its copies
- [The game's services](./runbooks/game-services.md) — create the Fly apps that run the game, with
  their keys and secrets, and reach the running game
- [Manual QA](./runbooks/qa.md) — QA accounts, the inbox and the browser tools for a manual pass
  against production

## Game design

The game's design language and systems.

- [Core themes and world fiction](./game-design/core-themes-world-fiction.md) — the world's pillars,
  tone, factions, and the vocabulary the other game-design docs use
- [Attributes and damage model](./game-design/attributes-damage-model.md) — damage types, the
  Azimuth attribute system, and the defensive-layer structure
- [Defensive archetypes](./game-design/defensive-archetypes.md) — the emergent defensive layers and
  the activity/encounter structure they defend inside
- [Economy modes and reward integrity](./game-design/economy-modes.md) — economy modes and the
  reward-design rules
- [Crafting entropy](./game-design/crafting-entropy.md) — what a player knows before a craft, and
  which rolls stay sealed
- [Base classes](./game-design/base-classes.md) — a class as a signature mechanic, the class-design
  laws, and the specialization model
- [Base class template](./game-design/base-class-template.md) — the fill-in sheet for speccing a
  single class against the base-class model
