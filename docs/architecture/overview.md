# Overview

vers is an idle game that plays on the player's device. The device plays each fight, and the server
plays the same fight again before it pays.
[How vers fits together](../design/avatar-chain/architecture.md) holds the layers, the folders and
the services. This doc covers what runs in production around them.

## Request path

The web app (`apps/web`) is the only public address of the game. Its TanStack Start server renders
the site and holds the session cookie. It passes each call that the game's page makes to the game or
a feature on to that private service. It answers the page's account calls itself, and calls the
accounts service for what it needs.

```mermaid
flowchart LR
    B[Browser] -->|HTTPS| W["web<br>TanStack Start"]
    W -->|"sign-in and account calls"| A[accounts]
    W -->|"/api/game"| G[game]
    W -->|"/api/features"| F[features]
    F --> G
    G --> R[replay]
    G --> K[keys]
    G --> A
    A --> AD[(accounts.db)]
    G --> GD[(game.db)]
    F --> FD[(features.db)]
```

Each service checks the caller's token on every call, the private network included
([the callers' token](../design/avatar-chain/service-calls.md#checking-the-caller)). Only `/health`
needs no token: it tells Fly's check the service's name, its release and when it started. A user has
at most one verified session in a browser and one in the desktop app, so completing a sign-in ends
every other session of its kind ([auth](./services/auth.md)).

## Topology

The web app, each service, Umami and Bugsink are one Fly app each, with one machine that Fly never
stops. Only the web app, Umami and Bugsink have a public address. `deploy.config.ts` lists the apps,
and each release deploys the ones whose code changed.

Each server image that CI builds comes from a repo Dockerfile. The external accounts and settings
around the fleet, such as Axiom and the GitHub repo, live in the `infra/` Pulumi program, which the
main workflow applies when it detects an infrastructure change and the preview passes the guard
([infra deploys](../runbooks/infra.md)).

## Data

Accounts, the game and the features each keep one SQLite file on a volume of their own. Litestream
copies each file to R2 as it changes ([server files](../runbooks/server-files.md)). Umami and
Bugsink keep their data in Postgres on Neon.

## Cross-cutting

- **Observability** — OpenTelemetry sends traces, logs, and metrics to Axiom; the Sentry SDK sends
  errors to Bugsink. The web server and each service start both as they boot, except the replay
  service, which writes only its log. The game's page and a released desktop app send their errors
  to Bugsink too, and the desktop's reports leave out the names of the computer and of its user's
  home folder. One trace id follows a request from edge to service.
- **Error handling** — the services and the web app set failure statuses, and they and the device's
  worker each decide which failures reach Bugsink.
- **Analytics** — Umami counts site visits and the acquisition funnel, and Tinybird holds the
  product events of what players do in the game.
- **Rate limits** — the web app's server answers a request over its tier's budget with a 429 before
  any handler runs.
- **Manual QA** — a QA pass drives production at `https://versidle.com` with an account under
  `qa.versidle.com` ([manual QA](../runbooks/qa.md)).
