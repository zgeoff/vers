# What each test proves

Write a test for each way that a player can lose play or get paid twice. Run the game in one process
to put a failure between two saves, and in a real browser and real processes to check what survives
a crash.

## Shape

```mermaid
flowchart LR
  T["named test of a race"] --> W["one game in one process"]
  A["agent with bun verify"] --> W
  B["random run"] --> W
  W --> C["check after each step and at rest"]
  C -->|broken rule| F["shorten the run, and keep it as a test"]
  F --> W
  P["copy without a guard"] --> N["its named test must fail"]
```

## Contracts

Use [the simulator's world](./verify.md#the-world) directly in tests. Check every rule below when
you replay a saved run.

```ts
// testing/core-simulator owns createWorld. bun:test belongs in the test alone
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

## Constraints

### Where to prove a rule

Write the owning design's tests first. Pick the smallest test that reaches the fault.

| Test                                                                        | What it proves                                                                                                          |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| A function with known inputs                                                | Exact bytes and IDs, events at one moment, refusals, XP, drops and the next build, against answers worked out by hand   |
| [Shared chains](./rules-versions.md#what-the-shared-chains-prove)           | The built rules file gives the recorded fights in every place that runs it                                              |
| [SQLite](./sqlite.md#tests) and [the device store](./device-store.md#tests) | Each store's one suite passes on each of its adapters                                                                   |
| [Ledger](./ledger.md#tests)                                                 | Each refusal and repeat, and ownership and totals after each of 10,000 random batches                                   |
| One handler, or one pass of the settler                                     | Each row of [the delivery tables](./delivery.md#taking-a-request), and what one [settlement](./proving.md#tests) writes |
| Devices and services in one process                                         | Orders of saves, calls, restarts and retries. Random runs look for more                                                 |
| [Real processes](./services.md#tests)                                       | Calls over the wire, deadlines, a loop, a crash, a silent service, and a stop at each point of a payment                |
| [Both ways to play](./walls.md#play-both-ways)                              | Each solo example leaves the same rows online and completely offline                                                    |
| A browser and the desktop app                                               | [The journey](./web-app.md#tests), tabs, a dead worker, updates, messages and screens where a player sees them          |

### The game in one process

- Start the services with their own start functions, and join them with links in memory. Keep the
  caller and signature checks. Use [the test signer](./accounts.md#the-test-signer) for tokens and
  yeses.
- A completely offline world starts [the local parts](./offline-game.md#the-local-parts), with one
  device.
- Open migrated SQLite files in memory. Load real rules files from disk. Give each world its own
  files, and share only what never changes.
- Seed the world's random bytes. Use one simulated clock for the devices, the services, tokens and
  retries, and advance to each due event in order. The same seed and steps always end the same.
- To test a race, pause at the call or the save, let the other operation run, then go on. Never wait
  inside a SQLite transaction. Fail a named fault test when the fault never took effect.
- A kill loses memory and uncommitted work, and nothing drains first.

### What to count

- Record each device save, each handler's answer before a link can drop it, and each notice that a
  tab showed. Compare them with what the game stored, read through the module that wrote it.
- Match each settled close to its XP, clear, mint and report by ID. Matching totals can hide two
  faults that cancel each other.
- After a restore, compare the game with what survived in each copy, and with the devices' own
  saves.
- At the end of each run, start one more legal fight. It must be delivered and paid, by the
  settler's own retries.
- Match each unpaid fight at rest to a loss that a design allows, or to play that the player signed
  away. Work out the cause from the steps, and never from the refusal itself.

### How a failure becomes a test

[Shorten the failing run and save it as a test](./verify.md#what-an-agent-breaks-becomes-a-test).
Fix the fault and keep the test in the pull request that found it.

### How to prove that a guard matters

Keep one small patch for each guard in the core, such as the check that the last settled entry
hasn't moved. Name the guard and its test together.

1. Run the named test on the unchanged commit. It must pass.
2. Apply the patch to a copy, and rebuild any file that the test loads.
3. The expected assertion must fail. Fail the job on a stale patch, a skipped test, a build failure
   or a timeout.

When either of two guards hides the other's absence, remove both in one patch, and say why.

### The old play situations

The original game was tested against 78 situations. Each one still has to hold, unless a design here
changes it. [The build plan](https://github.com/zgeoff/vers/issues/1921) names the step that proves
each one, or why it no longer applies. This table says what the tests must tell apart.

| Cases | What to try, and what to tell apart                                                                                                                                                                                                                                                                                          |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1–3   | Hold the first of three nodes, with a zero gain and an empty mint among them. Neither successor pays. Deliver a fight in pieces: nothing pays before its close, and the exact total pays once after it. Leaving and dying after a kill both pay that kill                                                                    |
| 4–8   | Start before the saved state has loaded, with missing state, with two unsent nodes through a reload, and with the third link sent first. Lose a reply before and after a close. Check the order, one charge of time, and exact progress from a local save and on a new device                                                |
| 9–14  | Carry the plan through a defeat, a reload and a takeover. Retry after a failed save. Open with no connection. Check one first clear, the build from unpaid XP on both devices, and play after the browser's storage was cleared                                                                                              |
| 15–18 | Cancel a sign-out, confirm it, and play on before confirming. A defeat costs a tenth of the progress into the level reached. Reserve the longest stage. After a takeover, an old device can't revive unsent work                                                                                                             |
| 19–21 | Cross 500 links, 256 KiB for a request and 32 KiB for a link, one at a time. Interrupt a delivery and keep what landed. Kill a browser during a start, and find the fight and the plan together or neither                                                                                                                   |
| 22–26 | Change the XP, the stated pay, the luck, the enemy and the build one at a time. Try a node that is visible and can't be reached. Spend one account's time across two avatars. Try malformed numbers, and XP at 0 and 10¹²                                                                                                    |
| 27–30 | A missing predecessor, a cycle, a bad close, a step after a close, and another account's avatar. Race two reveals, then play a node that both returned                                                                                                                                                                       |
| 31–36 | Race a takeover against a delivery. Delay a second claim until after a third sign-in. Send one start twice at once. Block one avatar's proof while later play lands. Read during a settlement. Payment goes on by itself once the block ends                                                                                 |
| 37–39 | Race a proof with another payment, a sign-out and a takeover. Stop a repeat during a start and during catch-up, with and without a connection                                                                                                                                                                                |
| 40–44 | Fail ten calls. Hang and crash one replay while another avatar goes on. Pay when a second proof matches. Repeat a zero-pay close after a gain. Mix busy, lost and late replies                                                                                                                                               |
| 45–50 | Restore after three of five fights, send four and five again, and add six. Settled steps go, and entries, open steps and unsent play stay. Restart with unpaid work. Prove the longest fight in time. Start every service cold, and suspend one during a call: the first call after it works, and the cut one is tried again |
| 51–56 | Tell a refusal from a hold, and a loss from pending pay. Start over an open stage. Hold a close, keep earlier pay, deliver up to the account's limit, repair, and pay in order. Check the next start's number                                                                                                                |
| 57–62 | Two versions with different fights and loot. Cross the three days with a stage open. Try an unknown version. Replace a root after a reveal. Change a middle step and keep the end. Check the fight's limits, a last blow at the limit, and the order of events in each engine                                                |
| 63–68 | Race two tabs, of one build and of two. Kill the one that plays. Tap from a stale page. Refuse to switch avatar during a fight. Keep one account's play from another. Delete one avatar and keep the rest. Fill the storage, and damage it                                                                                   |
| 69–75 | On the screens, tell waiting to send from waiting to be checked. Check loot, defeat, repeat, a start before its reply, XP counted once, screens with no connection, an expired session, and a sign-out with no answer                                                                                                        |
| 76–78 | Alert on a hold and on a fifth failure in a row. Play a QA account at 20 times the speed, and a normal one at 1                                                                                                                                                                                                              |

For cases 1, 6, 22, 23, 27, 32, 37, 39, 40, 43, 44, 46, 47, 59 and 67, remove the guards and check
that the named assertion fails. The final balance alone can't say which guard stopped a fault.

## Time limits

Use simulated time for play. Check just before a deadline, just after it, and the instant itself.
Use real time only for the cost of a test and for real processes.

| What runs                                     | Limit                                                                                                                          |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| A `bun test` test                             | 5 seconds, which CI enforces. A saved run that takes over 3 goes to a folder that only `main` runs                             |
| A device's request                            | 15 seconds                                                                                                                     |
| [A call between services](./service-calls.md) | 2 seconds for keys, 5 for the game and 35 for replay                                                                           |
| [The longest stage](./proving.md#constraints) | Proved in 15 seconds, and twice in 30                                                                                          |
| [The blast](./verify.md#the-blast)            | 9,000 runs within 2 hours, or split across jobs with separate seeds on one commit. A missing or repeated range fails the count |

## Tests

Test the tools too:

- Play the same seed and steps twice, online and completely offline. Each pair ends the same.
- Break each rule alone, then two together. The run is shortened and saved for the first one, fails
  while the fault is there, and passes after the fix.
- Refuse an honest fight and show a matching notice. The blast must still fail.
- Break a rule on the first run only. CI fails with the original kind, seed and steps, though the
  replay passes.
- Restore an online world whose `features.db` copy is older than its `game.db` copy, after a feature
  paid between the two. The feature catches up, and its payment happens once. With the copies the
  other way round, the test fails.

## Designer's calls and assumptions

- **Compare writes by identity and in order.**
- **A test must pass before its guard is removed.** One that fails in both copies shows nothing.

## Builder decides

- The test layout, fixtures, seeds for named cases, how to pause a call, and how work is split among
  jobs.
