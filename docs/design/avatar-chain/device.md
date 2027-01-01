# The device's half

One worker on the device plays the avatar, saves each entry and step before it counts, and sends
them to the game. It is one package, `modules/device`. It reaches its platform only through ports,
so the same code runs in a browser's worker, in the desktop app's Bun program and in
[the simulator](./verify.md). It also runs unchanged in a completely offline game, where the game is
a second worker beside it. `DeliverReply`, `News`, `Plan` and most calls to the game are in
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
await device.setAtBreak('wait'); // between the stages of a run
await device.startStage({ avatarID, run: { kind: 'next' }, leavesStageID: null }); // goes on with it
await device.endRun({ avatarID }); // or gives it up
await device.dismissNotice(noticeID); // a screen has shown it
device.readStatus(); // → DeviceStatus, the first item that a screen's watch gets

await device.askForNews(); // a screen calls it when a feature's call was done. An empty delivery gets the news
await device.sendAll(); // → { kind: 'sent' } once the game has all play through the tap, or { kind: 'no-answer' }

await device.signIn(); // the screens' side calls it after every login. → { kind: 'signed-in' | 'later-sign-in-won' } | { kind: 'stopped', reason }
await device.signOut({ accountID, unsentFights: 2 }); // what the player was shown and agreed to lose, from readUnsent
// → { kind: 'signed-out' | 'signed-in-since' | 'no-answer' } | { kind: 'more-unsent', unsent: LostPlay }

// libs/device-contract holds the schemas of the two types below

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
  readonly mustUpdate: boolean; // the server or the save needs a newer app than this one
  readonly isOffline: boolean; // the last call to the game got no answer
  // play goes on at least until then with no delivery, to within the time that a start costs.
  // Null with no run to go on with, or with no limit
  readonly playsUntilMs: number | null;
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

### The interface

The screens reach the device only through this contract. Everything that crosses is plain data in a
message, so the two sides can be a page and a worker, or a web view and another program.

```ts
// libs/device-contract, an oRPC contract. The device's side answers it in every app

for await (const item of await device.watch({ avatarID })) show(item);
// { kind: 'status', status }    the current one comes first, and the only kind when avatarID is null
// { kind: 'changed' }           read the saved rows again
// { kind: 'frame', stageID, activityID, frame, end, cause, closeID,
//   hits: [{ by: 'avatar-0', to: 'group-0-enemy-2', effect: null, lostMilli: 12_000 }] }
//                               end is 'won' or 'defeated' in the last frame of a fight that was played out,
//                               and 'running' in every other, such as the last of a fight that the player left.
//                               cause is null but for a defeat: 'death', or the 'time-limit' or 'event-limit'
//                               that stopped a fight that ran too long.
//                               closeID is the entry that closed the fight, and null while it goes on.
//                               hits has each loss of life since the last frame, for the numbers on screen.
//                               effect is the ID of the effect that took it, and null for the hit of a skill
// { kind: 'fight-started', openID, nodeID }   the player started a fight. openID is the entry that opened it
// { kind: 'fight-won', openID }               a fight was won, at most a minute ago

await device.listAvatars(); // → [{ avatarID, name, way, level }], from the save, and so are the next five.
//                               level is null, readMap is empty and build is null until a rules file is saved
await device.readAvatar({ avatarID }); // → SavedAvatar without news and records, and its build, or null.
//                               summary.levelUps counts the levels that each unseen time away gained. It leaves
//                               out one whose first or last fight isn't saved here any more
await device.readMap({ avatarID });
// → [{ nodeID, node, isCleared, canStart }], each node that the avatar has revealed. The device works it out
await device.readContent({ avatarID });
// → { contentVersion, activities: [{ activityID, title }], titles: [{ kind: 'enemy', name: 'wolf', title: 'Wolf' }],
//   stats, effects: [{ effectID, title, kind }], skills, slots },
//   from the version of the open fight, or the newest saved here. activities is always from the newest, which
//   also adds the titles, stats and effects that the open fight's version lacks. null until one is saved. The
//   other kinds of title are 'rarity', 'base', 'affix' and 'counted'. An effect is a 'buff' or a 'debuff'
await device.readNotices(); // → ReadonlyArray<PlayNotice>
await device.readUnsent(); // → { accountID, ...LostPlay }, for the sign-out warning. accountID is null when signed out

await device.setVisible({ visible: true }); // the page came to the front or left it, or it is closing
```

