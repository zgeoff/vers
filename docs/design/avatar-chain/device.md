# The device's half

One worker on the device plays the avatar, saves each entry and step before it counts, and sends
them when there's a connection. It is one package, `@vers/play-client`, which takes the place of
`@vers/idle-client`'s worker and outbox. It reaches its platform only through ports, so the same
code runs in a browser, in a phone or desktop app, and in the play simulator. Read
[the overview](./README.md) and [how play is sent](./delivery.md) first.

## Shape

```mermaid
flowchart LR
  T["tap"] --> W["writeEntry, one at a time"]
  L["play loop, by the plan"] --> W
  W -->|"asks"| R["rules file"]
  W -->|"entry and new state, in one write"| S[("PlayStore")]
  L -->|"steps"| S
  S -->|"unsent links"| D["delivery loop"]
  D -->|"replies"| S
  D <--> G["game service"]
  S --> V["screens"]
```

## Contracts

### Playing

```ts
// @vers/play-client

await runDevice(ports, signal); // plays and sends until the signal, and returns if nobody is signed in

await writeEntry(device, avatarID, { kind: 'start', draft, leavesStageID: null });
// → { kind: 'written', entry } | { kind: 'refused', reason } | { kind: 'stopped', reason: 'cannot-save' }

// a start names the open stage that the player's screen showed, or null
type EntryAsk =
  | { readonly kind: 'start'; readonly draft: EntryDraft; readonly leavesStageID: string | null }
  | { readonly kind: 'other'; readonly draft: EntryDraft };

type DeviceRefusal =
  | RefusalReason // from the rules
  | 'another-avatar-is-playing'
  | 'another-fight-is-open' // leavesStageID isn't the open stage
  | 'finish-this-fight-first' // the open stage's version has run out
  | 'needs-connection' // no version is ready here
  | 'no-time-left'
  | 'update-needed' // every version that takes entries needs a newer app
  | 'waiting-for-server'; // the history has ended, or a sign-out waits for its answer

await signIn(device); // → { kind: 'signed-in' | 'later-sign-in-won' } | { kind: 'stopped', reason }
await signOut(device); // → { kind: 'signed-out' | 'signed-in-since' | 'no-answer' }
```

### The ports

```ts
// @vers/play-client owns them. Adapters: @vers/play-client-browser, and memory ones for the simulator

interface PlayPorts {
  readonly app: AppUpdater;
  readonly clock: Clock; // now() is wall time, and counts the time spent suspended
  readonly game: GameClient; // GameContract, with the session and the app's number
  readonly rulesFiles: RulesFiles;
  readonly screens: ScreenFeed;
  readonly session: SessionSource;
  readonly store: PlayStore;
  readonly wakes: WakeSource;
  readonly writer: WriterLock;
}

interface WriterLock {
  // the system frees the lock when its holder dies. A timeout never does, because a suspended holder
  // may wake again
  readonly runAsWriter: (signal: AbortSignal, run: () => Promise<void>) => Promise<void>;
}

interface SessionSource {
  // known with no connection. deviceID belongs to this install, and no backup may copy it or the store
  readonly readSession: () => Promise<{ accountID: string; deviceID: string } | null>;
}

interface WakeSource {
  // the game came to the front, or the connection came back. A missed one costs only a wait
  readonly subscribe: (onWake: () => void) => () => void;
}

interface ScreenFeed {
  readonly publishChange: (avatarID: string) => void; // a hint to read the store again
  readonly publishFrame: (avatarID: string, frame: StageSnapshot) => void; // the running fight
}

interface AppUpdater {
  readonly requestUpdate: () => void; // gets a newer app, or tells the player where to
}
```

| Port            | In a browser                                                           |
| --------------- | ---------------------------------------------------------------------- |
| `PlayStore`     | IndexedDB, through `runAtomicWrites`                                   |
| `WriterLock`    | Today's Web Locks election, around a shared worker or one tab's worker |
| `SessionSource` | The session cookie, and an ID and the account saved in IndexedDB       |
| `GameClient`    | `fetch` through the web app, as today's activity calls go              |
| `WakeSource`    | `visibilitychange` and `online`, sent on by the page                   |
| `ScreenFeed`    | `BroadcastChannel`                                                     |
| `AppUpdater`    | The service worker, then a reload                                      |

