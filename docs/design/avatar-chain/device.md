# The device's half

One worker on the device plays the avatar, saves each entry and step before it counts, and sends
them when there's a connection. It is one package, `@vers/play-client`, which takes the place of
`@vers/idle-client`'s worker and outbox. It reaches its platform only through ports, so the same
code runs in a browser, in a phone or desktop app, and in the play simulator. Read the
[overview](./README.md) first. `DeliverReply`, `News`, `Plan`, `LostPlay` and the calls to the
server are in [Send play to the server](./delivery.md#contracts), and the storage port is in
[What the device saves](./device-store.md).

## Shape

```mermaid
flowchart LR
  T["tap"] --> W["one queue for each avatar"]
  L["play loop, by the plan"] --> W
  W -->|"asks"| R["rules file"]
  W -->|"link and new state, in one write"| S[("PlayStore")]
  S -->|"unsent links"| D["delivery loop"]
  D <--> G["game service"]
  D -->|"replies"| W
  S --> V["screens"]
```

## Contracts

### Playing

```ts
// @vers/play-client

const device = createDevice(ports);
await device.run(signal); // plays and sends until the signal. It returns when nobody is signed in, and
//   the platform's adapter calls it again after a sign-in

await device.chooseAvatar(avatarID); // → { kind: 'chosen' } | { kind: 'refused', reason }
// leavesStageID is the open stage that the player's screen showed, such as '0_0:0:0', or null
await device.startStage({ run: { kind: 'start', activityID, nodeID }, leavesStageID: null });
// → { kind: 'written', entry } | { kind: 'refused', reason } | { kind: 'stopped', reason: 'cannot-save' }
await device.leaveStage({ stageID }); // the same answers. The device works out the time and last step
await device.setAfterDefeat('retry');
device.readStatus(); // → DeviceStatus, for a page that has just opened

await device.signIn(); // → { kind: 'signed-in' | 'later-sign-in-won' } | { kind: 'stopped', reason }
await device.signOut(); // → { kind: 'signed-out' | 'signed-in-since' | 'no-answer' }

type DeviceRefusal =
  | RefusalReason // from the rules
  | 'another-avatar-is-playing'
  | 'another-fight-is-open' // leavesStageID isn't the open stage
  | 'needs-connection' // no version, or no such avatar, is saved here
  | 'no-time-left'
  | 'update-needed' // every version that takes entries needs a newer app
  | 'waiting-for-server'; // the history has ended, or a sign-out waits for its answer

// what a screen shows that the store can't tell it
type DeviceStatus =
  | { readonly kind: 'idle' | 'playing' | 'signed-out' }
  | { readonly kind: 'fight-starts'; readonly atMs: number } // the wait that a start costs
  | { readonly kind: 'other-tab-plays' } // another build's worker holds the lock
  | { readonly kind: 'stopped'; readonly reason: DeviceRefusal | 'cannot-save' | 'step-differs' };
```

### The ports

```ts
// @vers/play-client owns them. Adapters: @vers/play-client-browser, and memory ones for the simulator

interface PlayPorts {
  readonly app: AppUpdater;
  readonly clock: Clock; // from @zgeoff/std. now() is wall time
  readonly faults: FaultReporter;
  readonly game: GameClient;
  readonly rulesFiles: RulesFiles; // in the overview
  readonly screens: ScreenFeed;
  readonly session: SessionSource;
  readonly store: PlayStore; // in What the device saves
  readonly wakes: WakeSource;
  readonly writer: WriterLock;
}

// every procedure of GameContract, sent with the session and APP_NUMBER, each answering this
type GameAnswer<Value> =
  | { readonly kind: 'answered'; readonly value: Value }
  | { readonly kind: 'no-answer' } // none in 15 seconds, or the server is busy or down
  | { readonly kind: 'app-outdated' }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'session-expired' }
  | { readonly kind: 'session-replaced' }; // another device signed in

interface WriterLock {
  // the system frees the lock when its holder dies. A timeout never does, because a suspended holder
  // may wake again
  readonly runAsWriter: (signal: AbortSignal, run: () => Promise<void>) => Promise<void>;
}

interface SessionSource {
  // known with no connection, and after the session expired. deviceID belongs to this install, and no
  // backup may copy it or the store
  readonly readSession: () => Promise<{ accountID: string; deviceID: string } | null>;
}

interface WakeSource {
  // the game came to the front, or the connection came back. A missed one costs only a wait
  readonly subscribe: (onWake: () => void) => () => void;
}

interface ScreenFeed {
  readonly publishChange: (avatarID: string) => void; // a hint to read the store again
  readonly publishFrame: (avatarID: string, frame: StageSnapshot) => void; // the running fight
  readonly publishStatus: (status: DeviceStatus) => void;
}

interface FaultReporter {
  readonly recordFault: (fault: DeviceFault) => void; // reports it, and counts it by kind
}

type DeviceFault =
  | { readonly kind: 'cannot-save'; readonly cause: unknown }
  | { readonly kind: 'step-differs'; readonly openEntryID: string; readonly version: number };

interface AppUpdater {
  readonly requestUpdate: () => void; // gets a newer app, or tells the player where to
}
```

| Port            | In a browser                                                                                                                         |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `PlayStore`     | IndexedDB, through `runAtomicWrites`                                                                                                 |
| `WriterLock`    | Today's Web Locks election, around a shared worker or one tab's worker                                                               |
| `SessionSource` | IndexedDB. The page writes the account's ID from the signed-in user that the server gave it, and clears it after a finished sign-out |
| `GameClient`    | `fetch` through the web app's proxy. The `x-session-superseded` header tells a replaced session from an expired one                  |
| `WakeSource`    | `visibilitychange` and `online`, sent on by the page                                                                                 |
| `ScreenFeed`    | `BroadcastChannel`                                                                                                                   |
| `FaultReporter` | Today's report of a worker's fault                                                                                                   |
| `AppUpdater`    | The service worker, then a reload                                                                                                    |

## Time by example

An activity costs 5 seconds to start, and its longest stage is 30 minutes. The device works with
three numbers from [the account's row](./device-store.md#contracts): the time left at the last
reply, when that reply came, and the play not delivered yet.

| When          | What happens                                                                                                           |
| ------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Monday 12:00  | A reply says that 20 hours are left. The connection drops, and play goes on                                            |
| 14:00         | 2 hours aren't delivered. The account can cover 22 hours, which is 20 plus the 2 that passed, so 20 more can be played |
| 14:00, a tap  | The latest end is 14:30:05. By then, 2:30:05 would wait and 22:30:05 is covered, so the fight starts                   |
| Tuesday 11:30 | 23:30 waits. A fight would bring it to 24:00:05, and 24 hours is the most an account can cover, so nothing starts      |

Take the same Monday, with the game closed at 14:00 and opened on Thursday at 14:00, still with no
connection. The account covers 24 hours, and 2 of them wait, so 22 can be played. The device moves
`playedUntilMs` up to 22 hours ago, and plays from there to now. The first two days aren't played.

Then the player sets the clock back an hour. The device moves `playedUntilMs` and the reply's time
back by the same hour, so play goes on at once.

## Constraints

**Writing:**

- Each avatar has one queue. A tap, a step, a close, a reply and a sign-out each take a turn in it.
  A start and a choice of avatar take a turn on the account too.
- A write of play that finds the avatar elsewhere is worked out again from the new state.
- Nothing is shown as done, sent or built on until it is saved.
- When a save fails, the device reports it, stops at the last saved link and says why. The next
  start tries again.

**Playing:**

- One loop plays live, offline and time away. It plays the open stage up to now, saves each step as
  it comes, closes the stage, and then starts what the plan repeats.
- A start sets the plan to repeat its run. Leaving a stage sets it to repeat nothing. The plan and
  the link are one write. A new plan stops after a defeat.
- One avatar plays at a time on an account. The device refuses to choose another while one has an
  open stage or a plan to repeat. Choosing an avatar that isn't saved here opens it.
- `playedUntilMs` goes up by each entry's `playedMs`, and play never passes the clock. A start's
  cost is therefore a wait before its fight begins. A tap with nothing playing starts from now.
- The account covers `timeLeftMs` plus the time since `repliedAtMs`, and 24 hours at most. A loop
  that wakes late moves `playedUntilMs` up to now less what is covered and not yet used. Used means
  `undeliveredMs` and the open stage's time so far.
- A start needs its cost and `maximumMs` to fit in what the account covers by that stage's latest
  end, beside `undeliveredMs`. A stage already open can always end.
- When the clock reads earlier than `clockSeenMs`, `playedUntilMs` and `repliedAtMs` move back by
  the difference. When it jumps forward, the play it allows waits on the device until the time has
  passed.
- After a restart, the loop plays the open stage from its start and compares each saved step. A step
  that differs is a bug in vers. The device reports it, stops and tells the player, who can start
  another fight.
- On a device that has just opened the avatar, `playedUntilMs` is now less `sinceLastLinkMs` when
  there's an open stage or a plan, and otherwise now.

**Versions and nodes:**

- The device prepares the newest version when a reply names it, and uses it once its file and
  content are saved. It skips one whose `lowestAppNumber` is above `APP_NUMBER`.
- After each settlement, it asks to reveal every node next to a cleared one, by the map's reveal
  rule, and saves them.
- It warns the player before the days of a version with unsent play run out.

**Sending:**

- Each avatar has one request on its way at a time, and play never waits for it. After `no-answer`,
  the same links go again after a growing wait, and the server skips those it holds.
- The device keeps what it sent for 3 days, so a restored server can ask for it again.
- After `landed`, it sends the next links at once, or asks again when `askAgainMs` says.
- After `resend`, it goes on from the server's last link when it has that link.
- After `history-unknown`, it takes the device again with that history in `histories`, and sends
  every link of it that it keeps. When it doesn't keep the first one, the history counts as lost.
- `app-outdated` asks for an update. It and every `wait` drop nothing.

**When play is lost:**

- After `never`, `history-ended`, or a history or `resend` it can't meet, the device marks the
  avatar, opens it at once and saves the server's state. The fight on screen may run on, unpaid and
  unsaved, until it ends or the player starts another. A lost connection or a restart leaves the
  mark in place.
- After `taken-over`, `avatar-deleted`, `not-your-device` or `session-replaced`, it removes the
  history and stops.
- The notice is saved in the write that drops the play, and stays until a screen has shown it. It
  counts the unsent links that the server never stored, and what each untold rejection lost. The
  device then calls `confirmTold`.
- A late reply names its history, and changes nothing when the avatar has another.

**Signing in and out:**

- Signing in gets a number, takes the device, opens each avatar saved here, and saves it all in one
  write. A device with a session and no saved account signs in before it plays.
- Signing out waits its turn on every avatar, sets the mark, and then calls `leaveDevice`. The
  player confirms first when play is unsent. The web session ends after that. When only that part
  fails, the form says so, and the next page load signs the device in again.
- The device drops its play only when the answer is `left` or `not-your-device`. With no answer, the
  player tries again, or stays by signing in.
- An expired session keeps its play until the same account signs in. Each account's play is
  separate, and another account's sign-in or sign-out never touches it.

**Opening with no connection:**

- A service worker in the web app saves the game's page and scripts as one set for each build, from
  the first page a player loads. A set replaces the old one only when it is whole, and the old one
  stays while a tab uses it. One setting removes the service worker from every browser.
- The saved page holds no player's data. It fills itself from the store.
- Online, the page comes from the server. With no answer in 5 seconds, the saved one opens for the
  account that last signed in here.
- The game says "ready offline" only once the page's set, a version and an avatar are all saved.

**The package:**

- A lint rule refuses a browser global in `@vers/play-client`. Only the web app imports
  `@vers/play-client-browser`.
- Nothing needs to run in the background. A frozen game makes up the time when it runs again.

## Tests

Every case in this table passed on real IndexedDB in Chromium and Firefox, in a small copy of this
design. Run each one on real IndexedDB, and random orders of them in the simulator too.

| Case                                                                      | What must hold                                        |
| ------------------------------------------------------------------------- | ----------------------------------------------------- |
| The tab closes after a loss is saved and before it is shown               | The next tab shows it                                 |
| Two tabs press start at once, or a dead tab's tap is sent again           | One fight starts, and the other tap is refused        |
| A rejection's reply lands, then the connection drops or the game restarts | Nothing new starts until the server's state is saved  |
| That reply lands while a save is under way                                | The save writes nothing                               |
| A sign-out's answer is lost, and the player stays                         | No play after the mark is lost                        |
| A sign-out is refused because the player signed in again                  | The device keeps its play                             |
| A rejection meets a takeover                                              | The old device stops, and never plays the new history |
| The tab closes during a sign-in                                           | All of it is saved, or none                           |
| The tab closes just before or just after a close is saved                 | The fight pays once                                   |
| A late reply arrives for an older history                                 | It changes nothing                                    |

Remove the writer lock and the check of the avatar's point in one mutation test, because each covers
for the other.

**No run has tested these rules. Write their tests before the code that needs them:**

- The 15-second limit. The trial used 3 seconds, and never ran without a limit.
- Signing in with several avatars saved, and signing out with the last link that stayed.
- A `resend` and a `history-unknown` that this device can meet, and ones that it can't.
- [The worked example](#time-by-example), a new account's first start, and two avatars in turn.
- A clock that jumps an hour back or forward, while playing and while closed.
- An update that meets an old app with unsent play and a fight open.
- Safari and real phones: the first visit, cleared storage, and a page the system froze.

## Build steps

Nothing here reaches players until [the game switches over](./README.md#switching-the-game-over).

1. **Play in the simulator.** Add the package with memory ports, the play loop, delivery and a first
   sign-in. Add a second simulator world, which signs in, opens and closes a tab, starts and leaves
   a fight, passes time, cuts the connection, settles and reads. Its other calls throw until step 3.
   It needs the server to [take play](./delivery.md#build-steps) and
   [pay for it](./proving.md#build-steps). When the server ends a history, save the mark and stop.
2. **Run in a browser.** Add the browser's adapters, and test them in Playwright on a test page that
   no player can open.
3. **Lose nothing.** Add ended histories, notices, takeover, sign-out, restarts and the simulator's
   other calls, with the cases above.
4. **Open with no connection.** Add the service worker and its page, on the same test page. Test on
   real phones.

## Decisions

- **The game opens and plays with no connection from the first version that goes live.**
- **The same choices pay the same, watched or not,** so live play and time away share one loop.

## Designer's calls and assumptions

- **A start waits out its cost.** Turned down: taking it from the day's bank, which would stop a
  player who plays without a break after some days.
- **Room for a start counts the time that will pass during it.** Turned down: room for the longest
  stage up front, which would keep a new account waiting half an hour.
- **Assumes** the web app can serve its game page with no player's data. Check it first in step 4.
  If it can't, build a small page for offline use alone.

## Accepted risks

- **A device with no connection plays on after its avatar was deleted, rejected or taken over.** It
  can't know. At its next contact it says what was lost.
- **Two tabs from different builds:** the second waits for the first to close, as today, and says
  so.
- **A notice can show twice,** when the answer to `confirmTold` is lost.

## Builder decides

- The growing wait between requests, how often a frame is sent, how a long catch-up is cut into
  slices so that taps get in between, and all wording.
- Which of today's writer election, storage and session code moves over unchanged.

## Out of scope

- Adapters for phone and desktop apps, and which wrapper they use.
- Plans that change gear or pause between stages. They add fields to `Plan`.
- Gear and offline Self-Found loot, which bring the loot key and `accept` entries to the device.