| Calls                                                                                | What they answer          |
| ------------------------------------------------------------------------------------ | ------------------------- |
| `chooseAvatar`, `startStage`, `leaveStage`, `endRun`, `setAfterDefeat`, `setAtBreak` | As in [Playing](#playing) |
| `signIn`, `signOut`, `sendAll`, `askForNews`                                         | The same                  |
| `acknowledgeCloses`, `dismissNotice`                                                 | Saved, or why not         |

- A frame may be dropped, and its hit numbers go with it. The next one still has the right life. An
  answer is never dropped. The device keeps only the newest frame of a stage that a watch hasn't
  taken yet.
- A hidden page gets no frames. A frame's hits are at most a second older than the frame, so a
  catch-up shows no storm of numbers.
- One page alone gets each `fight-started` and `fight-won`, because each makes one product event. It
  is a page on screen when there is one. A repeat sends no `fight-started`, and a win over a minute
  old sends no `fight-won`, because a catch-up would send hundreds at once.
- The last frame of a fight that has just ended, with the killing blow, comes once its close is
  saved.
- A page ends a watch with the signal that it passed. A frame names its stage, so a page drops a
  frame of any other stage. A new stage in the same history needs no new watch.
- `signOut` answers `signed-in-since` when another account is signed in by then, and drops nothing.
- Every page on one worker may read, watch and send taps, and [the queue](#constraints) puts the
  taps in order. A page of another build has a worker of its own. That worker reads the save, and
  answers `other-tab-plays` to each tap until the first one's pages close.
- The game is visible while any of its pages is. A page whose port closed counts as hidden.
- When the port closes, each open call answers `no-answer`. The page connects again, reads, and
  never sends a tap a second time by itself.
- The start file on the device's side calls `run`, and stops it. A screen never does.
- `readRecords` and `readFacts` stay on the device's side, because they answer with functions.
- The same port carries the screens' own calls to the game, the features and accounts, in the
  `server` part of the contract. The device's side adds the player's token and sends them on, or
  hands them to [the local game](./offline-game.md). Each answers a [`GameAnswer`](#the-ports), and
  its 15 seconds include getting a token. A screen holds no token, and can't tell which it reached.
  It names the account that it shows, and the call answers `session-expired` when the session has
  become another account's.

### The ports

```ts
// modules/device owns them. Adapters: device-browser, device-desktop, device-http for GameClient, and
// memory ones for the simulator

interface PlayPorts {
  readonly clock: Clock; // from @zgeoff/std. now() is wall time
  readonly faults: FaultReporter;
  // each call goes out with this account's token, or not at all: another tab can change the session
  readonly openGame: (accountID: string) => GameClient;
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
  // may wake again. onWait runs once when another holder has it. The device then shows
  // 'other-tab-plays' until its turn comes
  readonly runAsWriter: (
    signal: AbortSignal,
    run: () => Promise<void>,
    onWait: () => void,
  ) => Promise<void>;
  // runs it only when nobody holds the lock, and tells whether it did
  readonly runIfFree: (run: () => Promise<void>) => Promise<boolean>;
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
  readonly publishFrame: (avatarID: string, shown: ShownStage) => void; // { stageID, frame, end, hits }
  readonly publishFight: (avatarID: string, news: FightNews) => void; // to one page alone
  readonly publishStatus: (status: DeviceStatus) => void;
}

interface FaultReporter {
  readonly recordFault: (fault: DeviceFault) => void; // reports it, and counts it by kind
}

type DeviceFault =
  | { readonly kind: 'cannot-save'; readonly cause: unknown }
  | { readonly kind: 'step-differs'; readonly openEntryID: string; readonly version: number };
```

| Port            | In a browser                                                                                         | In the desktop's Bun program                         |
| --------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `PlayStore`     | IndexedDB, through `runAtomicWrites`                                                                 | `play.db`, through `sqlite-bun`                      |
| `WriterLock`    | The original Web Locks election, around a shared worker or one tab's worker                          | One running program, and a lock on the save's folder |
| `SessionSource` | IndexedDB. The page writes the account's ID after a login, and clears it after a sign-out            | The system's keychain                                |
| `GameClient`    | `device-http`, which calls the web service with [the player's token](./accounts.md#the-player-token) | The same                                             |
| `RulesFiles`    | Read from the game, checked by hash and saved in IndexedDB                                           | The same, saved on disk                              |
| `WakeSource`    | `setVisible`, and the browser's `online` event                                                       | `setVisible`                                         |
| `ScreenFeed`    | [The interface](#the-interface)                                                                      | The same                                             |
| `FaultReporter` | The original report of a worker's fault                                                              | The same report, from Bun                            |

Completely offline, `SessionSource` gives the one account made with the save, and `GameClient` sends
each call to the local game's worker. Both come from [`modules/local-game`](./offline-game.md). That
account never signs out. No other code in the device knows how the avatar plays.

## Time by example

Suppose that an activity costs 5 seconds to start, and that its longest stage is 30 minutes. The
account has a limit of 24 hours. The device works with three numbers from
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
  account avatar plays on for as long as it can send its play. A closed one makes up the last 24
  hours, and the screen shows how much time it skipped. Completely offline, catch-up has no time
  limit.
- **When the pay comes.** An open game is paid a moment after each fight, and a closed one once it
  is opened. A fight's loot [is rolled from its entry](./formats.md#the-keys), and not from the
  time. The pay is therefore the same, unless the avatar's counts or the live content change before
  then, as when a quest is handed in.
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
  the link are one write. Between two fights no stage is open, so a leave writes the plan alone.
  When the leave names a stage on another node, return `another-fight-is-open`. An avatar's first
  plan stops after a defeat, and each later one keeps the player's choice. A defeat that stops the
  plan sets it to repeat nothing, and so does new content without the activity that it repeats.
- When the player starts a fight over an open one, the device closes the open one first, as a leave.
  The player is then paid for every kill so far. The new fight begins from the time of that close,
  its build includes the XP that the close pays, and the close's time counts as used. Both entries
  and the plan are one write. When the rules refuse the start, neither is written, and the open
  fight goes on.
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
- When the account's time runs out, `doing` is `stopped` with `no-time-left`. When an open fight or
  the repeat can't go on for another reason, such as `needs-connection`, `doing` is `stopped` with
  that reason. Play goes on by itself once the reason is gone, except after `cannot-save` and
  `step-differs`.
- The player can leave at any moment. `playedUntilMs` and the open stage are saved, so the next
  opening resumes the stage and catches up. Finished fights are already saved.
- A fight that the player picks starts once play has caught up. Going to another screen or picking
  another node first cancels it.
- Ending the run takes its turn between two slices of play. The time that is left isn't played, and
  the screen says so before the player ends it.
- In a catch-up, one write may hold the links of several stages, 500 at most, because the screen
  shows nothing until it is saved.
- Completely offline, the game's worker settles behind the device. Entries not yet settled when the
  game closes are settled at the next opening.

**Versions and nodes:**

- The device prepares the newest version when a reply names it, and uses it once its file and
  content are saved. It skips a version whose `lowestAppNumber` is above `APP_NUMBER`. An app too
  old for the live version plays on under the last version it can load, until that version's days
  run out. Every start then answers `update-needed`, and the screen says to update. Once the device
  holds a version it can play under, the repeat goes on by itself.
- After the device opens an avatar, and after each settlement, it asks to reveal every node that
  `isNodeRevealed` allows from the origin and the settled clears, and saves them.
- An open stage keeps its version's row, file and content until it closes, on a new device too.

**Before a download:**

- For [a download](./offline-game.md#download-and-load), call `sendAll` on the tap. Read the clock
  once. Through the usual queues, save play due through that time, including a close in progress or
  due during catch-up. When the day's limit stops that play and a delivery then makes room for more,
  read the clock again, and save and send the play due through the new time. Record the last link to
  send for each avatar. Keep those targets fixed as play continues. Return without waiting for any
  fight still open at the tap to end.
- Set the `sendAll` deadline at invocation, including waits for queues and writes. Return `sent`
  only after the game confirms storage through each target. If the deadline passes or saving or
  delivery can't be confirmed, return `no-answer`, refuse the download and offer Retry. Continue
  ordinary delivery, including retries of the same links.
- Drop the unfinished activity and stop repeats only in the copy. When the player chooses an
  imported avatar, leave it idle until a tap starts play from the current time. Resume saved play on
  normal reopens and online takeovers.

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
- A device with a session and no saved account signs in before it plays. It tries again while no
  answer comes.
- The device takes a player token only for the account that it plays. When another account has
  signed in through another tab, it drops that token, and acts as it does with no session.

**Opening the game with no connection:**

- The game's page holds no player's data. It fills itself from the store.
- See [how to save the page and its scripts](./web-app.md#updates) and
  [when to show "ready offline"](./web-app.md#downloads-and-ready-offline).

**The package:**

- A type check with no browser types covers `modules/device`. Only an app's start file for the
  device's side imports the device or its adapters.

## Tests

Run each on every `PlayStore`, and random orders of them in the simulator too.

| Case                                                            | What must hold                                 |
| --------------------------------------------------------------- | ---------------------------------------------- |
| Two tabs press start at once, or a dead tab's tap is sent again | One fight starts, and the other tap is refused |
| The tab closes just before or just after a close is saved       | The fight pays once                            |

Remove the writer lock and the check of the avatar's point in one mutation test, because each covers
for the other.

**Write these before the code that needs them:**

- Run [the store's restart tests](./device-store.md#tests) across a wipe.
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
- A start over an open fight: every kill pays, the new fight doesn't race to catch up, and a game
  closed in the middle has both entries or neither.
- A server restored without one avatar's history and with another's: both avatars' play lands.
- Download just after a close and during the next fight. Advance the clock before loading each copy
  in another browser. Check that the copy has the completed reward once and stays idle until a tap.
  Check that the original device keeps playing, including after reopening.
- Delay a close write past the tap. Check that `sendAll` waits for delivery before returning `sent`.
  Lose the delivery reply after storage. Expect `no-answer`, no file and one reward on retry.
- [An update that arrives during a fight](./web-app.md#tests).
- A fight taken up on a new device after a step at 10 minutes: it goes on from there, with no wait.
- [The worked example](#time-by-example), a new account's first start, two avatars in turn, and a
  clock that jumps an hour back or forward, while playing and while closed.
- An update that meets an old app with unsent play and a fight open.

### A changed avatar or a reload

Each screen's watch belongs to one account, avatar and history. When any of them changes, or the
page reloads, start a new watch and read the status before you show a frame. Discard frames and
replies of the earlier one, even after switching back to the same avatar.

## Decisions

- **An account avatar opens and plays with no connection.** Its loot waits until the server has
  checked the play.
- **The same choices pay the same, watched or not,** so live play and time away share one loop.
- **The choice to continue after a defeat holds with the game closed too.**

## Designer's calls and assumptions

- **A start waits out its cost.** If the cost came out of the day's limit instead, a player who
  plays without a break would be stopped after some days.
- **Room for a start counts the time that will pass during it,** so a new account can start.
- **Assumes a month away catches up in minutes** on a phone. Nobody has measured it. Measure the
  play and the saves. If it takes over 10 minutes, settle several closes in one transaction.

## Accepted risks

- **With two tabs from different builds, the second waits for the first to close,** and says so.
- **A browser that refuses lasting storage may delete unsent play.** This reaches an online player
  with no connection, who finds the avatar where the server last had it. A completely offline game
  [warns the player](./offline-game.md#download-and-load), because its whole save is there.
- **Someone who uses the same browser profile can open the saved avatar,** as on any site that stays
  signed in. Signing out clears it.

## Builder decides

- The growing wait between requests, how often a frame is sent, how a long catch-up is cut into
  slices so that taps get in between, and all wording.

## Out of scope

- A phone app.
- Plans that change gear.
- [How worn gear reaches the device](./avatar-build.md).