### The store

```ts
// @vers/play-client. Every write is one transaction over all it touches: it lands whole or not at all,
// also when the code throws part of the way. 'saved' survives the game being killed

interface PlayStore {
  readonly readAccount: (accountID: string) => Promise<SavedAccount | undefined>;
  readonly readAvatar: (avatarID: string) => Promise<SavedAvatar | undefined>;
  readonly readRecords: (avatarID: string, keys: ReadonlyArray<RecordKey>) => Promise<RecordReader>;
  readonly readFacts: (avatarID: string, keys: ReadonlyArray<FactKey>) => Promise<FactReader>;
  readonly readContent: (contentVersion: string) => Promise<ContentDocument | undefined>;
  readonly readUnsent: (avatarID: string) => Promise<ReadonlyArray<Link>>; // the next request's worth
  readonly readUnsentSummary: (accountID: string) => Promise<LostPlay>; // for the sign-out warning
  readonly readNotices: (accountID: string) => Promise<ReadonlyArray<PlayNotice>>;

  // a link, with the state after it
  readonly writeLink: (from: PlayPoint, write: LinkWrite) => Promise<StoreAnswer>;
  // these two check the history alone, because play goes on while a request is out
  readonly writePlan: (avatarID: string, historyID: string, plan: Plan) => Promise<StoreAnswer>;
  // moves heldID on, or back for a 'resend'. Sets endedBy for a 'never', an ended history, and a
  // 'resend' that names a link this device lacks
  readonly writeReply: (
    avatarID: string,
    historyID: string,
    reply: DeliverReply,
  ) => Promise<StoreAnswer>;
  // puts the server's state in place of unsent play, with the notices. from is null for a new avatar here
  readonly writeBase: (from: PlayPoint | null, base: PlayBase) => Promise<StoreAnswer>;
  // a whole sign-in: its number, the time left, the mark off, and a base for each new history
  readonly writeSignIn: (write: SignInWrite) => Promise<StoreAnswer>;
  readonly writeLeaving: (accountID: string) => Promise<StoreAnswer>; // the mark that a sign-out sets
  readonly removeHistory: (historyID: string, notice: PlayNotice | null) => Promise<StoreAnswer>;
  readonly removeNotice: (noticeID: string) => Promise<StoreAnswer>;
  readonly writeFacts: (
    avatarID: string,
    facts: ReadonlyArray<RevealedNode>,
  ) => Promise<StoreAnswer>;
  readonly writeContent: (contentVersion: string, content: ContentDocument) => Promise<StoreAnswer>;
}

// 'moved': the avatar isn't at that point any more. 'ended': endedBy or isLeaving is set
type StoreAnswer = 'cannot-save' | 'ended' | 'moved' | 'saved';

interface PlayPoint {
  readonly avatarID: string;
  readonly historyID: string;
  readonly tipID: string | null; // the last link here
}

interface LinkWrite {
  readonly link: Link;
  readonly saved: SavedAvatar; // as it is after the link
  readonly puts: Stated['puts']; // node records alone are kept
  readonly playedMs: number; // 0 for a step
}

interface PlayBase {
  readonly saved: SavedAvatar;
  readonly records: Stated['puts']; // from readRecords
  readonly notices: ReadonlyArray<PlayNotice>;
}

interface SignInWrite {
  readonly account: SavedAccount;
  readonly bases: ReadonlyArray<PlayBase>;
}

interface SavedAccount {
  readonly accountID: string;
  readonly signInNumber: number;
  readonly timeLeftMs: number; // from the last reply
  readonly repliedAtMs: number;
  readonly undeliveredMs: number; // playedMs of the entries not sent yet, over all its avatars
  readonly isLeaving: boolean; // a sign-out waits for its answer
}

interface SavedAvatar {
  readonly avatarID: string;
  readonly accountID: string;
  readonly identity: Pick<OpenedAvatar, 'mapSeed' | 'mode' | 'rollID'>;
  readonly historyID: string;
  readonly heldID: string | null;
  readonly tipID: string | null;
  readonly tipEntryID: string | null;
  readonly openEntryID: string | null; // steps hang from it, also after a gear change
  readonly core: Json | null;
  readonly plan: Plan | null;
  readonly isPlanSent: boolean;
  readonly playedUntilMs: number; // the wall-clock time that play has reached
  readonly endedBy: string | null; // the reason. While it is set, no entry or step is written
  readonly news: News | null;
}

interface PlayNotice {
  readonly id: string; // the ended history's ID, or a 'never' reply's fromID. Saving it twice keeps one
  readonly accountID: string;
  readonly avatarID: string;
  readonly reason: string;
  readonly lost: LostPlay;
}
```

