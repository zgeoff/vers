# Manual QA

Run a manual pass to reproduce a player flow in a browser or investigate a bug that occurs only in
production. For a production pass, use a QA account on `https://versidle.com`. Seed, reset or delete
one without asking. Leave an account alone when another pass uses it or an agent keeps its save.

## Run a pass

1. If the flow sends mail, use a fresh address under `qa.versidle.com` because the inbox can return
   a code or link from a recent run with the same address.
2. Keep the seed output private because seeding creates a verified account and can print its
   credentials. For sign-up, let the flow create the account. For a pass that starts with a prepared
   avatar, run `qa:seed` with the target web app's `QA_SEED_TOKEN` in your environment. The avatar
   starts in `/play` at level 1. To raise its level, play it. If seeding returns `503`, try signing
   in with the password from the first attempt before you retry or reset the account. The first
   attempt may have created the account. See
   [the QA seeding route](../architecture/services/auth.md#qa-seeding-route).
3. On Linux, run `bun run qa:chrome start`. To take every tab and worker offline together,
   [start with `--netns`](#cut-the-whole-browsers-network).
4. To capture worker traffic, start `qa:capture` before you run the flow. Use `qa:cdp new` without
   `--context` for a clean sign-up or sign-in. Reuse the returned context ID when a second tab needs
   the same session.
5. Run the flow. If the flow sends email, use `qa:inbox wait` with a Resend key that can read
   received mail. If the wait times out, look up the address with `qa:inbox list` before resending
   the email. If the worker stops responding after a reload, see
   [Recover a paused worker](#recover-a-paused-worker).
6. Collect the evidence before closing the browser. Stop the capture and the browser you started.
7. To erase avatar progress and items, check the QA address and the web app's address in `--origin`.
   Put the web app's `QA_SEED_TOKEN` in your environment. For a target that isn't loopback, add
   `--yes`. To delete the account and its sessions, add `--all`. Then run `qa:reset`.

## Recover a paused worker

If you leave a debugger attached, Chrome can start the replacement shared worker paused. The capture
and offline commands try to resume the worker. A paused worker sends no requests, and the page waits
for it.

1. If you held the worker offline, run `qa:cdp offline <target_id> off` with the target ID you used
   to take the worker offline.
2. Detach every debugger still attached to the worker, including the capture if it is still running.
3. Reload the game page. Expect the avatar to appear, which shows that the worker responds.
4. If the pass calls for it, restart the capture or take the worker offline again.

## Read how play goes

Read the state of `/play` with `bun verify`, which drives a browser of its own. To start a run on
your worktree or on the live site, follow the [verify skill](../../.agents/skills/verify/SKILL.md).

1. Open `/play`, and take a snapshot with `bun verify browser snapshot`. While a run goes on, the
   line that starts with "This device" says how many fights wait to be sent.
2. To test a lost connection, cut the page and its workers together with
   `bun verify action set-network --network offline`. The DevTools Offline toggle on the tab affects
   only the tab.
3. Bring the connection back with `--network online`. Expect the line to end up at "server has every
   finished fight".
4. On your worktree, read what the game stored with
   `bun verify action query-file --service game --query "<sql>"`.

## Cut the whole browser's network

To simulate a device going offline, use a Linux network namespace so you can still reach DevTools.
Install Chromium, `pasta`, `unshare`, `nsenter` and `ip`. For IPv6 routes, also install `sysctl`.

1. Start Chromium with `bun run qa:chrome start --netns` before opening the game. If Chromium
   refuses a long `TMPDIR`, rerun with `TMPDIR=/tmp`. Expect Chromium to report its own network
   namespace and a DevTools endpoint on `127.0.0.1`.
2. Sign in if needed and reach the state you want to test.
3. To take every page and worker in this browser offline, run `bun run qa:net cut`. Expect the
   interface to be down and its routes saved.
4. Use `qa:cdp` to control the page. In the line that starts with "This device", read how many
   fights wait to be sent.
5. Run `bun run qa:net restore` before checking recovery. Expect the interface to be up with its
   routes restored. If the cut or restore fails partway, run `restore` to recover the saved routes.
   Check connectivity before repeating the cut.
6. If restoring still fails, save the evidence before you stop Chromium because stopping Chromium
   closes the test tabs and removes the namespace. Run `bun run qa:chrome stop` and start a fresh
   browser for the next pass.
