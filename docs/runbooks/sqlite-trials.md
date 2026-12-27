# Measure SQLite writes and recovery

Run these trials only on disposable storage. Each trial writes two rows per save and measures the
time from the start of the transaction until the commit returns. Keep the receipt outside the
process you kill. For a Fly Machine kill, keep the receipt on another host. Recovery checks every
row for the trial ID, save number and which half of the save it holds.

## Repeat the local checks

Run the commands from the repo root with the pinned Bun version and the repo's dependencies
installed. Use the Playwright image from the offline job for the browser tests.

```sh
bun test --randomize testing/sqlite-test/src/run-sqlite-suite.test.ts testing/sqlite-test/src/open-trial.test.ts
bun run --cwd apps/offline test:offline
mkdir -p tmp/volume
bun build testing/sqlite-test/src/measure-volume.ts --target=bun --outfile=tmp/measure-volume.js
bun tmp/measure-volume.js --mode processes --directory tmp/volume > tmp/processes.jsonl
```

Check for 20 distinct trial IDs with `signal` set to `SIGKILL` and both `answered` and `recovered`
set to 100 for each ID. Each writer checks WAL and full synchronization. It pauses after the first
insert of save 101, with the transaction still open. The parent kills the writer only after
receiving the receipt. The timing excludes startup, the pause and recovery.

## Fly volume

Use an isolated trial app with one Machine and one [Fly volume](https://fly.io/volumes/). The
default 1 GB volume should suffice. One paused trial occupied 892 KiB on the Linux imp. Use the same
Machine size and region as the planned service. Keep the receipt and the kill log on another host.

1. Copy the Bun bundle from the local checks to the trial Machine. Use the same Bun version on both
   hosts. Confirm the dedicated volume is mounted at `/data`. Create an empty `/data/trials`.
2. On the Machine, run `bun measure-volume.js --mode processes --directory /data/trials`. Save
   stdout as `fly-processes.jsonl` on another host. Check the 20 results as you did locally.
3. Run `bun measure-volume.js --mode arm --directory /data/trials` on the Machine. Save the JSON
   receipt on another host. Check for a fresh ID and 100 values in `durationMs`. Expect `answered`
   to be 100 and `inFlight` to be 101.
4. A [Machine kill](https://docs.fly.io/flyctl/cmd/fly_machine_kill) interrupts every process on
   that Machine. Verify the trial app and Machine ID. From the other host, run
   `fly machine kill <machine-id> --app <trial-app>`. Keep the command result with the receipt.
5. If the Machine stopped, restart it. Confirm the same volume is mounted. Run
   `bun measure-volume.js --mode recover --directory /data/trials --id <receipt-id>`. Expect the
   receipt ID and `recovered` set to 100. Save the reply.
6. Repeat steps 3 to 5 for 20 different IDs. Count only confirmed Machine kills. Keep every failure
   with its files. Report child process kills separately.

Record the revision, Bun version, region, Machine size, volume size and run times. For each set of
trials, sort the individual durations and report the median, p95, maximum and count above 20 ms. Use
the nearest rank for each percentile. Keep the raw samples to decide whether to
[share commits on Fly](../design/avatar-chain/sqlite.md#designers-calls-and-assumptions).

## Safari on Mac and iPhone

Use a regular Safari window on each device. Use a fresh test origin for the trials and return to the
same origin for recovery. Record the device model, OS, Safari version, revision and time. Never use
a game origin.

1. On the Mac, run `bun run --cwd testing/sqlite-test trial`. Open
   `http://127.0.0.1:43168/trial.html`. For iPhone, serve only `testing/sqlite-test/dist` at a
   trusted HTTPS origin accessible to the phone. Open `/trial.html` there. Check that the server
   serves `.wasm` as `application/wasm`. Send `Cross-Origin-Opener-Policy: same-origin` and
   `Cross-Origin-Embedder-Policy: require-corp` on all five files. The worker uses a shared buffer
   to pause inside the interrupted transaction.
2. Choose **Run suite**. Expect **Suite passed**. Choose **Download results**. Save each download
   under a different name outside Safari. The text box holds the same JSON lines.
3. Choose **Arm**. At **Kill now**, save the receipt and copy the full URL including the fragment.
   Open that URL in a second tab. Expect **Waiting for other tab** and disabled controls. Close the
   first tab. Wait for **Ready** in the second. Choose **Recover**. Expect **Recovered 100**. Save
   the log from the second tab.
4. Choose **New trial**, then **Background**. When prompted, switch to another app for at least 10
   minutes. When you return, expect **Recovered after background** and `elapsedMs` of at
   least 600000. Save the log. Record a reload or a missing reply as a failure.
5. Choose **New trial**, then **Arm**. At **Kill now**, save the receipt and URL as in step 3. Force
   quit Safari on the Mac or swipe Safari away in the iPhone app switcher. Reopen the saved URL in
   the same profile. Choose **Recover**. Expect **Recovered 100** with the receipt ID. Save the log.
   Use **Restart worker** only to test worker termination.

Record each result in
[the SQLite design](../design/avatar-chain/sqlite.md#designers-calls-and-assumptions). If recovery
loses an acknowledged save, finds a partial save or fails to open the database, stop. Keep the
evidence for the owner before changing the design.