## Constraints

**Writing:**

- Each avatar has one queue of turns. A tap, a step, a close, a reply and a sign-out each take one.
- Every write of play names the point it was worked out from. The store checks that point, `endedBy`
  and `isLeaving` inside the transaction, because a reply may land while a save is under way. Only
  `writeBase`, `writeSignIn` and `removeHistory` work once an end or a sign-out is marked.
- Nothing is shown as done, sent or built on until it is saved.
- When a save fails, play stops at the last saved link and says why. The next start tries again.

**Playing:**

- One loop plays live, offline and time away. It plays the open stage up to now, saves each step as
  it comes, closes the stage, and then starts what the plan repeats.
- One avatar plays at a time on an account, as today. Picking one that isn't saved here opens it,
  and needs a connection.
- `playedUntilMs` goes up by each entry's `playedMs`, and play never passes the clock. A start's
  cost is therefore a wait before its fight begins.
- A tap with nothing playing starts from now. A loop that wakes late moves `playedUntilMs` up to
  what the account's time can still cover, so time away beyond that isn't played.
- A start needs room for its cost and its activity's `maximumMs`. They, and `undeliveredMs`, must
  fit in `timeLeftMs` plus the wall time from `repliedAtMs` to that stage's latest end, and in 24
  hours. A stage already open can always end.
- After a restart, the loop plays the open stage from its start and compares each saved step. When
  one differs, it stops and tells the player, who can start another fight.

**Versions:**

- The device prepares the newest version when a reply names it: file, content, then the revealed
  nodes. It uses the version once all of them are saved.
- It warns the player before the days of a version with unsent play run out.

**Sending:**

- Each avatar has one request on its way at a time, and play never waits for it.
- A request with no answer in 15 seconds is given up, and the same links go again after a growing
  wait. The server skips those it holds.
- The device keeps what it sent for 3 days, so a restored server can ask for it again.
- After `landed`, it sends the next links at once, or asks again when `askAgainMs` says.
- `APP_OUTDATED` asks for an update and keeps the play. A `wait` drops nothing.

**When play is lost:**

- After `never`, an ended history or a `resend` it can't meet, the device marks the avatar, lets the
  fight on screen finish unpaid, and opens the avatar again. It plays on from the server's state. A
  lost connection or a restart leaves the mark in place.
- After `taken-over`, `avatar-deleted` or `not-your-device`, it removes the history and stops.
- The notice is saved in the write that drops the play, and stays until a screen has shown it. It
  counts the unsent links that the server doesn't hold, and what each untold rejection lost. The
  device then calls `confirmTold`.
- A late reply names its history, and changes nothing when the avatar has another.

**Signing in and out:**

- Signing in gets a number, takes the device, opens each avatar saved here, and saves it all in one
  write. A device with a session and no saved account signs in before it plays.
- Signing out waits its turn on every avatar, sets the mark, and then calls `leaveDevice` with the
  last link held. The player confirms first when play is unsent.
- The device drops its play only when the answer is `left` or `not-your-device`. With no answer, the
  player tries again, or stays by signing in.
- A session that another device replaced counts as `taken-over`. One that expired keeps its play
  until the same account signs in.
- Each account's play is separate. Another account's sign-in or sign-out never touches it.

**Opening with no connection:**

