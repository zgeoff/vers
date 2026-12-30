# What each test proves

Write a test for each way a player can lose play or get paid twice. Run the game in one process to
put a failure between two saves, and on real devices to check what survives a crash. In step 15,
require 9,000 passing random runs and each guard's named test to fail when the guard is removed.

## Shape

```mermaid
flowchart LR
  T["Named test of a race"] --> W["One game in one process"]
  A["Agent with bun verify"] -->|local HTTP| W
  B["Random run"] --> W
  W --> C["Check after each step and at rest"]
  C -->|broken rule| S["Repeat and shorten the run"]
  S --> F["One test per saved file"]
  F --> W
  P["Copy without a guard"] --> N["Repeat its named test"]
  N -->|still passes| X["Fail the job"]
```

## Contracts

Use [the simulator's world interface](./verify.md#the-world) directly in tests. When replaying a
saved run, require every rule to hold regardless of the rule in `saved.broke`.

```ts
// testing/core-simulator owns createWorld. bun:test belongs in the test alone.
const world = await createWorld({ kind: saved.kind, seed: saved.seed });
try {
  for (const step of saved.steps) {
    await world.runStep(step);
    expect(await world.collectBrokenRules('now')).toEqual([]);
  }
  expect(await world.collectBrokenRules('at-rest')).toEqual([]);
} finally {
  await world.stop();
}
```

The web app starts [the simulator's process](./verify.md#the-process) by path and calls it over
local HTTP. Import the simulator only in tests. Keep the interactive world from `up` to `down`. For
each blast run, replay or attempt to shorten a run, start a fresh world so the agent's game stays
untouched. Run the same checks in every world. Use the
[six rules](./verify.md#the-rules-that-always-hold), saved file format and commands from
[Break the core](./verify.md).

## Constraints

### Where to prove a rule

Write the [owning design's tests](./README.md#the-designs) first. Pick the smallest test that
reaches the fault. To test duplicate payment for a sale, repeat the batch at the ledger, drop the
sale's reply in the simulator and kill the game at commit on a real file. Each test can fail on its
own.

| Test                                                                        | What it proves                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A function with known inputs                                                | Check exact bytes and IDs, simultaneous events, refusals, XP, drops and the next build against worked answers. Two engines can agree on a wrong answer.                                                                                                                                                                                                                                          |
| [Shared chains](./rules-versions.md#what-the-shared-chains-prove)           | Check the built file across runtimes and versions. Compare results and refusals, and the hashes of 2,000 drops and 8,000 nodes. Run Bun and the compiled replay service on every PR and release. Add three browser workers and a bare engine on a change to the file.                                                                                                                            |
| [SQLite](./sqlite.md#tests) and [the device store](./device-store.md#tests) | Run each store's suite on its adapters. Check rollback, migration and reopen on Bun SQLite in memory and on disk. Run SQLite and IndexedDB in Chromium, Firefox and WebKit. Kill a real browser during a write.                                                                                                                                                                                  |
| [Ledger](./ledger.md#tests)                                                 | Prove each refusal and repeat directly. Check ownership, totals, holds, consent and trade restrictions after each of 10,000 batches over 100 seeds. Require at least 1,500 successes. Keep this run separate from random play.                                                                                                                                                                   |
| One handler or one pass of the settler                                      | Exercise each row in order in [both delivery tables](./delivery.md#taking-a-request). Check the answer, stored prefix, time charged and next attempt. Stop after one [settlement](./proving.md#tests) and check its writes.                                                                                                                                                                      |
| Devices and services in one process                                         | Force the order of saves, calls, restarts and retries. Compare what each device shows, what survives a reopen and what the game pays. Random runs search for other orders.                                                                                                                                                                                                                       |
| [Real processes](./services.md#tests)                                       | Check [calls over the wire](./service-calls.md#tests), deadlines, a loop, a crash, replacement, a silent service and a stop at each point of payment. Open the same file again and count the payments.                                                                                                                                                                                           |
| [Both builds](./walls.md#play-both-versions)                                | Run each solo example on five services and in the built offline app in Chromium without a network. Match luck, IDs and clock. Compare module rows, calls, reports, batches, proofs and the specified branches. Omit only the signature and `news.timeLeftMs` from value equality. Check for a number online and null offline. Online must refuse every recorded offline request without writing. |
| Browser, phone and operations                                               | Prove tab ownership, worker death, cached opening, messages and screens where players see them. Use real phones for a locked screen. Use the restore drill, trial deployment and [load harness](../../runbooks/load.md) for recovery, alarms and capacity.                                                                                                                                       |

Keep [the boundary tests that plant faults or delete features](./walls.md#prove-each-wall). Removing
a payment guard leaves the import boundaries untested.

### The game in one process

- In step 2, run the five [start functions](./services.md#starting-and-stopping) and the web
  service's three forwarding paths alone on a simulated clock. Check health, callers, forwarding and
  stop. A call to unfinished code throws unless its design specifies an answer.
- In step 8, make entries with the built rules file. Prove the fight, drop and sale on five real
  processes too. Send each call twice, kill the game at each point, hold a false result and run a
  looping shop beside a paying fight.
- In step 8a, build the online world with the real device loop and a memory store per device. Start
  game, features, accounts, replay and keys through their normal start functions. Leave web out.
  Connect the real handlers with in-memory links. Keep the online caller and signature checks. Use
  [the test signer](./accounts.md#the-test-signer) until sign-in lands in step 21. Check real tokens
  and signed yeses throughout. Start with the laptop signed in and its tab closed. Take over on the
  phone when changing devices lands.
- In step 9, build the offline world with
  [the offline app's parts](./services.md#completely-offline). Start game and solo features with the
  page link, trusting replay, saved root, yes signer, built-in version and `dayLimitMs: null`. Keep
  one device. Check [the command refusals](./verify.md#the-commands). Disconnecting an online laptop
  leaves its account limit and its duty to deliver intact.
- Open migrated SQLite files in memory in the start code through
  [the opener](./sqlite.md#contracts). Give each world its own `game.db`, `features.db` and either
  `accounts.db` online or `save.db` offline. Load real rules files from disk. Share only immutable
  inputs across worlds. Stop services and discard files, timers and pending calls even on failure.
- Seed the world's random bytes. Use one simulated clock for devices, services, token age and
  retries. Advance to each due event in order. A pause between commands ages nothing. Keep the order
  of simultaneous replies repeatable under the same seed and steps.
- Drop a reply after the handler returns it. Release a delayed reply on the step after next. To test
  a race, pause at the call or save. Observe the competing operation, then release the paused one.
  Never wait inside a SQLite transaction. Fail a named fault test if the fault never took effect.
- On a kill, lose memory and uncommitted work. Restart on the same committed contents. For keys and
  replay, ignore the save count and drop all calls in flight. Check a restart before and after
  commit. Kill the service without draining calls because draining can hide a lost write.
- In step 15, [copy and restore](./verify.md#a-backup) the online world's real SQLite files in
  memory. Keep the device stores, simulated clock and test observations outside the copies.

### What to count

Start independent checks with the online world in step 8a. Reuse them offline in step 9. Record
successful device saves, handler responses before the link can drop them, and notices shown in the
tab. Compare the record with `readDevice`, `readPlayer` and stored state read through the module
that wrote it. Run the ledger's test checks after each batch. Keep test commands outside the
services and follow [the import rules](./walls.md#lint-rules).

- Check the first four rules after every step, even a refusal, without changing play. Match each
  settled close to its XP, clear, mint and report by ID. Count an empty batch and a zero gain. A
  sale can move the item and a defeat can lower XP after payment. Count the original payment in both
  cases.
- Compare accepted links with the history that was live when the game stored them. A lost answer can
  hide a commit. A late answer can describe a write made before a takeover.
- On restore, compare the recovered game with what survived in each copy. If the restore undid a
  payment, expect one payment after replay. If the payment survived, expect no second payment. Keep
  the original device saves in the comparison so that restoring the server can't hide a lost fight.
- To bring the world to rest, reconnect, open the tab, sign in again if needed, stop and settle as
  the world allows. Check all six rules. Match each unpaid fight to a permitted loss or the exact
  play the player signed away. Establish the cause from the steps and saves independently of the
  refusal. For example, check that a takeover ended the history before delivery, or that the device
  lacks a link needed after restore. Match the notice to the avatar and amount. Fail on an
  unjustified refusal or notice.
- Follow pending calls and scheduled retries through recovery. Check for a wake before forcing
  settlement in a test of automatic recovery. A hold or work still awaiting proof at rest breaks
  `stuck`. Offline, let the game's own settler finish without a `settle` command. In a test that
  deliberately causes a hold, inspect it before recovery, fix the cause and retry. A test runner
  that times out leaves the rule unchecked.
- In step 8a, keep generated tests of honest play alongside the named cases. Check elapsed play,
  exact XP, clears and loot. Fail on a spurious refusal, an unjustified loss notice or a fight still
  running after stop. After each such run, with a legal start available, start another fight, check
  the device's XP against settled XP, deliver the fight and check that payment completes and the
  queue empties. Keep these checks when the blast lands. When a command can't select a plan, pause
  one proof or fail a particular save, drive the owning module directly.

### How a failure becomes a test

- From step 8a, have an agent who didn't build the step attack the change before merge. Use
  `bun verify`, or the part's own commands and tests where the target can't reach it. Record the
  verdict in the PR and run `done` before `save-steps`. Fix the fault and keep its test in that PR.
- Follow [the saving procedure](./verify.md#what-an-agent-breaks-becomes-a-test). Include refused
  taps. Replay from the same kind and seed. For `save-steps`, take the first rule broken at rest in
  table order. Remove steps only while that same rule still breaks. Try again until no single
  deletion works. Keep `{ kind, seed, broke, steps }` and one permanent test per file.
- On replay, check every step as well as the end. [Shorten a failing blast](./verify.md#the-blast)
  at the point it failed, because recovery can hide a fault. When `save-steps` finds no broken rule
  at rest, it writes nothing. Use `read-steps` to write an ordinary regression test. Report a
  failure that won't repeat with its original steps.
- Run [the blast](./verify.md#the-blast) for 8 to 30 steps per world, two online worlds in three and
  one offline. Draw from all available actions, including updates, kills, takeovers, copies and
  restores. Draw calls from feature examples, unchanged or with an amount or ID changed. Count only
  steps that took effect. Report missing kinds under `never` without failing the run. Keep tests for
  every known race even when both commands took effect in a random run.

### How to prove a guard matters

Keep one small patch per guard in [the core packages](./walls.md#core-packages-and-feature-folders).
Name the guard, the test and the outcome it protects together. Review that list against the checks
in each changed core package. When either of two guards hides the other's absence, explain why and
remove both in one patch.

1. Run the named test on the unchanged commit. It must run and pass.
2. Apply the patch to a fresh copy of that commit. Rebuild any file the test loads from the patched
   source. Run the same test with the same inputs.
3. Require the expected assertion to fail. Fail the job on a stale patch, a missing or skipped test,
   a pass, a build failure, a timeout or an unrelated failure. Keep the patch name, test and both
   results. Discard the copy before the next patch.

Send two proofs of the same entry to the owner. Require `moved` in response to the second proof even
when the batch key prevents a second mint. Test a repeated batch at the ledger separately. For the
[two writers on a device](./device.md#tests), remove the lock and the check of the avatar's point
together. Keep that test with the device.

## Time limits

Use simulated time for play. Check either side of a deadline and the instant it expires. Advance the
clock to the next retry and wait for an observable result. Use elapsed time on the runner for the
cost of a test and for real process and performance checks.

| What runs                                  | What to measure                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Device](./device.md#tests)                | A request gets 15 seconds. Compare 8 hours watched, waking each minute with an hour frozen, and closed mid-fight until the end. Use both clients on IndexedDB, an unsent link, losses with `retry` and with `stop`. Match entries, steps and records except `deviceAtMs`, then match the paid ledger. Repeat the unlimited month's catch-up over three openings against one. |
| [Services](./service-calls.md#constraints) | Check the adapter waits of 2 seconds for keys, 5 for game and 35 for replay. Check the settler's retries separately. After `busy` wait 1 second, after `unknown` double from 10 seconds up to 5 minutes, after `stopped` double from 1 minute up to an hour.                                                                                                                 |
| [Proof](./proving.md#constraints)          | Prove the longest legal stage in 15 seconds. A second run on a difference gets a fresh thread and fits with the first in 30 seconds. On overrun end the thread and return `stopped`. Keep the [7-second sizing trials](./engine.md#tests) on the intended machine size.                                                                                                      |
| Ordinary Bun tests                         | Keep each under 5 seconds on CI. Run `bun test --randomize` in one process per package, four packages at once in CI. `bun run test:check-slow` checks the JUnit times even if a test changes its timeout. Split slow cases, reuse immutable setup and remove sleeps.                                                                                                         |
| Saved runs                                 | Time one replay, including recovery. At 3 seconds or less it stays in the ordinary suite. Over 3 seconds, put the file in the slow folder and run its test only in the separate job on `main`, outside the 5-second limit. Keep it out of ordinary test discovery.                                                                                                           |
| Real services                              | Run the script in its own CI job. Check the 10-second limits on shutdown and a stalled main thread. Stop each service in turn for 10 minutes and check [what keeps working](./services.md#when-a-service-is-down), then that pay catches up. Split by service to fit the job.                                                                                                |
| Playwright                                 | Set each suite's timeout to twice its slowest case in the last five green CI runs, rounded up to whole seconds. Fix slow waits first. Give a remaining outlier its own measured timeout and record the time beside it.                                                                                                                                                       |

### When CI runs the blast

| When                                                                         | Required evidence                                                                                                                                                                          |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Each PR from step 15 that [changes the core](./walls.md#clear-a-core-change) | Run 100 with the other checks, from a changing seed. Skip PRs that change only tests or docs.                                                                                              |
| Every night                                                                  | Run 9,000 and check every guard patch in the daily run of `main.yml`. CI alerts and boxxy files a bug on failure. Fix the failure before starting another step on the same part.           |
| Before step 25 merges                                                        | Dispatch the same 9,000-run job explicitly on the branch. Require zero failures on its last commit. Start again after any new commit.                                                      |
| From step 27                                                                 | Also play the `random` scenario for 30 minutes nightly through real devices and services with real files. Stop and restart services and check the same rules. Count these runs separately. |

- Start the simulator target. Run `bun verify simulator blast --runs 9000` for a full run and use
  `--runs 100` for a PR. Set `--seed` explicitly in CI. Keep the blast outside individual Bun tests.
  Keep the commit, seed range, counts, elapsed time and saved tests with the job. Collect
  [the original failures](./verify.md#the-blast) even on a failed run, before cleanup. Take only the
  simulator's failure files from the run directory. Fail if any are missing. A timed run alone can't
  prove the required count.
- Wringer defaults to 120 seconds. Give the blast command enough time for the five-minute example
  and measured cleanup. For a longer exploration, set `--timeout-ms` above the requested duration
  plus cleanup. In CI, set it to the job's remaining time less the time to save evidence and stop.
  Pass the deadline to the local call. Make the CI script exit nonzero on timeout, a bad reply, an
  incomplete count or a positive `failed` count.
- Measure complete runs from the first world. Time both kinds again with the full command set. If
  9,000 runs take over 2 hours, split them across jobs. Use disjoint seed ranges on one commit.
  Check [the internal reply](./verify.md#the-process) against the requested range and
  [its mix of worlds](./verify.md#the-blast) before returning the public summary. Aggregate the
  validated ranges in a final test job. Require 6,000 online and 3,000 offline with no failures.
  Count a retried range once.
- Keep PR checks as fast as before. Compare CI times before and after adding the 100 runs. Keep the
  shared `checks` scripts within their 2-minute median budget over the newest 20 uncached pushes to
  `main`. Use `checks-web` for checks that need generated output from other steps. Register the
  nightly runs as daily slow tests. Give new slow jobs in step 15 the usual 20-minute timeout.
  Divide work to fit that timeout including setup, even when the total is under 2 hours. After a
  week within a job's own budget, use twice that budget plus median overhead. The continuous
  30-minute trial in step 27 needs a separate CI budget.
- Select the ranges and their final check together on the daily run and on an explicit dispatch.
  Make the final check fail on a missing result. Include every new test job in each release job's
  `needs` and in the alert's `needs` and `ALERT_FAILED_JOBS`, including the final check and guard
  tests. Keep the push-only release condition and the existing alert restricted to `main`.

## Tests

Write each test before the part it checks.

- Check each command reaches its step and returns the device's refusal when it refuses. Leave the
  process open between commands and verify the token ages only with `pass-time`. Check that any
  network request after `up` fails the [offline browser target](./verify.md#the-commands).
- Play the same seed and steps twice online in step 8a and twice offline in step 9. Compare answers,
  notices, device saves, player records and rule failures. Interleave another world and repeat.
  Check that neither a killed service nor a stopped world can answer a later call from its old
  memory.
- Break each rule alone and then two together. Check which rule is selected. Shorten and save the
  run, then replay the saved file. Require a failure with the fault present and a pass after the
  fix. Try a harmless refusal, an essential refusal, a fault visible for one step only and a shorter
  run that breaks another rule.
- Refuse an honest saved fight, show a matching loss notice and empty the queue. The blast must
  still fail. In a separate run, block only the next legal start after recovery. The generated test
  must catch it.
- Drive the generator to both length limits, both worlds, each sort of example edit and a refused
  start. Check the count and `never` with an unused command. Add an example and verify that the
  generator picks it up without a code change.
- Try a restore with no backup, then with one. Only the second counts. Send the registry wrong
  counts and a wrong starting seed separately. Each must fail. Check a five-minute blast can finish
  past Wringer's default deadline and an interrupted range can't pass.
- Break a rule only on the first run. Check CI fails with the original world kind, seed, rule and
  steps in its evidence even though replay passes and `saved` is empty.
- Keep the second of two cooperating guards, try a patch that no longer applies and run a test that
  fails before its assertion. Check that the job fails in each case. Then remove both guards and
  check that the named assertion fails.
- Try a missing range, a repeated range, 9,000 online runs and results from different commits. None
  satisfies the required mix of passes. Use controlled times below, at and above 3 seconds to check
  which suite runs a saved file.
- Test the workflow with a failed daily range, a cancelled guard job and a failed total. Each
  reaches the alert on `main`. A push with the daily tests skipped can still release. A branch
  dispatch checks the whole count without releasing or alerting.

### Restore an online world in step 15

Build the shared recovery paths in step 15. Run the same device code in the step 23 on-disk drill
after 13, 15 and 21. Handle [redelivery](./delivery.md#tests) and
[histories](./change-device.md#constraints) in the game. On the device, sign in again, resend
retained links and save notices. Run the real file hooks and end sessions with the test signer until
step 21. Use these paths in named tests before adding both backup commands to random play.

- Record the copy order and require `features.db`, `accounts.db`, `game.db`. Take two backups with
  different contents and check that only the second comes back.
- After the first file is copied, settle a fight. Let the [test feature](./reports.md#build-steps)
  count its kills. Give the feature a separate call that pays through the ledger under a repeatable
  key and saves the paid row. Make the call before the next copy. The report handler never waits for
  payment. Before recovery loops run, require the restored feature cursor to precede the report, the
  paid row to be absent and the payment and report to exist in the game. Let the feature catch up
  and repeat the call under the same key. Check one count, the advanced cursor, one paid row and one
  payment. Reverse the copy order and check that the test fails.
- Stop the services, replace all three files and run each file's
  [restore actions](./sqlite.md#constraints) before restart. Check that the old session has ended.
  At the ledger, try to sell an item under the old terms of an open hold. The sale must fail. Check
  the device's saves and clock across the restart.
- Restore with one avatar's history missing and another present. Check
  [`history-unknown` and `resend`](./delivery.md#tests) directly on the handlers. On the device,
  sign in again and deliver the retained play. Check XP, items, counts and reports once, then play
  another fight. Repeat with a missing link and check the saved notice for the play the device can't
  recover.
- Lose the first sign-in reply after restore. Retry and check the
  [notice of undone trades and sales](./change-device.md#tests) once, including across a restart.
  Deliver, then sign in again and check that the notice doesn't return. Check `loss-untold` and
  `stuck` at rest.
- In the offline world, try both commands and check refusal without a change to the save.

### Carry the old regressions forward

Pair the [web journeys](./web-app.md#build-steps) with the existing browser cases. In 8a test a lost
delivery reply and a lost sale reply separately. In step 16, use more than 100 closes and reopen
before payment. In step 22, acknowledge some closes and read payments again. After both 22 and 23,
watch one close, leave a tab hidden, return, then close and reopen for a second absence. Acknowledge
the first group before payment. Restore after payment and retry. Check that watched play stays
outside both groups, the second group remains available and discarded summaries never return. Check
pending and paid totals by close ID across each transition. Run the
[account cases](./accounts.md#tests) with real sign-in in 21.

In step 8a, record the named test for each old case and its variants, what changed, and which step
will add any missing test. Keep the earlier evidence until the replacement runs. An old simulator
test may have passed with its guard missing. In step 15, pair each core guard with the assertion
that detects its removal.

The table groups **proposed checks** by the numbers of the 78 old cases. Keep cases beyond the old
simulator's reach, including screens and outages. Use the owning designs for expected results. Keep
screen choices, losses, alarms and capacity targets open wherever those designs leave them open.

| Cases | Where to try them and what to distinguish                                                                                                                                                                                                                                                                       |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1–3   | Hold the first of three nodes, including a zero gain and an empty mint. Neither successor pays. Deliver in pieces and check zero pay before close, then the exact total once. Compare leaving with defeat after a kill in an uncleared wave.                                                                    |
| 4–8   | Load before start. Try missing state, two unsent nodes through reload, lost replies before and after close, and link three first. Check `resend`, the retained links, order, time charged once and exact progress from a local save or from the server on a new device.                                         |
| 9–14  | Carry a numbered plan through defeat, reload and takeover. Retry a failed save after dismissal. Open cached play disconnected. Check first clear once, the build from unpaid XP on both devices, and recovery after local storage is cleared.                                                                   |
| 15–18 | Try cancel, confirm and more play before confirmation. Check defeat costs a tenth of progress into the reached level. Reserve the longest stage and deliver all gains on reconnect. Take over without playing and check the old device can't revive unsent work.                                                |
| 19–21 | Cross 500 links, 256 KiB per request and 32 KiB per link separately. Interrupt delivery and keep the prefix. End an active history and observe contact. Kill a browser during start and find the fight and plan together or neither.                                                                            |
| 22–26 | Vary XP, stated pay, luck, enemy and build separately at the layer that accepts each. Try a cached neighbour after an offline clear and a visible but unreachable node. Spend one day's credit across avatars. Duplicates cost nothing. Separate malformed numbers, false results and XP bounds of 0 and 10¹².  |
| 27–30 | Isolate a missing predecessor with the right avatar and history. Try a cycle, a bad close, a step after close and a foreign account. Check both avatars, then race two reveals and play an eligible returned node.                                                                                              |
| 31–36 | Race takeover against delivery. Delay the second claim until after a third sign-in. Repeat a start concurrently at the server. Block proof across two nodes, land later play and read during settlement. Check progress once and automatic payment after release without forcing `settle`.                      |
| 37–39 | Race proof with another payment, sign-out and takeover. Only the first two can make this proof stale. Deliver after sign-out and check what was voided. Stop a repeat during setup and catch-up, including without a connection.                                                                                |
| 40–44 | Fail ten calls, hang or crash one replay and let another avatar progress. Match on a fresh second proof. Repeat a zero-pay close after a gain. Combine busy, lost and delayed replies and check every retry and notice.                                                                                         |
| 45–50 | Restore after three of five fights, resend four and five and add six. Check cleanup drops settled steps and keeps entries, open steps and unsent play. Restart with unpaid work and observe the first payment. Time the longest proof. Try cold start and suspend on real services with SQLite.                 |
| 51–56 | Compare a `never` reply and loss notice with a hold and pending pay. Supersede an open stage without a close. Hold a differing close. Keep earlier pay. Deliver during the hold to the 64 MiB account limit, wait on the device, repair and pay in order. Check the next start count online and disconnected.   |
| 57–62 | Use versions with different fight and loot results. Cross the three-day window with an open stage and try an unknown version. Replace a root after reveal. Change a middle step while keeping the end. Check the report of the mismatch, fight limits, a last blow at the limit and event order across engines. |
| 63–68 | Race tabs across releases, kill the writer and try a stale tap. Block an avatar switch during a fight. Keep a partial fight private through expiry and another login. Delete one avatar with unpaid play, preserve the others and start fresh with a new ID. Try full storage and damaged saves separately.     |
| 69–75 | On the screens, distinguish waiting for delivery from waiting for proof. Check loot, defeat and repeat, a start before its reply, XP exactly once, cached navigation, expired sessions and a sign-out with no answer.                                                                                           |
| 76–78 | Check a hold alert and a fifth consecutive failure. Try 400 simultaneous returns during an outage separately from steady load. Compare the QA meter at rate 20 with normal play at rate 1.                                                                                                                      |

Keep the tests of [avatar rules](./avatar-rules.md#constraints),
[takeover](./change-device.md#tests), [deletion](./avatars.md#tests) and
[versions](./rules-versions.md#constraints) beside their own code. In particular, check the server's
answer before a device can send again and hide a missing guard. Check that the test actually changes
the version, ends the history or reaches the chosen save. Recheck cases 1, 6, 22–23, 27, 32, 37,
39–40, 43–44, 46–47, 59 and 67 with the relevant guards removed. Check the assertion for each guard
because the final balance alone can't identify which guard stopped a fault.

## Build steps

1. **Start [the online simulator](./verify.md#build-steps) in step 8a.** Add independent checks,
   saved tests and the slow job. Verify a restart from the last save. Begin independent attacks
   before merge and carry the regression mapping forward as each part lands.
2. **Add the offline world and the offline browser target in step 9.** Use the real offline
   adapters. Check the built app with the network off and
   [compare both builds](./walls.md#play-both-versions).
3. **Start step 15 after steps 9, 13 and 14.** Run one third of the blast offline. Test takeover, a
   repaired hold and in-process restore first. Add the blast, guard patches and CI checks. Finish
   when 9,000 runs pass in the required mix and each guard's test fails without it.
4. **Test production backups and run the disaster recovery drill in step 23.** Repeat the recovery
   checks against restored services on disk, including
   [recovery of missing rules versions](./delivery.md#build-steps).
5. **Before the switch**, repeat the full run on the branch. Leave the real-process random run and
   release playtests to step 27.

## Designer's calls and assumptions

- **Compare writes by identity and in order.** Matching totals can hide two faults that cancel each
  other. Use observations at existing ports and the owning modules' reads.
- **Require a passing test before applying each patch.** A test that fails in both copies can't show
  whether removing the guard caused the failure.
- **Check the seeds across jobs.** A retry can produce the expected total while repeating seeds.
- **Keep a failure seen during play.** Try a fault that recovery hides. If replay at rest alone
  misses it, check the failing prefix in the blast and keep an ordinary test for the agent's run.

## Builder decides

Choose the test layout, fixtures, seeds for named cases, how to pause a call, how to keep a
committed file alive across a restart, and how to divide the measured work among runners.
