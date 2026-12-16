# Manual QA

Run a manual pass to reproduce a player flow in a browser or investigate a bug that occurs only in
production. For a production pass, use a QA account on `https://versidle.com`. Get the repo owner's
approval before you seed, reset, or delete a production QA account or cool the production fleet.

## Run a pass

1. If the flow sends mail, use a fresh address under `qa.versidle.com` because the inbox can return
   a code or link from a recent run with the same address.
2. Keep the seed output private because seeding creates a verified account and can print its
   credentials. For sign-up, let the flow create the account. For a pass that starts with a prepared
   avatar, run `qa:seed` with the target web app's `QA_SEED_TOKEN` in your environment. For an
   avatar above level 1, seed a run so the worker can read the avatar's XP from that run. If seeding
   returns `503`, try signing in with the password from the first attempt before you retry or reset
   the account. The first attempt may have created the account. See
   [request identity](../architecture/platform/request-identity.md#private-service-calls).
3. On Linux, run `bun run qa:chrome start`. To take every tab and worker offline together,
   [start with `--netns`](#cut-the-whole-browsers-network).
4. To capture worker traffic, start `qa:capture` before you run the flow. For a cold-start pass,
   [wait for the fleet to go cold](#test-a-cold-start) before opening the site. Use `qa:cdp new`
   without `--context` for a clean sign-up or sign-in. Reuse the returned context ID when a second
   tab needs the same session.
5. Run the flow. If the flow sends email, use `qa:inbox wait` with a Resend key that can read
   received mail. If the wait times out, look up the address with `qa:inbox list` before resending
   the email. If the worker stops responding after a reload, see
   [Recover a paused worker](#recover-a-paused-worker).
6. Collect the evidence before closing the browser. Stop the capture and the browser you started.
7. If you have approval to erase avatar progress and items, verify the database in `DATABASE_URL`
   and the QA address, then run `qa:reset`. Pass `--yes` for a non-loopback target. To delete the
   account and its sessions, add `--all`.

## Recover a paused worker

If you leave a debugger attached, Chrome can start the replacement shared worker paused. The capture
and offline commands try to resume the worker. A paused worker sends no requests and cannot answer
the debug hook.

1. If you held the worker offline, run `qa:cdp offline <target_id> off` with the target ID you used
   to take the worker offline.
2. Detach every debugger still attached to the worker, including the capture if it is still running.
3. Reload the game page. If you have the [debug hook](#debug-hook) enabled, use the hook to check
   that the worker responds.
4. If the pass calls for it, restart the capture or take the worker offline again.

## Debug hook

On production, open a game page signed in with a QA address. On a non-production build, add `?qa=1`
to enable the hook. Use the page console to inspect the
[writer worker](../architecture/game/play-ownership.md#writer-worker) without attaching a debugger
to it.

1. For a connectivity test, compare `tab.online` with `connectivityOnline` in
   `await window.__versQA.snapshot()`. The DevTools Offline toggle on the tab affects only the tab.
   To isolate the worker, pass its target ID to `qa:cdp offline`.
2. After reconnecting, save the first snapshot because reading a snapshot removes completed refusal
   captures from browser storage. Check `refusalCaptures` for the refusal. Take another snapshot if
   the capture is still pending. See
   [held starts and checkpoints](../architecture/game/offline-recovery.md#held-saves-and-stops).
3. To speed up live play on a seeded QA avatar, pass an integer from 1 to 20 to `setSpeed()`. Every
   tab connected to that writer worker runs at that speed. If the worker restarts, set the speed
   again.

## Cut the whole browser's network

To simulate a device going offline, use a Linux network namespace so you can still reach DevTools.
Install Chromium, `pasta`, `unshare`, `nsenter` and `ip`. For IPv6 routes, also install `sysctl`.

1. Start Chromium with `bun run qa:chrome start --netns` before opening the game. If Chromium
   refuses a long `TMPDIR`, rerun with `TMPDIR=/tmp`. Expect Chromium to report its own network
   namespace and a DevTools endpoint on `127.0.0.1`.
2. Sign in if needed and reach the state you want to test.
3. To take every page and worker in this browser offline, run `bun run qa:net cut`. Expect the
   interface to be down and its routes saved.
4. Use `qa:cdp` to control the page and take a snapshot through the [debug hook](#debug-hook).
5. Run `bun run qa:net restore` before checking recovery. Expect the interface to be up with its
   routes restored. If the cut or restore fails partway, run `restore` to recover the saved routes.
   Check connectivity before repeating the cut.
6. If restoring still fails, save the evidence before you stop Chromium because stopping Chromium
   closes the test tabs and removes the namespace. Run `bun run qa:chrome stop` and start a fresh
   browser for the next pass.

## Test a cold start

Use `qa:cold` to test the first request to a cold production fleet. See
[rollouts](../architecture/platform/rollouts.md).

1. Finish any seeding and close existing test tabs before checking whether the fleet is idle.
2. Get the repo owner's approval before you run `bun run qa:cold --wait` because the command can
   stop or suspend production machines. Open the game only after the command succeeds. If traffic
   blocks the command, postpone the pass. If the command fails after changing some machines, check
   the fleet state before retrying through the same traffic guard.
3. Send the request you want to test before you send any other request to the public site.
