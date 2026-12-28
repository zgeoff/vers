# Bring the fight into the vers web app

Open the existing Activity screen in a preview of `apps/web` and watch fight 14 from the workshop.
The browser runs the released rules, shows life and waves, and ends in defeat. The sample saves and
awards nothing. Reuse the fight view when play runs through the device. Share the fight, rewards and
shop screens with the completely offline game.

Start [step 22a](#build-steps) now that steps 6 and 18 are complete. Step 8a needs both the sample
and step 8 settlement. Steps 9 and 16 then run in parallel. Finish 22 and 23 independently and check
them together before 25.

## Shape

```mermaid
flowchart LR
  R[Web router] --> V[Shared views]
  O[Offline app] --> V
  V -->|sample only| S[Fight worker with fixed input]
  V -->|play| D[Device]
  D -->|online| W[Web service]
  D -->|completely offline| L[Local workers]
  W --> G[Game and features]
  R -->|online identity and consent| W
  W --> A[Accounts]
```

## Contracts

### Fight 14 in step 22a

Use [the woods fixture](https://github.com/zgeoff/vers/blob/5cf5acea/apps/workshop/woods.json) and
expected results from `5cf5acea`. Compare the file byte for byte before running this command from
the preview revision's root. If the fixture or results differ, stop and review the difference before
changing either reference.

```sh
bun workshop fight explain --content-file apps/workshop/woods.json \
  --pool woods --activity map-fight --difficulty 1 --seed 1 \
  --build '{"level":1,"intoLevelPercent":50,"lines":[]}' --fight 14 --moments 10000
```

Build the release-format file locally with
[the pinned rules builder](../../../testing/rules-file/src/run-rules-build.ts) on that revision. Run
the builder as a separate build step, outside the web dependency graph. Pin the release file's hash
with the input. The workshop reports its own bundle hash. Compare the fight results across builds.

Read the same unmodified woods JSON as data. The
[sample test](../../../modules/simulation/rules/src/run-fight-sample.test.ts) fails if the
workshop's current stage input differs structurally from the
[pinned input](../../../preview/fight-14.json) for `5cf5acea`. Pass only the pinned input and the
[released rules file](./rules-versions.md) to the browser worker. The worker verifies the file's
bytes before running them.

```ts
// Web fight worker. StageInput, StageSnapshot and StageOutcome belong to simulation.
const stage = rules.createStage(input);
stage.advance(12_251); // final advance in the test
stage.readSnapshot(); // wave 4 (zero-based), avatar lifeMilli 0
stage.readOutcome(); // defeated by death at 12,251 ms
```

- Check the seed against the first 32 hex digits of SHA-256 of `vers/workshop-fight/v1|1|14`. Fight
  14 is zero-based.
- Advance in simulation time from zero. Draw snapshots as the fight runs. Display wave numbers from
  one and life in points. Stop on the outcome. A rerun starts a fresh stage.
- In the workshop test alone, check all 77 moments with none omitted. Count 20 incoming hits of 10
  points. Round hit times up to whole milliseconds and group equal times.
- In the browser test, compare only what the worker exposes. Check the life snapshot after each of
  the ten hit groups, the five wave starts and the final outcome against the workshop results.
  Several hits can share a frame. Never infer event order within a millisecond.
- Expect 200 life lost across five waves and defeat at 12.251 seconds. The last hit at 12.250004
  seconds precedes the rounded stage end. Exclude the five-second start cost.
- Never play back recorded frames. Keep workshop code, the trace and test helpers out of the
  browser. In application code only the workshop calls `buildFightSample`. Keep the released file at
  most 48,000 gzip bytes with its existing 13 exports and no imports.
- If the input is missing, the rules hash differs or the worker fails, show the failure and stop.
  Never start the live game as a fallback.

### From a sample to a saved fight

In 22a use the extracted fight presentation directly. It needs no registry entry. In 8 register the
unrouted `shop` screen with its contract. In 8a put the fight and rewards views in the `avatars`
call group's folder. Follow the [screen rules](./walls.md#lint-rules).

Before 9, take the [generator](../../../scripts/src/walls/build-lists.ts) change and shared React
provider through [core review](./walls.md#clear-a-core-change). Today `@vers/web/screens` exports
only a registry. Through that same entry, expose the offline-safe registry and provider. Each host
wraps its router's shared pages in the provider and supplies its own device connection, feature
client and signer. Keep navigation in the host. Keep `FeatureScreen.title` and its argument-free
`Page`. The [shared helpers](./features.md#asking-for-a-yes-and-the-screens-side) use the provider
within the page. Mount the same shop in both hosts and complete a sale with each host's signer.
Check the built offline imports for web startup, accounts and online-only screens. Fail on any of
them. Offline imports web only through `@vers/web/screens`.

Use [the device calls and feed](./device.md#playing) for both games. Start, leave and retry through
the device. Draw frames from its feed and read saved state again on change. Stop subscriptions on
unmount. Discard late frames and answers for a previous account, avatar or run.

- Online, follow [web forwarding](./service-calls.md#constraints) for game, feature and account
  calls. Only accounts receives the cookie. Renew the player token through accounts. A missing
  session follows [the device rules](./device.md#constraints).
- Completely offline, use the [local workers](./offline-game.md#contracts) and their signer. The
  build contains no online account screens, account client or test signer.
- Use [the shop's saved offer](./features.md#its-screen). Render the exact moves, avatar, feature
  and key in one confirmation view outside the feature. Cancel requests no signature and submits no
  payment. Online use [the account signer](./accounts.md#signing-a-yes).

### Returning after time away

Show only progress, drops and kills. Group closes by absence. Record summary membership outside the
play loop so visibility never changes the chain.

- Start a group when the last visible game tab hides. Continue it through hidden play and catch-up.
  If the app closed without that signal, group only the catch-up since the last saved point.
- On return, capture the device's time once. Include closes through that saved cutoff. Exclude
  watched closes. A later absence starts a separate group even if the first still awaits
  acknowledgement or payment.

```text
Device store, per account (or offline save), avatar and close entry ID
  absenceID   group for this return
  xp          provisional XP change from the applied close
  kills       sum of fight/kills in the same close pay figures
  seen        player acknowledged this close
```

- Take both provisional values from [stage pay](./avatar-rules.md#what-several-rules-share). If the
  player leaves a running fight, use the last cleared wave's tally. A defeat uses the final tally.
  Never count deaths from rendered frames.
- Save membership with each qualifying close. Merge by ID on retry. Acknowledge only displayed
  closes. Keep each through compaction until both seen and resolved by payment or explicit loss.
  Then discard it permanently. Never reconstruct groups from reward history.
- Show pending fight status independently of summaries, including watched and acknowledged fights.
  Read each close's [saved delivery state](./device-store.md#constraints) to distinguish unsent play
  from stored play awaiting proof. Never compare opaque IDs for order. Show `news.isHeld` for the
  avatar without attributing it to a particular close. Show provisional progress and kills
  separately. Hide unverified drops.
- Page through [paid rewards](./delivery.md#what-the-device-reads) from the beginning, 100 at a
  time. Match retained entry IDs. Count XP gained or lost, minted items, counts and the
  corresponding kills once per paid close. Use current goods for spending.
- On `restoredToMs` at sign-in, invalidate totals and recompute for retained groups from
  authoritative payments. A missing payment stays pending until repaid or explicitly lost. Exclude
  voided play and show the device's loss notice. Repayment never reopens an acknowledged summary.
  Read through the scan's original cutoff. Pick up new payments on the next scan. On an invalid
  cursor, restore, session change or resend discard the partial result and restart from the
  beginning with fresh news. Use the device's reconciliation of discarded links.

## Constraints

- Extract the TanStack router setup and scroll restoration from
  [the web router](../../../apps/web/src/router.tsx). Share the visual frame and outlet from the
  [game layout](../../../apps/web/src/routes/_game.tsx). At `/activity`, reuse the presentation from
  the [Activity child route](../../../apps/web/src/routes/_game/activity.tsx). Select a preview-only
  router entry in the web build. Give it a separate route tree that mounts those pieces with the
  sample. Exclude the production router entry, generated live tree and live route modules from its
  import graph. That keeps RPC, query broadcasts, scene transitions, loaders and live forwarding out
  before startup.
- Keep the production tree's auth and active-avatar loaders unchanged. Verify that an anonymous
  visit to production Activity still requires sign-in. The connected build uses those checks with
  its own account and avatar services from 21. In 8a use only the test harness identity.
- Label the sample “Fight 14 · Sample · No progress saved or rewards earned”. Start one worker.
  Mount no old simulation, canvas, scene sync, idle actions, QA controls, save status or
  welcome-back subscriptions. Make no account, avatar, storage or settlement writes.
- In the built preview, open and reload `/activity`, return to a preview-only index and follow its
  Activity link back, then rerun. Check that only one simulation runs at a time. Verify that the
  preview makes no live flags, auth, QA, avatar or activity requests, writes nothing and never
  redirects to Explore. Offer no links to live destinations. Stop the worker when leaving the
  sample.
- Inspect the production routes and bundles for sample code, fixture data and test controls. None
  may ship. A URL, cookie or runtime flag cannot enable the sample.
- Move reusable presentation out of
  [the activity panel](../../../apps/web/src/routes/-activity/activity-panel.tsx). Replace idle
  queries, subscriptions and actions together because they read the old run. Follow
  [the import rules](./walls.md#lint-rules) for every extracted view. Only the generated list joins
  features.
- Keep the [activity panel](../../../apps/web/src/routes/-activity/activity-panel.test.tsx) and
  [welcome-back modal](../../../apps/web/src/routes/-game/welcome-back-modal.test.tsx) tests for
  outcomes, retry and interrupted catch-up. Carry forward the web browser cases for canvas
  persistence, two tabs, offline navigation and reload in
  [the regression checks](./tests.md#carry-the-old-regressions-forward).

### Sharing the preview

Develop and test locally on a cloud worker while hosting approval is pending. Prefer
[Stickybeak](https://github.com/zgeoff/stickybeak/blob/main/docs/guides/set-up-a-repo.md). Confirm
GitHub App access to vers. Obtain approval for the repository allowlist change through a cloud
configuration pull request. Agree the origin, cost and review window with the owner before
provisioning. Include `preview/compose.yaml` in the vers revision to preview.

- Use the published port and health path, `PREVIEW_URL` for the isolated origin and `PREVIEW_COMMIT`
  for the revision. Check the served revision, HTTPS, worker loading and browser storage isolation.
  Test storage in a separate probe.
- Treat
  [the preview URL](https://github.com/zgeoff/stickybeak/blob/main/docs/architecture/access.md) as
  readable by anyone who can reach it. Use disposable data, host-only cookies and no live
  credentials or endpoints. Check sleep and resume separately from redeployment, which clears the
  stack's own volumes.
- If Stickybeak is unavailable for 22a, get approval to serve the same web build from an isolated
  cloud origin. An offline page can exercise the view. Require a working web preview link to close
  22a.

## Build steps

| Issue step     | Prerequisites                                                                      | Evidence for the owner                                                                                                                                                                                                                                                                               |
| -------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 22a first      | 6 and 18                                                                           | Watch [fight 14](#fight-14-in-step-22a) at the preview link. Verify the [extracted layout and reload](#constraints).                                                                                                                                                                                 |
| 7 and 8        | 7 after the [Fly trials](./sqlite.md#fly-volume) in step 3. 8 after steps 6 and 7. | Prove the ledger, replay and shop in real processes, including process stops, retries and holds.                                                                                                                                                                                                     |
| 8a             | 8 and 22a                                                                          | In an isolated browser harness, disconnect a disposable avatar mid-fight. See pending rewards, reconnect and sell a verified drop. Repeat delivery and sale. Count one XP grant, one drop and one payment. Restart the device on the retained memory store. Only the harness starts the test signer. |
| 9              | 8a                                                                                 | Fight, loot, sell and reopen in three browsers without a network. Compare rows using identical random inputs. Publish at the owner's separate offline address in 11 after 10.                                                                                                                        |
| 16 alongside 9 | 8a                                                                                 | Compare [eight hours watched, away and closed](./device.md#watched-away-or-closed). Kill a browser during a write. Keep crash controls private.                                                                                                                                                      |
| 17             | 16 and 24                                                                          | Use the [signed-in trial route](./offline-game.md#the-online-game-in-flight-mode). Reopen in flight mode on the owner's iPhone and Android phone, lock, resume and reconnect for one payment.                                                                                                        |
| 21             | 8                                                                                  | Use [a copied account](./accounts.md#tests) in isolation. Complete two-factor sign-in and authorize one sale without the test signer.                                                                                                                                                                |
| 22             | 9, 13, 16, 21 and 22a                                                              | Test map, start, fight, result, rewards, avatar, roster and shop in both builds. Test save controls only in the offline build. Test online sign-in and sign-out separately. Check the eight-hour summary through payment.                                                                            |

Keep step 3 open until the Safari trials pass on Mac and iPhone. Follow the
[owner's exception for steps 7, 8 and 8a](./architecture.md#bring-the-game-into-vers).

Use a winning fixture with a priced drop for both the 8a browser test and the owner's isolated
Stickybeak link. Keep the sample defeat unchanged. Finish 8a only when the owner can play a
disposable avatar at the link, disconnect mid-fight, see pending rewards, reconnect and sell the
verified drop. Keep production sign-in unchanged and the test signer inside the isolated harness.

Send the browser's calls through the web forwarder to the step 8 services. Disconnect before sending
the close and show the close as unsent. After delivery, pause proof and show the close as stored but
unpaid. Lose a delivery reply and a sale reply in separate runs. Keep the step 12 delivery checks.

In 21 use the existing forms and real account, feature and game calls for the copied-account sale.
Use an unattached avatar. Session takeover grants no right to replace a game device. Leave device
switching to 13 and the integrated browser journey to 22.

Step 13 follows 8a, 9 and 12. Step 23 follows 13, 15 and 21. Steps 22 and 23 can finish
independently. Before 25, repeat the [summary check](./tests.md#carry-the-old-regressions-forward)
after the restore drill.

At each milestone, give the owner the revision and a link or steps to reproduce the result. List any
limits, decisions that changed and code kept or removed. Review the integrated app together before
[step 25](./switch.md#the-switch).

## Decisions

- Evolve one web app. Share its screens with the offline build through `@vers/web/screens`.
- Keep the sample isolated until real play can replace its input. Keep new gameplay out of live
  routes until the owner approves the switch.

## Designer's calls and assumptions

- Treat layout, timing of frames and wording as UI choices. The rules own combat timing, outcomes
  and progress. Compare with the workshop before changing a display that disagrees. Take game
  changes to the owner.
- Assume the existing stage interface suffices. If a required observation is missing, report it to
  the lead and follow [core review](./walls.md#clear-a-core-change) separately. Keep trace-only
  observations out of the stage interface.

## Builder decides

- Choose component names, frame cadence, fixture generation commands and browser test layout.

## Open questions

- The owner approves GitHub App access, the cloud allowlist or fallback origin, credentials and
  spending before provisioning. Until then use the local build.
