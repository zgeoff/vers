# Bring the fight into the vers web app

Open the existing Activity screen in a preview of `apps/web` and watch fight 14 from the workshop.
The browser runs the released rules, shows life and waves, and ends in defeat. The sample saves and
awards nothing. Keep that view as the device takes over and the same fight, rewards and shop screens
reach the completely offline game.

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

Run this comparison from the repo root on the preview revision.

```sh
bun workshop fight explain --content-file apps/workshop/woods.json \
  --pool woods --activity map-fight --difficulty 1 --seed 1 \
  --build '{"level":1,"intoLevelPercent":50,"lines":[]}' --fight 14 --moments 10000
```

Prepare one `StageInput` at build time in the preview build script. Read the same unmodified JSON as
data. Use the public avatar helpers from the same revision. Pass only the resulting input and the
[released rules file](./rules-versions.md) to the browser worker.

```ts
// Web fight worker. StageInput, StageSnapshot and StageOutcome belong to simulation.
const stage = rules.createStage(input);
stage.advance(12_251); // final advance in the test
stage.readSnapshot(); // wave 4 (zero-based), avatar lifeMilli 0
stage.readOutcome(); // defeated by death at 12,251 ms

// Build script. The wolf has 15 life. Select woods and map-fight by ID.
const seed = 'b5e7d27239ff0949a93c510f5b032f2e';
const input: StageInput = {
  avatars: [buildStartingAvatar(content, buildHalfwayXP(1))],
  encounter: buildEncounter(content, pool, 1, seed),
  maximumMs: activity.maximumMs,
  seed,
};
```

- Check the seed against the first 32 hex digits of SHA-256 of `vers/workshop-fight/v1|1|14`. Fight
  14 is zero-based.
- Advance in simulation time from zero. Draw snapshots as the fight runs. Display wave numbers from
  one and life in points. Stop on the outcome. A rerun starts a fresh stage.
- Keep the trace in tests. Check all 77 moments with none omitted. Sum the 20 incoming hits of 10
  points and compare life after each group of hits with the worker snapshot at the same millisecond
  (round hit times up before grouping). Check wave transitions and the final outcome. Several hits
  can share a frame.
- Expect 200 life lost across five waves and defeat at 12.251 seconds. The last hit at 12.250004
  seconds precedes the rounded stage end. Exclude the five-second start cost.
- Never play back recorded frames. Keep workshop code, the trace and test helpers out of the
  browser. In application code only the workshop calls `buildFightSample`. Keep the released file at
  most 48,000 gzip bytes with its existing 13 exports and no imports.
- On a missing input, a rules hash mismatch or a failed worker, show the failure and stop. Never
  start the live game as a fallback.

### From a sample to a saved fight

