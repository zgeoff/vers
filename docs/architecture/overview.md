# Overview

Vers is a browser idle game on a microservice backend. A deterministic simulation runs on the
client, the server verifies its results by replay, and each release deploys apps that need updating.
The replay provider apps of older engine builds keep their images, as described under
[Topology](#topology).

## Request path

The web app (`apps/web`) is the only public-facing game deployment. Its TanStack Start server
renders the UI and is the trust edge. It holds the session cookie and validates the session, mints a
short-lived signed service token carrying the acting user's ID when present, and calls domain
services through typed oRPC contract clients over Fly's private mesh. Services verify that token on
every RPC call, do their work against Postgres on Neon, and return typed results.

```mermaid
flowchart LR
    B[Browser] -->|HTTPS| W["app-web<br>TanStack Start"]
    W -->|"oRPC + service token<br>(Fly private mesh)"| S["domain services<br>Elysia on Bun"]
    S -->|Kysely| P[("Postgres<br>(Neon)")]
```

Each oRPC client takes its type from the service's contract package alone
([service contracts](./services/service-contracts.md)).

A user has at most one verified session at a time, so completing a sign-in evicts every other
session on the account, and an evicted device is signed out the next time the edge resolves its
session ([auth](./services/auth.md)).

## Topology

Each domain service is its own Fly deployment, reachable only on the private mesh. The web app,
Umami, Bugsink and each domain service keep one machine running, and Fly never stops it. The replay
service runs off the request path: it carries no player traffic, and the activity service requests a
wake each time an append leaves unverified work. Older engine builds stay replayable through
per-version replay provider apps. The deploy CLI provisions one for each new engine build, and it
keeps running an image for that build, so these apps can stay on an older SHA after a later release
([sim-version registry](./game/replay-verification.md#sim-version-registry)).

Each server image that CI builds comes from a repo Dockerfile. The external accounts and settings
around the fleet, such as Neon, Axiom and the GitHub repo, live in the `infra/` Pulumi program,
which the main workflow applies when it detects an infrastructure change and the preview passes the
guard ([infra deploys](../runbooks/infra.md)).

## Data

The shared Neon database holds several shapes of game data, and it scales to zero when nobody is
playing. Every table is accessed through Kysely and migrated by kysely-ctl in `@vers/db`. Users,
sessions, verifications and unsent emails live outside it, in `accounts.db`, a SQLite file on the
accounts service's own volume ([server files](../runbooks/server-files.md)). An avatar row names its
user by ID, and no constraint spans the two stores.

- **Avatars** — each user's avatars, and the active one.
- **The activity checkpoint tables** — an append-only checkpoint log plus a per-activity head row
  that carries the simulation's progress and the cursors its verification advances
  ([checkpoint streams](./game/game-simulation.md#checkpoint-streams)).
- **Seed chain state** — one row per `(avatar, chain scope)` pair, which hands each activity at a
  scope the seed it draws from ([the seed chain](./game/seed-chain.md)).

## Game layer

The site serves the game at `/play`, which
[how vers fits together](../design/avatar-chain/architecture.md) describes. It runs on its own
[avatar rules](./game/avatar-rules.md) and its own services. The rest of this section describes the
original game, which no page of the site leads to.

The simulation is deterministic. A seeded tick engine (`@vers/idle-core`) runs combat in a
SharedWorker on the client and emits a stream of hash-chained checkpoints
([game simulation](./game/game-simulation.md)). Encounter derivation lives in shared libraries
rather than a service and is a pure function of the activity seed, node descriptor and pinned
content, so the client and the verifier compute identical encounters from the same inputs.

The server trusts progress only through replay. The client submits checkpoint batches to the
activity service, and the verifier replays the same seeds server-side and compares results before
progress settles ([replay verification](./game/replay-verification.md)). The checkpoint hashes chain
the stream together but do not attest combat outcomes. Replay is the proof, for offline progress
too: the device simulates the time it spent out of contact, delivers that progress on reconnect, and
the verifier replays it and settles it in play order
([offline reconcile](./game/offline-reconcile.md)).

Every random outcome comes from a named entropy source, whose security properties decide whether a
reward may carry tradeable value ([game entropy](./game/game-entropy.md)). One interpreter turns a
roll from any source into item content ([item generation](./game/item-generation.md)). The
[glossary](./game/glossary.md) defines the terms the game docs share.

The world map (`@vers/worldmap` and `@vers/worldmap-content`) gives every avatar a distinct graph
generated on demand: the client derives its geometry locally from a deterministic hex lattice while
the server seals each node's content behind a per-avatar secret, so map shape reveals nothing about
reward ([world map](./game/worldmap.md)). The client renders that graph with three.js through
react-three-fiber, in `@vers/game-client`.

## Cross-cutting

- **Service-to-service (s2s) auth** — services trust no RPC caller, the private mesh included; every
  RPC call carries a short-lived signed token from a registered issuer
  ([s2s tokens](./services/auth.md#service-to-service-tokens)).
- **Contracts** — each service declares its API in a contract package, oRPC contract-first with Zod
  schemas owned by the declaring contract ([service contracts](./services/service-contracts.md)).
- **Releases** — contracts are unversioned workspace source packages, and each release leaves
  current apps on their deployed SHA. For the change discipline that keeps consumers and services in
  step, see [service contracts](./services/service-contracts.md#change-discipline).
- **Observability** — OpenTelemetry sends traces, logs, and metrics to Axiom; the Sentry SDK sends
  errors to Bugsink. The web server and each service start both as they boot, except the new game's
  replay service, which writes only its log. One trace id follows a request from edge to service.
- **Error handling** — the services and the web app set failure statuses, and they and the idle
  worker each decide which failures reach Bugsink.
- **Analytics** — Umami counts site visits and the acquisition funnel, and Tinybird holds the
  product events of what players do in the game.
- **Feature flags** — flag values come from OpenFeature, served by an in-house provider.
- **Rate limits** — the web app's server answers a request over its tier's budget with a 429 before
  any handler runs.
- **Providers** — each concern runs on one provider behind a vendor-neutral interface.
- **Manual QA** — a QA pass drives production at `https://versidle.com` with an account under
  `qa.versidle.com`, a debug Chrome, and the `bun run qa:*` scripts that seed accounts, read
  verification email, and log worker traffic ([manual QA](../runbooks/qa.md)).
- **Load runs** — a local compose stack of images built from the production Dockerfiles takes typed
  player clients through steady play, synchronized offline returns, and a dependency outage, and
  reports settlement age and resource use per scenario ([load runs](../runbooks/load.md)).

## Projects

The workspace globs and the naming rule that derive the project list are in the "Repo structure"
section of AGENTS.md. These members behave differently from the rest of their set:
`libs/game/worldmap-content`, `libs/testing/qa-account` and `testing/load-harness` are
`server-only`, the second because it imports the first and the third because it signs service tokens
and writes the database directly; `libs/styled-system` is generated output; and
`libs/game/content-version` is shared by the deploy CLI, the sim-version registry and the content
digest check, so a content version bump and its recorded digest land in one package.