- A service worker in the web app saves the game's page and scripts as one set for each build, from
  the first page a player loads. A set replaces the old one only when it is whole, and the old one
  stays while a tab uses it.
- The saved page holds no player's data. It fills itself from the store.
- Online, the page comes from the server. With no answer in 5 seconds, the saved one opens for the
  account that last signed in here.
- The game says "ready offline" only once the page's set, a version and an avatar are all saved.

**The package:**

- A lint rule refuses a browser global in `@vers/play-client`. Only the web app imports
  `@vers/play-client-browser`.
- Nothing needs to run in the background. A frozen game makes up the time when it runs again.
- A new app reads the store that any released app wrote. A copy of each released store shape is a
  test fixture.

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
| The code throws after its first put                                       | The whole write is undone                             |
| The tab closes during a sign-in                                           | All of it is saved, or none                           |
| The tab closes just before or just after a close is saved                 | The fight pays once                                   |
| A late reply arrives for an older history                                 | It changes nothing                                    |

Remove the writer lock and the check of the avatar's point in one mutation test, because each covers
for the other.

**No run has tested these rules. Write their tests before the code that needs them:**

- The 15-second limit. The trial used 3 seconds, and never ran without a limit.
- Signing in with several avatars saved, and signing out with the last link that stayed.
- A `resend` that this device can meet, and one that it can't.
- The time rule: a new account's first start, a day offline, three days away, and two avatars.
- A full disk, and a browser killed in mid-write.
- An update that meets an old app with unsent play and a fight open.
- Safari and real phones: the first visit, cleared storage, and a page the system froze.

## Build steps

1. **Play in the simulator.** Add `@vers/play-client` with memory ports: `writeEntry`, the play
   loop, delivery and a first sign-in. A second simulator world runs it against the
   [server's](./delivery.md#build-steps) first two steps. A fight starts, plays, lands and pays.
2. **Play in a browser.** Add the browser's adapters and join today's screens to them, for avatars
   on the `chain` path. The owner can now play it on a test account.
3. **Lose nothing.** Add ended histories, notices, takeover, sign-out and restarts, with the cases
   above, beside the server's third step.
4. **Open with no connection.** Add the service worker for test accounts, with one setting that
   removes it. Test on real phones.
5. **Delete `@vers/idle-client`'s worker, outbox and resync** with the server's last step.

## Decisions

- **The game opens and plays with no connection from the first version that goes live.**
- **The device's half isn't bound to a browser.** Which wrapper a phone or desktop app uses is
  settled elsewhere.
- **The same choices pay the same, watched or not,** so live play and time away share one loop.

## Designer's calls and assumptions

- **The store is whole operations, not tables.** IndexedDB ends a transaction at the first other
  wait, so a port that hands one out can't work there. SQLite and memory can meet the same promises.
- **A start waits out its cost.** Turned down: taking it from the day's bank, which would stop a
  player who plays without a break after some days.
- **Room for a start counts the time that will pass during it.** Turned down: room for the longest
  stage up front, which would keep a new account waiting half an hour.
- **The device saves no item records.** No rule reads one until gear, and screens read opened drops
  through `readGrants`.
- **Assumes** the web app can serve its game page with no player's data. Check it first in step 4.
  If it can't, build a small page for offline use alone.

## Accepted risks

- **A device with no connection plays on after its avatar was deleted, rejected or taken over.** It
  can't know. At its next contact it says what was lost.
- **A power cut may lose the last saved links.** The fight is played again from the last one kept.
- **Two tabs from different builds:** the second waits for the first to close, as today, and says
  so.
- **A notice can show twice,** when the answer to `confirmTold` is lost.

## Builder decides

- The names and keys of the IndexedDB stores, and how a link's order is kept.
- The growing wait between requests, how often a frame is sent to the screen, and all wording.
- Which of today's writer election, storage and session code moves over unchanged.

## Out of scope

- Adapters for phone and desktop apps.
- Plans that change gear or pause between stages. They add fields to `Plan`.
- Gear and offline Self-Found loot, which bring the loot key and `accept` entries to the device.