Use [the device calls and feed](./device.md#playing) for both games. Start, leave and retry through
the device. Draw frames from its feed and read saved state again on change. Stop subscriptions on
unmount. Discard late frames and answers for a previous account, avatar or run.

- Online, follow [web forwarding](./service-calls.md#constraints) for game, feature and account
  calls. Only accounts receives the cookie. Renew the player token through accounts. A missing
  session follows [the device rules](./device.md#constraints).
- Completely offline, use the [local workers](./offline-game.md#contracts) and their signer. The
  build contains no online account screens, account client or test signer.
- Show a sale in one confirmation view outside the feature. Render the exact moves for the avatar,
  feature and key. Cancel sends nothing. On agreement request [a yes](./accounts.md#signing-a-yes)
  and resubmit that sale. Retry an uncertain result with the same key. Ask again for changed terms
  or expired consent. Refresh goods after payment.

### Returning after time away

Show only progress, drops and kills for the absence. The device keeps the closes since the last view
the player acknowledged, including catch-up on reopening. Keep each close with the play that
produced it, even when delivery removes the unsent link.

```text
Device store, per account (or offline save), avatar and close entry ID
  kills     local kill tally for that stage
  seen      the player acknowledged the summary containing this close
```

- Save membership with the close. Merge by ID across retries, tabs and repeated openings.
  Acknowledge only the displayed IDs. Keep each until both seen and resolved. Never build a lifetime
  history.
- Distinguish unsent, stored awaiting proof and held for checking. Show provisional progress and
  kills separately. Hide unverified drops. Acknowledging a pending close leaves its status available
  until resolution.
- Page through [paid rewards](./delivery.md#what-the-device-reads) from the beginning, 100 at a
  time, matching entry IDs. Count signed XP changes, minted items and counts once. Count the
  matching stage's kills as confirmed only on payment. Use current goods for spending.
- After a restore, invalidate totals and read payments again from the beginning. A missing payment
  stays pending until repaid or explicitly lost. Remove voided play from totals and show the
  device's loss notice. Repeat the read after a lost reply. Never infer payment from delivery,
  inventory or elapsed time.

## Constraints

- Compose the sample at build time. Use the existing web router,
  [game layout](../../../apps/web/src/routes/_game.tsx) and
  [Activity child](../../../apps/web/src/routes/_game/activity.tsx) at `/activity`. Factor out the
  layout and outlet for both builds. In the preview route tree alone, bind them to the sample before
  any live loader or startup effect runs. Include no live routes or forwarding in this sample build.
- Keep the production tree's auth and active-avatar loaders unchanged. Verify that an anonymous
  visit to production Activity still requires sign-in. The connected build uses those checks with
  its own account and avatar services.
- Label the sample “Fight 14 · Sample · No progress saved or rewards earned”. Start one worker.
  Mount no old simulation, canvas, scene sync, idle actions, QA controls, save status or
  welcome-back subscriptions. Make no account, avatar, storage or settlement writes.
- Keep the preview entry out of production route generation and bundles. A URL, cookie or runtime
  flag cannot enable it. Test the production build and inspect requests, worker starts and writes
  through navigation, reload and rerun.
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
configuration pull request. Include `preview/compose.yaml` in the vers revision to preview.

- Use the published port and health path, `PREVIEW_URL` for the isolated origin and `PREVIEW_COMMIT`
  for the revision. Check the served revision, HTTPS, worker loading and browser storage isolation.
  Test storage in a separate probe.
- Treat [the link](https://github.com/zgeoff/stickybeak/blob/main/docs/architecture/access.md) as
  readable by anyone who can reach it. Use disposable data, host-only cookies and no live
  credentials or endpoints. Check sleep and wake separately from redeployment, which clears the
  stack's own volumes.
- If Stickybeak is unavailable, get approval for an isolated cloud origin serving the same web
  build. An offline page can exercise the view. Only a working web preview link completes 22a.

## Build steps

| Issue step     | Prerequisites                   | Evidence for the owner                                                                                                                                                                                                                              |
| -------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 22a first      | 6 and 18                        | Watch [fight 14](#fight-14-in-step-22a) at the preview link. Keep Fly and Safari trials open.                                                                                                                                                       |
| 7 and 8        | 7 follows 3. 8 follows 6 and 7. | Prove the ledger, replay and shop in real processes, including process stops, retries and holds.                                                                                                                                                    |
| 8a             | 8 and 22a                       | In an isolated browser harness, disconnect a disposable avatar mid-fight. See pending rewards, reconnect and sell a verified drop. Repeat delivery and sale. Count one XP grant, one drop and one payment. Only the harness starts the test signer. |
| 9              | 8a                              | Fight, loot, sell and reopen in three browsers without a network. Compare rows on identical luck. Publish at the owner's separate offline address in 11 after 10.                                                                                   |
| 16 alongside 9 | 8a                              | Compare [eight hours watched, away and closed](./device.md#watched-away-or-closed). Kill a browser during a write. Keep crash controls private.                                                                                                     |
| 17             | 16 and 24                       | Reopen in flight mode on the owner's iPhone and Android phone, lock, resume and reconnect for one payment.                                                                                                                                          |
| 21             | 8                               | Use [a copied account](./accounts.md#tests) in isolation. Complete two-factor sign-in and authorize one sale without the test signer.                                                                                                               |
| 22             | 9, 13, 16, 21 and 22a           | Exercise every applicable [switch screen](./switch.md#the-switch) in each build. Test online sign-in and sign-out separately. Check the eight-hour summary through payment. Repeat after the step 23 restore drill.                                 |

At each milestone give the owner a link or reproducible journey, the revision, remaining limits,
decisions changed and code retained or retired. Review the integrated app together before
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
  the lead and follow [core review](./walls.md#clear-a-core-change) separately. Never widen the
  interface for a trace.

## Builder decides

- Choose component names, frame cadence, fixture generation commands and browser test layout.

## Open questions

- The owner approves hosting, credentials and spending before provisioning. Until then use the local
  build.
