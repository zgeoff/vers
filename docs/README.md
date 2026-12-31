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

How the platform is built — system design, data flows, and operational wiring.

- [Overview](./architecture/overview.md) — system architecture, request path, and the project layout

### Services

- [Auth](./architecture/services/auth.md) — sessions, step-up 2FA, OTP/TOTP verification, and
  service-to-service tokens
- [Service contracts](./architecture/services/service-contracts.md) — contract-first oRPC mechanics
  and change discipline

### Game

- [Game simulation](./architecture/game/game-simulation.md) — the deterministic client sim, activity
  starts, and checkpoint streams
- [Seed chain](./architecture/game/seed-chain.md) — the forward sequence of positions each activity
  draws from: where a chain starts, how its two anchors move, and what a rejection undoes
- [Offline reconcile](./architecture/game/offline-reconcile.md) — how progress made without the
  server is delivered, checked, and settled in play order on reconnect
- [Game entropy](./architecture/game/game-entropy.md) — entropy sources, sealed salt, and reward
  provenance
- [Item generation](./architecture/game/item-generation.md) — the entropy-agnostic interpreter that
  turns a digest into item content: roll streams, versioned tables, craft constraints
- [World map](./architecture/game/worldmap.md) — the per-avatar infinite graph: public hex-lattice
  geometry, server-sealed content, reveal projection, and biome terrain
- [Replay verification](./architecture/game/replay-verification.md) — the queue-fed verifier,
  settlement, and the sim-version registry that keeps old engine builds replayable
- [Glossary](./architecture/game/glossary.md) — the terms the game docs share, each defined once

## Designs

What is designed and not built yet.

- [One chain for everything an avatar does](./design/avatar-chain/README.md) — the avatar's rules,
  the versioned file that the device and the server both run, how play is sent and proved, the
  device's half, and the tools that try content and attack the new core

## Runbooks

Procedures an operator or an agent runs by hand.

- [Rules file](./runbooks/rules-file.md) — play the same recorded chains on each engine
- [SQLite trials](./runbooks/sqlite-trials.md) — time forced writes and check recovery on Fly and in
  Safari
- [Provisioning](./runbooks/provisioning.md) — stand the Fly fleet, the Neon project, and agent
  database access up from nothing, and tear them down
- [Infra](./runbooks/infra.md) — the vers-infra Pulumi program's resource sets, credentials, setup,
  and deploy
- [Dev database](./runbooks/dev-database.md) — local migrations, Neon branches for experiments, and
  the per-worktree clones MCP sessions use
- [Database restore](./runbooks/database-restore.md) — move `main` back in time after an incident,
  bring players back onto the restored state, and rehearse the restore
- [Restore a server's file](./runbooks/server-files.md) — bring back a service's SQLite file from
  its copy in R2, and give a new service its copies
- [The game's services](./runbooks/game-services.md) — create the Fly apps that run the game, with
  their keys and secrets, and reach the running game
- [Checkpoint archive](./runbooks/checkpoint-archive.md) — the daily sweep that archives verified
  checkpoint rows to R2, how to turn it on, and how to restore one activity's rows
- [Load runs](./runbooks/load.md) — run the activity and replay pipeline under load on a local
  stack, and read its report
- [Manual QA](./runbooks/qa.md) — QA accounts, the inbox, the browser tools and the debug hook for a
  manual pass against production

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
- [Crafting entropy](./game-design/crafting-entropy.md) — sealed pre-commit salt, craft positions,
  and item lineage
- [Base classes](./game-design/base-classes.md) — a class as a signature mechanic, the class-design
  laws, and the specialization model
- [Base class template](./game-design/base-class-template.md) — the fill-in sheet for speccing a
  single class against the base-class model
