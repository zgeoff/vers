# Deployment

The stack is a Fly.io fleet, and a push to `main` rolls each change out through the repo's deploy
CLI and its manifest, `deploy.config.ts`. Whether an app needs a rollout keys off one marker: the
commit stamped into each app's machine env, compared against HEAD ([staleness](#staleness)).
[Provisioning](../../runbooks/provisioning.md) stands the fleet up from nothing.

## Topology

The web app, the error tracker, and the analytics dashboard hold public addresses. Every domain
service (every `services/*` app) is private, reachable only across the organization's private mesh.
Browsers post error envelopes to the tracker directly, and analytics tracker traffic arrives through
the web app's same-origin proxy ([analytics](../analytics.md)). All database state is the shared
Neon database ([database](./database.md)), and the error tracker keeps uploaded files in object
storage ([pinned upstream images](#pinned-upstream-images)). No app runs its own Postgres, and the
keys service holds no database connection at all, only its root secrets.

An idle app scales to zero. Fly suspends an idle machine with its memory snapshot and wakes it on
its first request, so a suspended process resumes with the sockets it held
([connection pool](./database.md#connection-pool)). These apps deviate from that:

- The web app, the session service, and the activity service each keep one machine warm, because
  every request passes through the first two and a session's first tap reaches the third.
  `deploy verify` enforces the minimum through the manifest.
- The email service stops rather than suspends, as the queue-hosting policy requires
  ([queues](./queues.md)).
- The replay service carries no inbound player traffic; a drain holds its machine up until its queue
  is empty ([replay](../game/replay-verification.md#replay)).

## Networking

The web app reaches a service at a private address that load-balances across the service's machines
and wakes a suspended one on demand. A service is allocated no public IP, so nothing outside the
mesh can reach it, and mesh traffic is already encrypted, so a service enforces no HTTPS of its own.
The web app's outbound dispatcher caps a pooled connection's idle keep-alive below Fly's suspend
window, because a keep-alive socket to a suspended machine looks usable while a request written onto
it neither arrives nor wakes the machine.

Each manifest entry declares its exposure, public or private. The deploy CLI allocates a missing
private address before the entry's rollout cuts over, and `deploy verify` fails a private entry that
holds a public address or lacks its private one.

## Secrets

Non-sensitive config (service URLs, the environment name, the log level) lives in each `fly.toml` or
Dockerfile. Secrets are set with `fly secrets set` and never committed, and each app's env contract
declares the keys it needs ([env preflight](#env-preflight)). Service-to-service auth runs on one
keypair per minting service: each minter holds its private half in its own app's secrets, and every
domain service verifies inbound calls with the key set holding each minter's public half
([auth](../services/auth.md#service-to-service-tokens)). For any other secret, see the doc of the
feature that reads it.

The browser-side values come from GitHub Actions configuration. The `images` job bakes the browser
error-tracker DSN and the analytics website id into the web app's client bundle as build args, and a
bundle without the website id ships no analytics tracker ([analytics](../analytics.md)). Source-map
uploads authenticate with an Actions secret, passed to the image build as a build secret rather than
a build arg, so no layer or build cache keeps it. The build skips source maps when it is unset.

### Shared secrets

A shared secret holds one value on every app that carries it. Each manifest entry that carries one
lists it, and you set a shared secret once, with the same value, on every declaring app.
`deploy verify` reads the secret digests of each declaring app it checks, and fails the run when a
shared secret holds more than one digest across those apps, or when a declaring app does not hold it
at all, naming each app under its digest prefix. The database connection string is the shared secret
every domain service that opens a connection carries.

## Release

```mermaid
flowchart LR
  T["tests<br>checks, checks-web, python, e2e"] --> I["images<br>every app image, pushed to ghcr.io under the commit"]
  T --> X["read deploy manifest<br>pins each image by digest"]
  I --> X
  T --> P[env preflight]
  X --> G["full-stack gate<br>the pinned images in one compose stack"]
  P --> G
  G --> M[migrate]
  G --> F[infra apply]
  G --> D["deploy<br>one leg per app"]
  M --> D
  D --> V["verify<br>fleet and served build"]
```

A push to `main` runs the `Main` workflow. Its test jobs run first: `pick-tests`, the shared
`checks`, `checks-web`, `python` and the slow test `e2e`, beside the `images` job, which builds and
pushes the images in the `release` environment. The release jobs run only on a push to `main`, in
the `release` environment, which admits `main` alone, and only after every test job passed or
skipped for its files. Each release job lists every test job in its `needs`, so none starts early,
and `migrate`, `infra` and `deploy` also wait for the full-stack gate, so no job changes production
before the gate passes. Each ships the commit the run tested, and ships nothing when an app already
runs that commit or a newer one ([staleness](#staleness)). The production credentials are secrets of
the `release` environment, so a run on a branch cannot read them.

A run on a branch, started with `gh workflow run main.yml --ref <branch>`, runs the checks and the
`e2e` slow test and reaches no release job. Its `images-check` job fails at the `release`
environment, which holds the source-map upload token and admits `main` alone, so a branch run never
reports a green build that built nothing. On the daily run and a dispatched run, `images-check`
builds the images without pushing them, so it never overwrites a tag that a release reads. Only the
`images` job of a push run can write packages.

### Pipeline

Neon migrations apply once, in their own never-cancelled `migrate` release job, because several
services share one database. Before the job applies a pending migration, it creates a Neon branch
off `main` as the backup point and logs the branch's name. A backup that fails stops the job before
any migration runs, and a [database restore](../../runbooks/database-restore.md) starts from that
branch. Database migrations are never rolled back: a release must tolerate every migration applied
after it shipped (expand and contract), which is what makes redeploying a previous image safe.

The deploy matrix derives from the manifest. The `images` job builds every app with a Dockerfile.
When an app's build fails, the job fails, and no release job starts. Give a new app a leg in the
job's matrix. Until it has one, the `manifest` job finds no image to pin and fails. The analytics
dashboard has no Dockerfile, so `images` builds nothing for it, and it ships the digest-pinned image
in its `fly.toml`.

### Staleness

Each deploy stamps the commit it ships into the app's machine env as `GIT_SHA`, and the web app's
`/health` serves it as `commit`, so a reader without Fly access can tell which commit is live. The
CLI compares the commit stamped on the app's machines with HEAD before it reads any diff. A deployed
commit that is HEAD or descends from it is current. That happens when a later push's deploy lands
while this run is still between its legs. `deploy verify` passes such an app, and a deploy leg skips
an app whose machines all carry that commit rather than roll it back. `deploy verify` also passes a
fleet split between HEAD's image and a descendant's, as long as every started machine on HEAD's
image passes its health checks. A machine on any other image fails the run. A deploy leg has no such
exception: it reads any split fleet as stale, because no single commit is stamped across its
machines, and runs the [stranded-machine sweep](#stranded-machine-sweep) before it deploys HEAD.
While machines on both images are started, the sweep fails the leg and HEAD never deploys. Once only
the kept group has started machines, the sweep destroys the rest and the leg deploys HEAD.

For an older deployed commit, the change set is the paths git reports changed since it plus the
packages turbo reports affected from that base. The CLI checks the app's manifest trigger against
that set: a turbo-affected trigger is stale when its package is affected, and a paths trigger is
stale when a changed path matches one of its globs. For a paths trigger, a path the root
`.dockerignore` excludes never counts as a change, because a file the build context never holds
cannot change an image. The filter never reaches turbo's affected set, so a README edit under the
directory of an app with a turbo-affected trigger still ships that app.

### Env preflight

Each service commits its env contract, the sorted required and optional key lists derived from its
env shape merged over the base schema; a key is required exactly when its schema rejects an absent
value. `bun run env:contract` regenerates the artifacts, so a PR that adds a required key shows it
in the diff. The `checks-web` job fails on a stale artifact and on a required key missing from the
service's dev env files or either compose stack. Keys a Dockerfile bakes into the binary from build
args count as covered wherever the built image runs.

The `preflight` job gates the full-stack gate and `deploy`: every required key of each
contract-carrying app must appear in its `fly.toml` env table, its set Fly secrets, or its baked
build args. Fly reports secret names and digests only, so no secret value enters the run.

### Full-stack gate

Before cutover, the `full-stack-e2e` job boots every deployable image except the two
[pinned upstream images](#pinned-upstream-images) in a compose stack: every service image, the web
app's production image, postgres, a capture-only email stub, and an analytics stub behind the web
app's proxy. It migrates the stack's own database and drives the e2e suite's stack journeys against
it. When the combined stack fails a journey, the release fails before cutover, no app ships, the
pinned upstream apps included, and production stays where it was.

### Images and cutover

The `images` job builds every app image on the GitHub runner with Docker buildx, from the app's
Dockerfile ([container builds](./container-builds.md)), whatever the fleet runs. It pushes each
image to `ghcr.io/zgeoff/<app>` under the commit's SHA with the job's own token, so the job holds no
Fly credential. It builds one image per matrix leg, and a failed build never stops the others.
Re-running the job overwrites its own tags, and only a push run pushes. The release builds nothing:
it ships the pushed images.

Fly pulls an image from `ghcr.io` with no credential, so each package must be public. GitHub makes a
new package private, and no workflow token can change that. Ask the owner to make each new package
public once, in its package settings. Until then the `manifest` job fails, before the gate and
before any change to production.

The `manifest` job resolves each app's image once, for the whole run, and pins the pushed image of
every app with a Dockerfile by its digest, because a registry tag can be pushed again between the
full-stack gate and the cutover and a digest cannot. It also lists the apps whose rollout this run
ships. The gate boots the pinned refs, each cutover leg deploys the same one from `IMAGE_REFS`, and
the `verify` job reads the list from `IMAGE_REFS` too. A missing image fails the `manifest` job,
before the gate.

A stale cutover leg deploys the pinned ref, waits for the fleet to report the new commit, then runs
the app's post-deploy probes from the manifest: an HTTP status check, a JSON round-trip against an
expected body, or a Lighthouse audit of the live page against the manifest's performance budget. An
app with no Dockerfile cuts over to the image named in its `fly.toml`, which pins a digest. No path
builds an image on Fly. A leg for an app that the `manifest` job did not list ships nothing, even
when the app reads stale by the time the leg runs. For a manual rollout, set `IMAGE_REFS` to the
JSON that `deploy images` prints for the commit, then run `deploy cutover --app <app>`.

An app whose `fly.toml` sets the blue-green strategy, which is the web app and every service, rolls
out that way: Fly boots a parallel fleet, gates it on `/health`, cuts traffic over, then retires the
old machines. A broken boot fails the gate before cutover, and the old machines serve every request
until it passes. The deploy CLI bounds flyctl's wait for each machine, so a green machine that never
turns healthy fails the rollout and flyctl destroys the green machines itself. A flyctl call still
running at a later deadline gets SIGINT, its ctrl-c, which aborts a rollout that is still waiting
and destroys its green machines. After a grace period, it gets SIGKILL. Both bounds end before the
deploy job's timeout, which would otherwise kill flyctl mid-rollout and leave the green machines
started. The two pinned upstream apps set no strategy and roll over in place.

Pushes to `main` queue in one concurrency group and never cancel, so every merge reaches its tests
and a release never stops halfway. GitHub keeps one waiting run per group: a newer waiting run
replaces an older one that has not started, and the newer run contains the older commit. Migrate and
each app's deploy also have a job-level group that never cancels, so a rerun of an old run waits for
a newer rollout, and every waiting job keeps its turn. A rerun of an old run ships nothing for an
app that runs a newer commit, so an older run never migrates or deploys after a newer one, and the
newest run ships every change. Only a [rollback](#release-record-and-rollback) puts an older commit
back on an app. When a rollout fails on a transient host-capacity refusal, Fly rolls back cleanly,
so re-run the failed job.

### Release record and rollback

A rollout whose probes pass is recorded in the release registry: app, commit, image ref, and the
digest the fleet resolved it to. The release record runs under its own deadline, and the deploy CLI
exits as soon as its command ends, so neither a stalled write nor a browser the probes left running
holds the deploy job until its timeout. The newest row per app is that app's rollback target. A
rollout whose probes fail rolls back: the CLI redeploys the app's newest recorded release,
restamping that release's own commit so the fleet reads stale against HEAD and the next push ships
the fix. The leg still fails, because rollback restores service and never greens the run. An app
with no recorded release yet is left serving the broken release, reported in the leg's log.

### Fleet verification

The `verify` job runs `deploy verify` on every release, even when every deploy leg shipped nothing.
It checks only the apps that this run deployed, which the `manifest` job listed, and passes when the
run deployed none. An app that this run never touched can fail for a reason that is not this run's,
such as Fly refusing to wake a suspended machine, so the job leaves it out. Run by hand with no
`IMAGE_REFS`, `deploy verify` checks every app.

For each app, `deploy verify` checks that the app is online and current, so it catches an app at
zero machines or a fleet behind HEAD. A rolled-back app reads stale there by design. It also checks
each private entry's addresses ([networking](#networking)), each declared scheduled machine against
the app's image, and each shared secret's digests across the checked apps that declare it. It then
runs the verify CLI's read-only doctor against versidle.com: the web app, the browser that loads it,
and the served commit against the run's commit. A run that deployed no app skips the doctor.

### Scheduled machines

A scheduled machine is unmanaged: `fly deploy` never rolls its image forward. An app entry declares
each one in the manifest, and the CLI reconciles the declarations right after the app's rollout
lands, and also when the app's deploy skips: it creates a declared machine that does not exist yet
on the app's just-deployed image and moves one on a stale image onto it. When the machine's host has
no room for the new image, the CLI replaces the machine: it creates a new one on the new image, then
destroys the old one. Fly names are unique per app, so the replacement takes the declared name with
a short commit suffix, and every scheduled machine the CLI creates carries the declared name in its
`vers_scheduled_machine` metadata, which the reconcile and `deploy verify` read before the Fly name.
When a declared name matches more than one machine, such as after a replace that stopped before its
destroy, the reconcile keeps one, preferring a machine on the new image, and destroys the others
once the kept machine is on the new image. `deploy verify` reports a declared name with more than
one machine. To provision a new scheduled machine, edit the manifest. A declaration carries its own
env map, because a scheduled machine reads no `fly.toml` env table.

### Stranded-machine sweep

A deploy or cutover leg reads the fleet before running flyctl and groups its machines by image.
Multiple groups mean a prior rollout left machines stranded on a second image, and the leg sweeps
them. It keeps the group whose machines all carry the app's recorded release commit, or else the
single image group holding a started machine whose health checks all pass, destroys every machine
outside it, then proceeds. A started machine outside the kept group is never a destroy target; the
leg fails instead and prints the fleet's machine table for an operator. A machine that flyctl
reports no image for joins no group. When the fleet also has an image group, the leg destroys each
such machine that is not started, and fails on one that is started. `deploy verify` never sweeps; it
reports a mixed-image fleet as a finding of its own, unless a descendant's rollout explains the
split ([staleness](#staleness)), and it reports a started machine with no image beside machines with
one.

### Pinned upstream images

The error tracker and the analytics dashboard ship pinned upstream images. Neither sits in the turbo
task graph, so their staleness triggers are path globs, and upgrading either is a tag bump. The
tracker's tag is in its Dockerfile, which adds object storage for uploaded files over the stock
image. The dashboard's is in its `fly.toml`, followed by the digest of that tag's image, which a
bump replaces.
