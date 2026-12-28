# The device's half

One worker on the device plays the avatar, saves each entry and step before it counts, and sends
them to the game. It is one package, `modules/device`, which takes the place of
`@vers/idle-client`'s worker and outbox. It reaches its platform only through ports, so the same
code runs in a browser, in a phone or desktop app, and in [the simulator](./verify.md). It also runs
unchanged in the completely offline game, where the `game` service is a second worker beside it.
`DeliverReply`, `News`, `Plan` and most calls to the game are in
[Send play to the server](./delivery.md#contracts), `LostPlay` is in
[Change device](./change-device.md#contracts), and the storage port is in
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
// the device adds the marks of its last news, which a drop may need.
// leavesStageID is the open stage that the player's screen showed, such as '0_0:0:0', or null.
await device.startStage({
  avatarID,
  run: { kind: 'start', activityID, nodeID },
  leavesStageID: null,
});
// → { kind: 'written' } | { kind: 'refused', reason } | { kind: 'stopped', reason: 'cannot-save' }
await device.leaveStage({ avatarID, stageID }); // the same answers. The device works out the time and last step
await device.setAfterDefeat('retry');
await device.dismissNotice(noticeID); // a screen has shown it
device.readStatus(); // → DeviceStatus, for a page that has just opened

await device.askForNews(); // a page calls it when a feature's call was done. An empty delivery gets the news
await device.sendAll(); // → { kind: 'sent' } once the game has all play through the tap, or { kind: 'no-answer' }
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
  // isCurrent stays false once this sign-in ends, even if the same account signs in again.
  readonly readSession: () => Promise<{
    accountID: string;
    deviceID: string;
    isCurrent: () => boolean;
  } | null>;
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

Now suppose that, on the same Monday, the player closes the game at 14:00 and opens it on Thursday
at 14:00, still with no connection. The account covers 24 hours, and 2 of them wait, so 22 can be
played. The device moves `playedUntilMs` up to 22 hours ago, and plays from there to now. The first
two days aren't played.

Then the player sets the clock back an hour. The device moves `playedUntilMs` and the reply's time
back by the same hour, so play goes on at once.

## Watched, away or closed

A player can be at the screen, away with the game open, or away with the game closed. To the player
these are one thing: their avatar plays on. In the code they are one loop, which plays from where it
stopped up to now.

| The player is              | The loop                                                                                                     |
| -------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Watching                   | Runs as the time passes                                                                                      |
| Away, with the game open   | The same. When the browser slows or freezes a hidden page, or the computer sleeps, it catches up as it wakes |
| Away, with the game closed | Doesn't run. The next opening [plays the time away](#constraints), to the same end                           |

The plan is the same in all three. When a wolf kills the avatar at 2 in the morning and the player
had chosen to continue, the next fight starts then, whether the game was open or not. When they had
chosen to stop, the avatar stands still from then on.

Three things can still differ, and each is settled:

- **The day's limit.** Eight hours fit in it whichever way they pass. Beyond 24 hours, an open
  online game plays on for as long as it can send its play. A closed one makes up the last 24 hours,
  and the screen shows how much time it skipped. Completely offline, catch-up has no time limit.
- **When the pay comes.** An open online game is paid a moment after each fight, and a closed one
  once it is opened. A fight's loot [is rolled from its entry](./formats.md#the-keys), and not from
  the time. The pay is therefore the same, unless the avatar's counts or the live content change
  before then, as when a quest is handed in.
- **A new rules version.** Each start uses the newest one that the device has. An open game gets it
  sooner than a closed one.

## Constraints

**Writing:**

- [Open the store under the writer lock](./device-store.md#opening-saved-play) before playing.
- Each avatar has one queue. A tap, a step, a close, a reply and a sign-out each take a turn in it.
  A start and a choice of avatar take a turn on the account too.
- When a write answers `moved`, the device works it out again from the new state. When the clock
  went back, the device calls `writeClock` first.
- The device shows nothing as done, sends nothing and builds on nothing until it is saved.
- When a save fails, the device reports it, stops at the last saved link and says why. The next
  start tries again.

**Playing:**

- One loop plays live, offline and [time away](#watched-away-or-closed), and nothing in it asks
  which. It plays the open stage up to now, saves each step as it comes, closes the stage, and then
  starts what the plan repeats.
- Pass the ID of the avatar shown when the player tapped start or leave. With no selection, return
  `no-avatar-chosen`. If another avatar is selected, even idle, return `another-avatar-is-playing`.
  For the same avatar with a different open stage, return `another-fight-is-open`. Check the
  selection, writer, sign-in and history again at the save. If the save returns `moved`, retry only
  with the original writer, sign-in and history.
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
  `timeLeftMs` is null, the account covers any time. No start is then refused for lack of time, and
  play makes up all of the time away. A loop that wakes late moves `playedUntilMs` up to now, minus
  the covered time that isn't used yet. The used time is `undeliveredMs` plus the open stage's time
  so far.
- A start is allowed only when its cost, its `maximumMs` and `undeliveredMs` together fit in what
  the account covers by that stage's latest end. A stage already open can always end.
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
  opening resumes the stage and catches up. With durable storage, closing preserves finished fights.
  In the [first offline builds](./README.md#the-build-order), closing preserves only the links the
  game received.
- A tap takes its turn between two slices of play. Another fight starts at the time that play has
  reached, and its plan plays the rest. When the player stops instead, the time that is left isn't
  played, and the screen says so before they do.
- In a catch-up, one write may hold the links of several stages, 500 at most, because the screen
  shows nothing until it is saved.
- Completely offline, the game's worker settles behind the device. Entries not yet settled when the
  game closes are settled at the next opening.

**Versions and nodes:**

- The device prepares the newest version when a reply names it, and uses it once its file and
  content are saved. It skips a version whose `lowestAppNumber` is above `APP_NUMBER`. An app too
  old for the live version plays on under the last version it can load, until that version's days
  run out. Every start then answers `update-needed`, and the screen says to update.
- After the device opens an avatar, and after each settlement, it asks to reveal every node that
  `isNodeRevealed` allows from the origin and the settled clears, and saves them.
- An open stage keeps its version's row, file and content until it closes, on a new device too.
- A day before a version with unsent play runs out, the screen warns the player. The device works
  out the time from `goodForMs` and `newsAtMs`.

**Before an offline download or update:**

- For [a portable download](./offline-game.md#a-portable-download), call `sendAll` on the tap. Read
  the clock once. Through the usual queues, save play due through that time, including a close in
  progress or due during catch-up. Record the last link to send for each avatar. Keep those targets
  fixed as play continues. Return without waiting for any fight still open at the tap to end.
- Set the `sendAll` deadline at invocation, including waits for queues and writes. Return `sent`
  only after the game confirms storage through each target. If the deadline passes or saving or
  delivery can't be confirmed, return `no-answer`, refuse the download and offer Retry. Continue
  ordinary delivery, including retries of the same links.
- Drop the unfinished activity and stop repeats only in the copy. When the player chooses an
  imported avatar, leave it idle until a tap starts play from the current time. Resume saved play on
  normal reopens and online takeovers.
- For [an offline update](./offline-game.md#an-offline-update), call `finishForUpdate` before the
  loop can start a fight, including on restart. Let the open stage finish by the clock. Return
  `update-needed` on a start tap. Keep the plan for the new build.
- Limit the start block and the wait for `finished` to the current `run(signal)`. On abort, clear
  the block and stop waiting immediately. Discard queued update work and let writes in progress
  finish on their normal queues. Await the stopped run before restarting. Use the same queues to
  retry ordinary saves and delivery, and accept starts again. Ignore callbacks from the stopped run
  that could block starts or switch builds.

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

**Losing play, and signing in and out:**

- Remove unsent play only for [a wipe due for this store](./device-store.md#opening-saved-play),
  completed sign-out, or a server reply that refuses the play or ends its history. Follow
  [Change device](./change-device.md#constraints) for each reply, `signIn` and `signOut`.
- A device with a session and no saved account signs in before it plays.
- The device takes a player token only for the account that it plays. When another account has
  signed in through another tab, it drops [that token](./accounts.md#the-player-token), and acts as
  it does with no session.

**Opening the online game with no connection:**

- A service worker in the web app saves the game's page and scripts as one set for each build, from
  the first page a player loads. A new set replaces the old one only when the new set is whole, and
  the old one stays while a tab uses it. One setting removes the service worker from every browser.
- The saved page holds no player's data. It fills itself from the store.
- Online, the page comes from the server. With no answer in 5 seconds, the saved one opens for the
  account that last signed in here.
- The game says "ready offline" only once the page's set, a version and an avatar are all saved.
- Follow [the page's rules](./offline-game.md#the-online-game-in-flight-mode) for a late response,
  tabs on different builds and removing the worker.

**The package:**

- A lint rule refuses a browser global in `modules/device`. Only the web app and the offline app
  import `adapters/device-browser`.

## Tests

Run each on real IndexedDB, and random orders of them in the simulator too.

| Case                                                            | What must hold                                 |
| --------------------------------------------------------------- | ---------------------------------------------- |
| Two tabs press start at once, or a dead tab's tap is sent again | One fight starts, and the other tap is refused |
| The tab closes just before or just after a close is saved       | The fight pays once                            |

Remove the writer lock and the check of the avatar's point in one mutation test, because each covers
for the other.

**Write these before the code that needs them:**

- Run [the store's restart tests](./device-store.md#tests) across a wipe and a conversion.
- **Eight hours in each of the three ways.** One avatar, with the same first tap, start time, rules
  version and IDs, the ledger's included, plays for 8 hours: watched; with a loop that wakes once a
  minute and freezes for an hour in the middle; and with the game closed in the middle of the first
  fight and opened at the end. Use a build that loses some fights, once with `retry` and once with
  `stop`. Every entry, step and record is the same but for `deviceAtMs`, and so is all that the
  ledger holds once it is paid. Run it with both `GameClient` adapters, on the browser's store, with
  a link unsent as the game closes. No quest is handed in and no content published meanwhile.
- A mark that arrives while a fight runs: the next start names it, and so does every start with no
  connection after that.
- The 15-second limit on a request.
- An account with no limit: a month away is played whole, over three openings that each close in the
  middle of it. It ends as one opening would, and no start is refused.
- One script of taps through both `GameClient` adapters: the store ends with the same rows.
- A `resend` and a `history-unknown` that this device can meet, and ones that it can't.
- A start over an open fight: the cleared waves pay, the new fight doesn't race to catch up, and a
  game closed in the middle has both entries or neither.
- A server restored without one avatar's history and with another's: both avatars' play lands.
- Download just after a close and during the next fight. Advance the clock before loading each copy
  in another browser. Check that the copy has the completed reward once and stays idle until a tap.
  Check that the original device keeps playing, including after reopening.
- Delay a close write past the tap. Check that `sendAll` waits for delivery before returning `sent`.
  Lose the delivery reply after storage. Expect `no-answer`, no file and
  [one reward on retry](./offline-game.md#portable-save-tests).
- An update that arrives during a fight, with a plan that repeats and the game closed halfway: one
  fight ends, the newer app opens, and it plays the rest of the time.
- A fight taken up on a new device after a step at 10 minutes: it goes on from there, with no wait.
- [The worked example](#time-by-example), a new account's first start, two avatars in turn, and a
  clock that jumps an hour back or forward, while playing and while closed.
- An update that meets an old app with unsent play and a fight open.
- Safari and real phones: the first visit, cleared storage, and a page the system froze.

### Attaching the first device

In 8, implement [sign-in numbers and first attachment](./change-device.md#contracts) for a fresh
account on one device. In 8a, `signIn` calls `createSignInNumber` then `takeDevice` with empty
histories on first use. Retry the same attachment with the same number. Refuse competing devices
until step 13. In step 21, test first attachment with real accounts independently of step 13.

- In 8a the harness retains the memory store. Stop the device loop, release the writer and recreate
  the device on that store. Test persistence across browser reloads in step 16.
- Scope the page adapter's subscriptions and pending reads to the account, avatar, history, open
  stage and a fresh local generation on every switch or rerun. Serialize updates on the writer's
  port. Discard frames and replies from earlier generations, even after switching back to the same
  avatar. Reconnect and reread status before showing frames. Keep these identifiers local to the
  adapter.

## Build steps

1. **Play, save and send in the simulator.** Add the package with memory ports, the first sign-in,
   the play loop, delivery, reveals, `sendAll`, `finishForUpdate` and carrying on after a restart.
   It needs the game to [take play](./delivery.md#build-steps) and
   [pay for it](./proving.md#build-steps). Add [the simulator's world](./verify.md#build-steps). In
   step 8a connect the memory ports to [the browser journey](./web-app.md#build-steps) with a
   disposable identity.
2. **[Switch devices online](./change-device.md#build-steps).** Add switching and the version
   warning in step 13 after 8a, 9 and 12. In step 15 use the real device in the
   [restore simulator](./tests.md#restore-an-online-world-in-step-15). Sign in again, reconcile
   histories, resend retained links and save loss notices. Reuse that path for production backups
   and the on-disk drill in step 23 after 13, 15 and 21.
3. **Run in a browser.** In step 16 alongside 9, run the worker and IndexedDB adapter with the
   shared screens in isolated Playwright tests. Compare eight hours watched, away and closed.
   Exclude crash controls from public builds.
4. **Open the online game with no connection.** Add the service worker and its page. Test on real
   phones.

After step 1, add the offline game's two adapters. In step 9, use
[the shared takeover for Load](./change-device.md#build-steps). Keep unsent play in memory until the
browser store is available in step 3.

## Decisions

- **The online game opens and plays with no connection.** Its loot waits until the server has
  checked the play.
- **The same choices pay the same, watched or not,** so live play and time away share one loop.
- **The choice to continue after a defeat holds with the game closed too.**

## Designer's calls and assumptions

- **A start waits out its cost.** If the cost came out of the day's limit instead, a player who
  plays without a break would be stopped after some days.
- **Room for a start counts the time that will pass during it,** so a new account can start.
- **Assumes** the web app can serve its game page with no player's data. Check it first in step 4.
  If it can't, build a small page for this use alone.
- **Assumes a month away catches up in minutes** on a phone. Nobody has measured it. Measure the
  play and the saves in step 3. If it takes over 10 minutes, settle several closes in one
  transaction.

## Accepted risks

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
