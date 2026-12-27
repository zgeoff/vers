# Measure SQLite writes and recovery

Run these trials only on disposable storage. Each trial writes two rows per save and reports the
time from entering the transaction until the commit returns. Keep the receipt outside the process or
Machine you kill. Recovery checks every row against the trial ID, the order and the two parts of
each save.

## Repeat the local checks

Run from the repo root with its pinned Bun and installed dependencies. Use the Playwright image from
the offline job for the browser tests.

```sh
bun test --randomize testing/sqlite-test/src/run-sqlite-suite.test.ts testing/sqlite-test/src/open-trial.test.ts
bun run --cwd apps/offline test:offline
mkdir -p tmp/volume
bun build testing/sqlite-test/src/measure-volume.ts --target=bun --outfile=tmp/measure-volume.js
bun tmp/measure-volume.js --mode processes --directory tmp/volume > tmp/processes.jsonl
```

Expect 20 different IDs, each with `signal` set to `SIGKILL`, 100 answers and 100 recoveries. Each
writer checks WAL and full synchronization. It pauses after the first insert of save 101, with the
transaction still open. The parent kills the writer only after receiving the receipt. The timing
excludes startup, the pause and recovery.

## Fly volume

Use one isolated trial app with one Machine and one [Fly volume](https://fly.io/volumes/). The
default 1 GB volume suffices. One paused trial occupied 892 KiB on the Linux imp. Use the same
Machine size and region as the planned service. Keep the receipt and the kill log on another host.

1. Put the Bun bundle from the local checks on the trial Machine with the same Bun version. Confirm
   the dedicated volume is mounted at `/data`. Create an empty `/data/trials` there.
2. On the Machine, run `bun measure-volume.js --mode processes --directory /data/trials`. Capture
   stdout as `fly-processes.jsonl` off the Machine. Check the 20 results as above.
3. Run `bun measure-volume.js --mode arm --directory /data/trials` on the Machine. Save its JSON
   line off the Machine. Require a fresh ID, 100 values in `durationMs`, `answered` 100 and
   `inFlight` 101.
4. A [Machine kill](https://docs.fly.io/flyctl/cmd/fly_machine_kill) interrupts every process on
   that Machine. Verify the trial app and Machine ID. From the other host, run
   `fly machine kill <machine-id> --app <trial-app>`. Keep the command result with the receipt.
5. Restart the same Machine if stopped. Confirm the same volume is mounted. Run
   `bun measure-volume.js --mode recover --directory /data/trials --id <receipt-id>`. Require the
   same ID and `recovered` 100. Save the reply.
6. Repeat steps 3 to 5 for 20 different IDs. Count only confirmed Machine kills. Keep every failure
   with its files. Report child process kills separately.

Record the revision, Bun version, region, Machine size, volume size and run times. For each set of
trials, sort the individual durations and report the median, p95, maximum and count above 20 ms. Use
the nearest rank for each percentile. Keep the raw samples for the
[design’s latency decision](../design/avatar-chain/sqlite.md#designers-calls-and-assumptions).

## Safari on Mac and iPhone

Run the following on each device in a regular Safari window. Use a fresh test origin and keep it
fixed through recovery. Record the device model, OS, Safari version, revision and time. Never use a
game origin.

1. On the Mac, run `bun run --cwd testing/sqlite-test trial`. Open
   `http://127.0.0.1:43168/trial.html`. For iPhone, serve only `testing/sqlite-test/dist` at a
   trusted HTTPS origin accessible to the phone. Open `/trial.html` there. Check that the server
   serves `.wasm` as `application/wasm`. Send `Cross-Origin-Opener-Policy: same-origin` and
   `Cross-Origin-Embedder-Policy: require-corp` on all five files. The worker uses a shared buffer
   to pause inside the interrupted transaction.
2. Choose **Run suite**. Expect **Suite passed**. Choose **Download results**. Save each download
   under a different name outside Safari. The text box holds the same JSON lines.
3. Choose **Arm**. At **Kill now**, save the receipt and copy the full URL including the fragment.
   Open that URL in a second tab. Check **Waiting for other tab** and disabled controls. Close the
   first tab. Wait for **Ready** in the second. Choose **Recover**. Expect **Recovered 100**. Save
   the second log.
4. Choose **New trial**, then **Background**. Wait for the instruction to move Safari to the
   background. Switch to another app for at least 10 minutes. On return, require **Recovered after
   background** and `elapsedMs` of at least 600000. Save the log. Record a reload or a missing reply
   as a failure.
5. Choose **New trial**, then **Arm**. At **Kill now**, save the receipt and URL as in step 3. Force
   quit Safari on the Mac or swipe Safari away in the iPhone app switcher. Reopen the saved URL in
   the same profile. Choose **Recover**. Require **Recovered 100** with the same ID. Save the log.
   **Restart worker** only tests worker termination.

Record each actual result in
[the SQLite design](../design/avatar-chain/sqlite.md#designers-calls-and-assumptions). Stop on any
lost answer, partial save or failure to open. Keep the evidence for the owner before changing the
design.
