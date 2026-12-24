# What the device saves

The device's half saves everything it plays through one port, `PlayStore`. Each call is a whole
operation, because the storage under it can be IndexedDB, a SQLite file or memory. Find when each is
called in [The device's half](./device.md).

## Shape

```mermaid
flowchart LR
  P["play and taps"] -->|"writeLinks, writePlan"| S[("PlayStore")]
  R["replies"] -->|"writeReply, writeBase"| S
  I["sign-in and sign-out"] -->|"writeSignIn, writeLeaving, removeAccount"| S
  S -->|"readUnsent"| D["delivery"]
  S -->|"readAvatar, readSteps"| L["play loop"]
  S -->|"readNotices"| V["screens"]
```

## Contracts

`Link`, `Plan`, `News`, `LostPlay`, `DeliverReply` and `OpenedAvatar` are in
[Send play to the server](./delivery.md#contracts). `Step` and `Stated` are in the
[overview](./README.md#the-entrys-envelope), and the readers and keys in
[the avatar's rules](./avatar-rules.md#one-rule).

```ts
// @vers/play-client. Adapters: IndexedDB in @vers/play-client-browser, and memory for the simulator

await store.writeLinks({ avatarID, historyID, lastLinkID }, write); // → 'saved'

interface PlayStore {
  readonly readAccount: (accountID: string) => Promise<SavedAccount | undefined>;
  readonly readAvatar: (avatarID: string) => Promise<SavedAvatar | undefined>;
  readonly readAvatars: (accountID: string) => Promise<ReadonlyArray<SavedAvatar>>;
  readonly readRecords: (avatarID: string, keys: ReadonlyArray<RecordKey>) => Promise<RecordReader>;
  readonly readFacts: (avatarID: string, keys: ReadonlyArray<FactKey>) => Promise<FactReader>;
  readonly readContent: (contentVersion: string) => Promise<ContentDocument | undefined>;
  // the open stage's steps in order, sent ones and those from openAvatar included
  readonly readSteps: (avatarID: string, openEntryID: string) => Promise<ReadonlyArray<Step>>;
  readonly readUnsent: (avatarID: string) => Promise<ReadonlyArray<Link>>; // the next request's worth
  readonly readUnsentSummary: (accountID: string) => Promise<LostPlay>; // for the sign-out warning, an open fight included
  readonly readNotices: (accountID: string) => Promise<ReadonlyArray<PlayNotice>>;

  // one link or more, with the state after the last
  readonly writeLinks: (from: PlayPoint, write: LinksWrite) => Promise<StoreAnswer>;
  // these two check the history alone, because play goes on while a request is out
  readonly writePlan: (avatarID: string, historyID: string, plan: Plan) => Promise<StoreAnswer>;
  // moves lastStoredID on, or back for a 'resend'. Sets endedBy when play is lost, or when the link after the new lastStoredID is no longer here
  readonly writeReply: (write: ReplyWrite) => Promise<StoreAnswer>;
  // puts the server's state in place of unsent play, with the notices
  readonly writeBase: (from: PlayPoint | null, write: BaseWrite) => Promise<StoreAnswer>; // null: not saved yet
  // a whole sign-in: the account with its mark off, a base for each new history, and the server's last
  // link for each one that goes on
  readonly writeSignIn: (write: SignInWrite) => Promise<StoreAnswer>;
  // moves clockSeenMs back to nowMs, and every time in the account's rows back by the same amount
  readonly writeClock: (accountID: string, nowMs: number) => Promise<StoreAnswer>;
  readonly writePlaying: (accountID: string, avatarID: string) => Promise<StoreAnswer>;
  readonly writeLeaving: (accountID: string) => Promise<StoreAnswer>; // the mark that a sign-out sets
  readonly writeFacts: (
    avatarID: string,
    facts: ReadonlyArray<RevealedNode>,
  ) => Promise<StoreAnswer>;
  readonly writeContent: (contentVersion: string, content: ContentDocument) => Promise<StoreAnswer>;

  readonly removeHistory: (historyID: string, notice: PlayNotice | null) => Promise<StoreAnswer>;
  // the account, its mark and all its avatars. Its notices stay, with those given. signInNumber is the
  // one that the request used. 'moved' when it isn't the saved one
  readonly removeAccount: (
    from: { readonly accountID: string; readonly signInNumber: number },
    notices: ReadonlyArray<PlayNotice>,
  ) => Promise<StoreAnswer>;
  readonly removeSent: (beforeMs: number) => Promise<StoreAnswer>; // stored links saved before then
  readonly removeNotice: (noticeID: string) => Promise<StoreAnswer>;
}

// 'moved': the avatar isn't at that point any more, or nowMs is before clockSeenMs. 'ended': endedBy or isLeaving is set
type StoreAnswer = 'cannot-save' | 'ended' | 'moved' | 'saved';

interface PlayPoint {
  readonly avatarID: string;
  readonly historyID: string;
  readonly lastLinkID: string | null;
}

interface LinksWrite {
  readonly links: ReadonlyArray<Link>; // two when a start closes the open fight first
  readonly nowMs: number;
  readonly play: SavedPlay; // as it is after the last link
  readonly puts: Stated['puts']; // node records alone are kept
}

interface ReplyWrite {
  readonly avatarID: string;
  readonly historyID: string;
  readonly reply: DeliverReply;
  readonly nowMs: number;
}

interface BaseWrite {
  readonly identity: SavedIdentity;
  readonly play: SavedPlay;
  readonly sent: SavedSent;
  readonly timeLeftMs: number;
  readonly nowMs: number;
  readonly steps: ReadonlyArray<Step>; // the open stage's
  readonly records: Stated['puts']; // from readRecords
  readonly notices: ReadonlyArray<PlayNotice>;
}

interface SignInWrite {
  readonly accountID: string;
  readonly signInNumber: number;
  readonly timeLeftMs: number; // from takeDevice
  readonly nowMs: number;
  readonly bases: ReadonlyArray<Omit<BaseWrite, 'nowMs' | 'timeLeftMs'>>;
  readonly kept: ReadonlyArray<{
    avatarID: string;
    historyID: string;
    lastStoredID: string | null;
  }>;
}

interface SavedAccount {
  readonly accountID: string;
  readonly signInNumber: number;
  readonly playingAvatarID: string | null; // what the loop plays after a restart
  readonly timeLeftMs: number; // from the last answer that gave it
  readonly repliedAtMs: number; // when that answer came
  readonly undeliveredMs: number; // playedMs of every entry after its avatar's lastStoredID
  readonly clockSeenMs: number; // the latest clock reading saved
  readonly isLeaving: boolean; // a sign-out waits for its answer
}

interface SavedAvatar {
  readonly identity: SavedIdentity;
  readonly play: SavedPlay;
  readonly sent: SavedSent;
}

interface SavedIdentity {
  readonly avatarID: string;
  readonly accountID: string;
  readonly mode: AvatarCore['mode'];
  readonly rollID: string;
  readonly mapSeed: number;
  readonly historyID: string;
  readonly historyAfterID: string | null; // the link that this history began from
}

interface SavedPlay {
  readonly lastLinkID: string | null; // the last link here
  readonly tipEntryID: string | null;
  // steps hang from entryID, also after a gear change. The version stays usable after its days are up
  readonly openStage: { readonly entryID: string; readonly version: RulesVersion } | null;
  readonly core: Json | null; // null before the first entry
  readonly plan: Plan | null;
  readonly playedUntilMs: number; // the wall-clock time that play has reached
}

interface SavedSent {
  readonly lastStoredID: string | null; // the last link that the server holds
  readonly planNumber: number; // of the plan that the server holds
  readonly news: News | null;
  readonly newsAtMs: number;
  readonly endedBy: string | null; // the reason
}

interface PlayNotice {
  // the ended history's ID, or the first lost link's when the history goes on. Saving it twice keeps one
  readonly id: string;
  readonly accountID: string;
  readonly avatarID: string;
  readonly reason: string;
  readonly lost: LostPlay | null; // null when nothing was counted
}
```

## Which write owns which field

A field changes only through the writes in its row. Each write works out the new value inside its
transaction, and every other write leaves the stored value alone. A save that began before a reply
landed therefore can't undo the reply.

| Field                        | Changed by                                                                                                                                                                               |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `identity`                   | `writeBase`, `writeSignIn`                                                                                                                                                               |
| `play`, except the two below | `writeLinks`, `writeBase`, `writeSignIn`                                                                                                                                                 |
| `play.plan`                  | `writeLinks`, `writePlan`, `writeBase`, `writeSignIn`. A lower number never replaces a higher one in the same history                                                                    |
| `play.playedUntilMs`         | `writeLinks`, `writeBase`, `writeSignIn`, `writeClock`                                                                                                                                   |
| `sent`, except the one below | `writeReply`, `writeBase`, `writeSignIn`                                                                                                                                                 |
| `sent.newsAtMs`              | `writeReply`, `writeBase`, `writeSignIn`, `writeClock`                                                                                                                                   |
| `signInNumber`               | `writeSignIn`                                                                                                                                                                            |
| `isLeaving`                  | `writeLeaving` sets it, and `writeSignIn` clears it                                                                                                                                      |
| `playingAvatarID`            | `writePlaying`                                                                                                                                                                           |
| `timeLeftMs`                 | `writeReply`, `writeBase`, `writeSignIn`                                                                                                                                                 |
| `repliedAtMs`                | `writeReply`, `writeBase`, `writeSignIn`, `writeClock`                                                                                                                                   |
| `undeliveredMs`              | The store, in each write that adds or drops links or moves `lastStoredID`. It adds or takes off those entries' `playedMs`. In `writeBase` and `writeSignIn`, it counts every entry again |
| `clockSeenMs`                | Every write with a `nowMs` raises it. Only `writeClock` lowers it                                                                                                                        |

- `writeBase` replaces one avatar's three parts, and `writeSignIn` those of each avatar in `bases`.
  For an avatar in `kept`, `writeSignIn` changes `lastStoredID` alone.
- A write whose `nowMs` is before `clockSeenMs` answers `moved` and saves nothing. The device then
  calls `writeClock`, which moves `playedUntilMs`, `newsAtMs`, `repliedAtMs` and `clockSeenMs` back
  by the same amount, and works the write out again.

## Constraints

- Every write is one transaction over all it touches. It lands whole or not at all, also when the
  code throws part of the way. IndexedDB commits what was put before a throw, so its adapter aborts,
  as `runAtomicWrites` does today.
- A reply may land while a save is under way, so `writeLinks` and `writeBase` check inside the
  transaction that the avatar is still at the point they were worked out from. If it isn't, they
  answer `moved`.
- While an avatar's `endedBy` is set, every write to that avatar answers `ended`, except
  `writeBase`.
- While the account's `isLeaving` is set, every write to the account or its avatars answers `ended`,
  `writeBase` included.
- Neither mark stops `writeSignIn`, `writeLeaving`, `writeClock` or a removal.
- `'saved'` survives the game being killed. A power cut may lose the last writes, and never one from
  the middle.
- `removeSent` never removes an unsent link or a step of an open stage. The delivery loop calls it
  once a day, with the time 3 days ago.
- A content document stays while an open stage or a version that takes entries needs it.
- The device keeps no item records, because no rule reads one until gear. Screens read opened drops
  through `readGrants`.
- The browser's database is a new one, with a name of its own.
- When the store was written under another [`PLAY_FORMAT`](./README.md#wiping-saved-avatars), the
  app deletes the play in it and saves a notice that every avatar starts again. The sign-in stays.

## Tests

One shared suite holds these promises, and every adapter passes it. It runs on memory in `bun test`,
and on real IndexedDB in Playwright, in Chromium, Firefox and WebKit. It covers:

- a throw after the first put, which undoes the whole write. This one passed in a trial on real
  IndexedDB;
- each answer of each write, with an old point, an ended history and a sign-out under way;
- each field in [the table above](#which-write-owns-which-field), against every write that doesn't
  own it;
- a reply that lands between the read and the write of a link: both changes stay;
- one avatar's reply between the read and the write of another avatar's link: `undeliveredMs` counts
  both;
- a new plan during a request: the reply doesn't mark it as sent;
- `writeBase` for one avatar: the other's unsent time stays;
- `removeAccount` with an older sign-in's number: it changes nothing;
- a clock that goes back during a save: every time moves once;
- steps read back after a reopen, sent ones included;
- a full disk, which answers `cannot-save` and changes nothing;
- the browser killed in mid-write, in Playwright alone.

Open a store with an older `PLAY_FORMAT`, and check that its play goes and the notice stays.

## Build steps

1. Try the ownership table in code first, on real IndexedDB, with "Try the risky parts" from
   [the delivery design](./delivery.md#build-steps). No trial has run it.
2. Write the port, the memory adapter and the suite, with
   [the device's first step](./device.md#build-steps).
3. Write the IndexedDB adapter with its second step.

## Designer's calls and assumptions

- **The port has whole operations, not tables.** IndexedDB ends a transaction at the first wait for
  anything else, so a port that hands out a transaction can't work there.

## Accepted risks

- **A power cut may lose the last saved links.** The fight is played again from the last one kept.

## Builder decides

- The names and keys of the stores, their indexes, and how a link's order is kept.
