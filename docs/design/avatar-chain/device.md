# The device's half

One worker on the device plays the avatar, saves each entry and step before it counts, and sends
them to the game. It is one package, `modules/device`, which takes the place of
`@vers/idle-client`'s worker and outbox. It reaches its platform only through ports, so the same
code runs in a browser, in a phone or desktop app, and in the play simulator. It also runs unchanged
in the completely offline game, where the `game` service is a second worker beside it.
`DeliverReply`, `News`, `Plan`, `LostPlay` and the calls to the game are in
[Send play to the server](./delivery.md#contracts), and the storage port is in
[What the device saves](./device-store.md).

## Shape

```mermaid
flowchart LR
  T["tap"] --> W["one queue for each avatar"]
  L["play loop, by the plan"] --> W
  W -->|"asks"| R["rules file"]
  W -->|"link and new state, in one write"| S[("PlayStore")]
  S -->|"unsent links"| D["delivery loop"]
  D <--> G["game: a service, or a worker offline"]
  D -->|"replies"| W
  S --> V["screens"]
```

## Contracts

### Playing

```ts
// modules/device

const device = createDevice(ports);
await device.run(signal); // plays and sends until the signal. It returns when nobody is signed in, and
//   the platform's adapter calls it again after a sign-in

await device.chooseAvatar(avatarID); // → { kind: 'chosen' } | { kind: 'refused', reason }
// leavesStageID is the open stage that the player's screen showed, such as '0_0:0:0', or null.
await device.startStage({ run: { kind: 'start', activityID, nodeID }, leavesStageID: null });
// → { kind: 'written' } | { kind: 'refused', reason } | { kind: 'stopped', reason: 'cannot-save' }
await device.leaveStage({ stageID }); // the same answers. The device works out the time and last step
await device.setAfterDefeat('retry');
await device.dismissNotice(noticeID); // a screen has shown it
device.readStatus(); // → DeviceStatus, for a page that has just opened

await device.sendAll(); // → { kind: 'sent' } once the game has every link saved before the call, or { kind: 'no-answer' }
await device.finishForUpdate(); // → { kind: 'finished' }: nothing is open, and the game has settled all of it

await device.signIn(); // the page calls it after every login. → { kind: 'signed-in' | 'later-sign-in-won' } | { kind: 'stopped', reason }
await device.signOut({ unsentFights: 2 }); // the number that the player was shown and agreed to lose
// → { kind: 'signed-out' | 'signed-in-since' | 'no-answer' } | { kind: 'more-unsent', unsent: LostPlay }

type DeviceRefusal =
  | RefusalReason // from the rules
  | 'another-avatar-is-playing'
  | 'another-fight-is-open' // leavesStageID isn't the open stage
  | 'needs-connection' // no version, or no such avatar, is saved here
  | 'no-avatar-chosen'
  | 'no-time-left' // never offline
  | 'other-tab-plays' // another build's worker holds the lock
  | 'signed-out'
  | 'update-needed' // every version that takes entries needs a newer app, or one waits to open
  | 'waiting-for-server'; // the history has ended, or a sign-out waits for its answer

// what a screen shows that the store can't tell it
interface DeviceStatus {
  readonly mustSignIn: boolean; // the session is gone. Play goes on until its time runs out
  readonly doing:
    | { readonly kind: 'idle' | 'other-tab-plays' | 'playing' | 'signed-out' }
    | { readonly kind: 'fight-starts'; readonly atMs: number } // the wait that a start costs
    // plays time away. Wall-clock times: where it began, where play is, and where it ends for now
    | {
        readonly kind: 'catching-up';
        readonly fromMs: number;
        readonly atMs: number;
        readonly toMs: number;
      }
    | { readonly kind: 'stopped'; readonly reason: DeviceRefusal | 'cannot-save' | 'step-differs' };
}
```

### What a page gets

```ts
// adapters/device-browser. The device runs in the worker, and a page reaches it over a message port

startDeviceWorker(); // the worker's only line
const { device, store, feed } = connectDevice();
// device has every call above but run. store has PlayStore's reads alone, on the page's own connection.
// feed.subscribe({ onChange, onFrame, onStatus }) gives back a function that stops it
```

### The ports

```ts
// modules/device owns them. Adapters: adapters/device-browser, and memory ones for the simulator

interface PlayPorts {
  readonly app: AppUpdater;
  readonly clock: Clock; // from @zgeoff/std. now() is wall time
  readonly faults: FaultReporter;
  readonly game: GameClient;
  readonly rulesFiles: RulesFiles; // in Versions and the rules file
  readonly screens: ScreenFeed;
  readonly session: SessionSource;
  readonly store: PlayStore; // in What the device saves
  readonly wakes: WakeSource;
  readonly writer: WriterLock;
}

// GameClient has every call of the game's contract, sent with the session and APP_NUMBER. Each answers this
type GameAnswer<Value> =
  | { readonly kind: 'answered'; readonly value: Value }
  | { readonly kind: 'no-answer' } // none in 15 seconds, or the server is busy or down
  | { readonly kind: 'app-outdated' }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'session-expired' }; // or a newer sign-in replaced it, or a restore deleted it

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
| `PlayStore`     | IndexedDB, through `runAtomicWrites`. The page asks for lasting storage at a player's first start, because a worker can't            |
| `WriterLock`    | Today's Web Locks election, around a shared worker or one tab's worker                                                               |
| `SessionSource` | IndexedDB. The page writes the account's ID from the signed-in user that the server gave it, and clears it after a finished sign-out |
| `GameClient`    | `fetch` to the web service, which passes it on to the game, with [the player's token](./service-calls.md#checking-the-caller)        |
| `WakeSource`    | `visibilitychange` and `online`, sent on by the page                                                                                 |
| `ScreenFeed`    | `BroadcastChannel`                                                                                                                   |
| `FaultReporter` | Today's report of a worker's fault                                                                                                   |
| `AppUpdater`    | The service worker, then a reload                                                                                                    |

Completely offline, two of these adapters differ, and both are in
[`link-worker`](./walls.md#play-both-versions). `SessionSource` gives the one account made with the
save, and `GameClient` sends each call over a `MessagePort` to the game's worker. That account never
signs out. No other code in the device knows which version it runs in.

## Time by example

An activity costs 5 seconds to start, and its longest stage is 30 minutes. The account has a limit
of 24 hours. The device works with three numbers from
[the account's row](./device-store.md#contracts): the time left at the last reply, when that reply
came, and the play not delivered yet.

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
- A write that answers `moved` is worked out again from the new state. When the clock went back, the
  device calls `writeClock` first.
- Nothing is shown as done, sent or built on until it is saved.
- When a save fails, the device reports it, stops at the last saved link and says why. The next
  start tries again.

**Playing:**

- One loop plays live, offline and time away. It plays the open stage up to now, saves each step as
  it comes, closes the stage, and then starts what the plan repeats.
- A start sets the plan to repeat its run. Leaving a stage sets it to repeat nothing. The plan and
  the link are one write. An avatar's first plan stops after a defeat, and each later one keeps the
  player's choice. A defeat that stops the plan sets it to repeat nothing.
- When the player starts a fight over an open one, the device closes the open one first, as a leave.
  The player is then paid for the waves they cleared. The new fight begins from the time of that
  close, its build includes the XP that the close pays, and the close's time counts as used. Both
  entries and the plan are one write. When the rules refuse the start, neither is written, and the
  open fight goes on.
- When the device can't write that close, the start alone lands over the open stage. This happens
  when the open stage's file isn't here, or a saved step differs. `playedUntilMs` then moves up to
  now before the start's cost, and the old fight pays nothing.
- One avatar plays at a time on an account. The device refuses to choose another while one has an
  open stage or a plan to repeat. Choosing an avatar that isn't saved here opens it.
- `playedUntilMs` goes up by each entry's `playedMs`, and play never passes the clock. A start's
  cost is therefore a wait before its fight begins. A tap with nothing playing starts from now.
- The account covers `timeLeftMs` plus the time since `repliedAtMs`, and 24 hours at most. When
  `timeLeftMs` is null it covers any time, so a start is never refused for it and play makes up all
  of the time away. A loop that wakes late moves `playedUntilMs` up to now, minus the covered time
  that isn't used yet. The used time is `undeliveredMs` plus the open stage's time so far.
- A start needs its cost and `maximumMs` to fit in what the account covers by that stage's latest
  end, beside `undeliveredMs`. A stage already open can always end.
- When the clock reads earlier than `clockSeenMs`, every saved time
  [moves back with it](./device-store.md#which-write-owns-which-field). When it jumps forward, the
  play it allows waits on the device until the time has passed.
- After a restart, the loop plays the open stage from its start and compares each saved step. A step
  that differs is a bug in vers. The device reports it, stops and tells the player, who can start
  another fight.
- On a device that has just opened the avatar, `playedUntilMs` is now. With an open stage or a plan,
  it is `sinceLastLinkMs` earlier. With an open stage, it is earlier again by the last stored step's
  `atMs`, because it marks where the fight began.

**A long time away:**

- While play is over a minute behind the clock, `doing` is `catching-up`. The screen shows how far
  play has come, how much is left and what the avatar earned since `fromMs`. Every other screen
  works.
- Online, a catch-up covers 24 hours at most. Completely offline it has no limit, and may be months.
- The player can leave at any moment. `playedUntilMs` and the open stage are saved, so the next
  opening goes on from there, and adds the time since. Closing the game loses no finished fight.
- A tap takes its turn between two slices of play. Another fight starts at the time that play has
  reached, and its plan plays the rest. When the player stops instead, the time that is left isn't
  played, and the screen says so before they do.
- In a catch-up, one write may hold the links of several stages, 500 at most, because the screen
  shows nothing until it is saved.
- Completely offline, the game's worker settles behind the device. Entries not yet settled when the
  game closes are settled at the next opening.

**Versions and nodes:**

- The device prepares the newest version when a reply names it, and uses it once its file and
  content are saved. It skips one whose `lowestAppNumber` is above `APP_NUMBER`. An app too old for
  the live version plays on under the last one it can load until that one's days run out. Every
  start then answers `update-needed`, and the screen says to update.
- After it opens an avatar and after each settlement, it asks to reveal every node that
  `isNodeRevealed` allows from the origin and the settled clears, and saves them.
- An open stage keeps its version's row, file and content until it closes, on a new device too.
- A day before a version with unsent play runs out, the screen warns the player. The device works
  out the time from `goodForMs` and `newsAtMs`.

**Before an offline download or update:**

- The offline app calls `sendAll` before it reads [the save's files](./sqlite.md#the-offline-save),
  so the download holds every link saved until then, an open fight included. Play goes on meanwhile.
  When the save is loaded, the avatar goes on from its last link, and the time since counts as away.
- After `finishForUpdate`, the open stage plays to its end by the clock, and no other starts. A tap
  gets `update-needed`. The plan stays saved, so the newer app goes on with it.

**Loot:**

- The device keeps no loot, and never says what dropped. A screen reads
  [the rewards and the ledger](./delivery.md#what-the-device-reads) again when a reply moves
  `settledID`.
- While a finished fight isn't settled, the screen says that its loot waits to be checked, or waits
  for a connection when there is none. Offline, the fight settles a moment after it ends.

**Sending:**

- The account has one `deliver` or `openAvatar` on its way at a time, so answers about its time
  never cross. Play never waits for one. After `no-answer`, the same links go again after a growing
  wait, and the server skips those it holds.
- The device keeps what it sent for 3 days, so a restored server can ask for it again.
- After `landed`, it sends the next links at once, or asks again when `askAgainMs` says.
- After `resend`, it goes on from the server's last link when it has the links after it.
- After `history-unknown`, it signs in again.
- After `app-outdated`, it asks for an update. It drops no play then, or after any `wait`.

**When play is lost:**

- **The device removes unsent play only when a sign-out finished, or when the server's own answer
  refused that play or ended its history.** Those answers are `never`, `history-ended`, a `resend`
  that it can't meet, and a sign-in that gives the avatar another history.
- An expired or replaced session, `not-found` and a missing answer remove nothing. The device keeps
  the play, and asks for a sign-in when the session is gone.
- When an answer ends a history, the device marks the avatar, opens it at once and saves the
  server's state. The fight on screen may run on, unpaid and unsaved, until it ends or the player
  starts another. A lost connection or a restart leaves the mark in place.
- After `avatar-deleted`, `taken-over`, or `not-your-device` for a marked avatar, it removes that
  avatar. `not-your-device` removes no other. The device sends every other avatar's next request at
  once, and each answer decides for its own avatar. When none is left, it removes the account and
  stops.
- The notice is saved in the write that drops the play, and stays until a screen has shown it. It
  counts the unsent entries that the server didn't store.
- A late reply names its history, and changes nothing when the avatar has another.

**Signing in and out:**

- Signing in gets a number, takes the device with every saved history, opens each avatar saved here,
  and saves it all in one write. A device with a session and no saved account signs in before it
  plays.
- An avatar that keeps its history keeps its play, and sends again from the server's last link. When
  it's marked, or lacks the links after that one, the sign-in saves the server's state and a notice,
  as for a new history. An avatar that is `not-found` counts all its play as unsent.
- An open fight whose start isn't delivered counts as unsent play in every warning and notice.
- Signing out waits its turn on every avatar. When more fights are unsent than the player was shown,
  it answers `more-unsent`, and the screen asks again. Otherwise it sets the mark and calls
  `leaveDevice`. The web session ends after that. When only ending the web session fails, the form
  says so, and the next page load signs the device in again.
- After `left`, the device removes the account. The player agreed to lose what was unsent, so that
  needs no notice. After `not-your-device`, it does the same and tells the player what didn't land.
  When `removeAccount` answers `moved`, a newer sign-in holds the account, so `signOut` answers
  `signed-in-since` and the web session stays.
- After `links-missing`, it signs in again and answers `more-unsent`. With no answer, the player
  tries again, or stays by signing in.
- Each account's play is separate, and another account's sign-in or sign-out never touches it.

**Opening the online game with no connection:**

- A service worker in the web app saves the game's page and scripts as one set for each build, from
  the first page a player loads. A set replaces the old one only when it is whole, and the old one
  stays while a tab uses it. One setting removes the service worker from every browser.
- The saved page holds no player's data. It fills itself from the store.
- Online, the page comes from the server. With no answer in 5 seconds, the saved one opens for the
  account that last signed in here.
- The game says "ready offline" only once the page's set, a version and an avatar are all saved.

**The package:**

- A lint rule refuses a browser global in `modules/device`. Only the web app and the offline app
  import `adapters/device-browser`.

## Tests

Run each on real IndexedDB, and random orders of them in the simulator too.

| Case                                                                                | What must hold                                       |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------- |
| The tab closes after a loss is saved and before it is shown                         | The next tab shows it                                |
| Two tabs press start at once, or a dead tab's tap is sent again                     | One fight starts, and the other tap is refused       |
| A reply that ends the history lands, then the connection drops or the game restarts | Nothing new starts until the server's state is saved |
| That reply lands while a save is under way                                          | The save writes nothing                              |
| A sign-out's answer is lost, and the player stays                                   | No play after the mark is lost                       |
| A sign-out's answer is lost, and the tab closes before the player signs in again    | No play from the history that ended comes back       |
| A sign-out is refused because the player signed in again                            | The device keeps its play                            |
| The tab closes during a sign-in                                                     | All of it is saved, or none                          |
| The tab closes just before or just after a close is saved                           | The fight pays once                                  |
| A late reply arrives for an older history                                           | It changes nothing                                   |

Remove the writer lock and the check of the avatar's point in one mutation test, because each covers
for the other.

**Write these before the code that needs them:**

- The 15-second limit on a request.
- An account with no limit: a month away is played whole, over three openings that each close in the
  middle of it. It ends as one opening would, and no start is refused.
- One script of taps through both `GameClient` adapters: the store ends with the same rows.
- Signing in with several avatars saved, and signing out with the last link that stayed.
- A `resend` and a `history-unknown` that this device can meet, and ones that it can't.
- A start over an open fight: the cleared waves pay, the new fight doesn't race to catch up, and a
  game closed in the middle has both entries or neither.
- A takeover with unsent play: a sign-out, a delivery and the next sign-in each tell the player.
- A session that expires, is replaced or is deleted by a restore: no play goes, and it lands after
  the next sign-in.
- A sign-out's late reply, after another tab signed in and played: it removes nothing.
- A server restored without one avatar's history and with another's: both avatars' play lands.
- A fight that closes between the sign-out warning and its turn: the player is asked again. They are
  also asked again when only a fight that just opened is unsent.
- A download taken just after a fight closes, and one in the middle of a fight, each loaded in
  another browser: neither lacks a link.
- An update that arrives during a fight, with a plan that repeats and the game closed halfway: one
  fight ends, the newer app opens, and it plays the rest of the time.
- A fight taken up on a new device after a step at 10 minutes: it goes on from there, with no wait.
- [The worked example](#time-by-example), a new account's first start, two avatars in turn, and a
  clock that jumps an hour back or forward, while playing and while closed.
- An update that meets an old app with unsent play and a fight open.
- Safari and real phones: the first visit, cleared storage, and a page the system froze.

## Build steps

1. **Play, save and send in the simulator.** Add the package with memory ports, the play loop,
   delivery, reveals and carrying on after a restart. It needs the game to
   [take play](./delivery.md#build-steps) and [pay for it](./proving.md#build-steps). Add
   [the simulator's world and the blast](./verify.md).
2. **Change device and lose nothing.** Add signing in, taking over, signing out, notices with their
   counts, a restored server and the version warning.
3. **Run in a browser.** Add the browser's adapters, and test them in Playwright on a test page that
   no player can open.
4. **Open the online game with no connection.** Add the service worker and its page. Test on real
   phones.

The offline game adds its two adapters after step 1, with the memory store until step 3 gives it the
browser's.

## Decisions

- **The online game opens and plays with no connection.** Its loot waits until the server has
  checked the play.
- **The same choices pay the same, watched or not,** so live play and time away share one loop.

## Designer's calls and assumptions

- **A start waits out its cost.** Taken from the day's limit instead, it would stop a player who
  plays without a break after some days.
- **Room for a start counts the time that will pass during it,** so a new account can start.
- **Assumes** the web app can serve its game page with no player's data. Check it first in step 4.
  If it can't, build a small page for this use alone.

- **Assumes a month away catches up in minutes** on a phone. Nobody has measured it. Measure the
  play and the saves in step 3. If it takes over 10 minutes, settle several closes in one
  transaction.

## Accepted risks

- **A device with no connection plays on after its avatar was deleted, reset or taken over.** It
  can't know. At its next contact it says what was lost.
- **With two tabs from different builds, the second waits for the first to close,** and says so.
- **A browser that refuses lasting storage may delete unsent play.** This reaches an online player
  with no connection, who finds the avatar where the server last had it. The offline game
  [warns the player](./sqlite.md), because its whole save is there.
- **Someone who uses the same browser profile can open the saved avatar,** as on any site that stays
  signed in. Signing out clears it.

## Builder decides

- The growing wait between requests, how often a frame is sent, how a long catch-up is cut into
  slices so that taps get in between, and all wording.

## Out of scope

- Adapters for phone and desktop apps.
- Plans that change gear or pause between stages. They add fields to `Plan`.
- Gear. A worn item reaches the device as a fact from the server, as a revealed node does.
