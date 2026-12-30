# Load runs

Run the load harness when a change in how you handle requests could affect capacity or recovery.
Measure live play, a surge of returning players, or recovery from a dependency outage. The harness
starts a fresh local Compose stack for each scenario and reports how much work settled and where it
slowed down.

## What a run exercises

```mermaid
flowchart LR
    H[Load harness] --> W[Web app]
    subgraph C[Local Compose stack]
        W --> S[Accounts service]
        W --> A[Activity service]
        A -->|Wake| R[Replay service]
        R --> V[Retained replay provider]
        A & R --> K[Keys service]
        A & R & S --> P[(Postgres)]
    end
```

Use `--retained-every` to test cross-version dispatch with the same engine code. When you rerun a
scenario, the harness keeps the level mix and draws fresh encounters. Connected clients keep playing
and queue work during an outage.

| Scenario         | Players                                                                        | Measured window                                           |
| ---------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------- |
| `steady`         | a ramp of connected players, one step per count, each reported as `steady-<n>` | live play at the client's flush interval, then the drain  |
| `offline-return` | players who closed the game on a fresh activity                                | every fast-forward delivered at once, then the settlement |
| `recovery`       | connected players while one dependency stops and starts again                  | the outage, the backlog it leaves, and its drain          |

The compose stack runs no scheduled replay drain, so between wake requests nothing retries a
backed-off activity until a later append or a progression read wakes the verifier. A recovery
scenario measures that path.

## Running it

You need Docker with Compose, the repo's pinned Bun, and free host ports 3400, 3401, and 5733. A run
with the default volumes took 40 minutes on a 16-thread machine, image builds included. Its stack
caps its containers at 8 CPUs and about 10 GB of memory, so run nothing else heavy beside it. Their
measured peak stayed under 1.5 GB.

1. Run every scenario from the repo root:

   ```bash
   bun run --cwd testing/load-harness load
   ```

   Expect a log line per scenario stage, ending with `report: <path>`. When any container exited
   during a scenario, the command logs one `failed:` line per exit, and exits 1 after it writes the
   report.

2. Run one scenario, or other volumes, with the options that `--help` lists:

   ```bash
   bun run --cwd testing/load-harness load --scenario offline-return --offline-players 100 --offline-hours 24
   bun run --cwd testing/load-harness load --scenario recovery --outage-service service-replay --skip-build
   ```

   `--skip-build` reuses the images an earlier run built for the same commit.

3. Before you merge a change to app-web's proxy or to a service's request path, run the 400-player
   step. It is the regression check for a memory leak that only Node's fetch has, which `bun test`
   cannot reproduce: without the fix, app-web dies at its heap limit inside the step, and the
   command exits 1.

   ```bash
   bun run --cwd testing/load-harness load --scenario steady --steady-players 400
   ```

4. Read the report at the printed path, under `.load-results/<timestamp>/`. The folder also holds
   `run.log` and one JSON recording per scenario with every sample the report summarises. For
   measured capacity, use the highest player count that met the settlement target in the steady
   scenario. If a step missed the target, check for container exits, failed delivery and unsettled
   work.

   Check **Failed calls** for failed fetch attempts, including those followed by a successful RPC
   retry. The harness counts a socket reset only if the resend fails too. During an outage, expect a
   5xx when a dependency error aborts the request. Clients retry queued work at their next flush.
   Check **End state** after the drain for unproved checkpoints, held activities or XP mismatches.

A run removes each stack when its scenario ends, whether the scenario passed or failed. If a run is
killed part way, remove the containers, volumes and network it left by their Compose project label.
A `docker compose down` cannot do this alone, because the load Compose file needs the image and CPU
values that only the harness supplies.

```bash
docker ps -aq --filter label=com.docker.compose.project=vers-load | xargs -r docker rm -f
docker volume ls -q --filter label=com.docker.compose.project=vers-load | xargs -r docker volume rm
docker network ls -q --filter label=com.docker.compose.project=vers-load | xargs -r docker network rm
```
