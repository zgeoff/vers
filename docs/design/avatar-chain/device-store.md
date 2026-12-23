# What the device saves

The device's half saves everything it plays through one port, `PlayStore`. Each call is a whole
operation, because the storage under it can be IndexedDB, a SQLite file or memory.
[The device's half](./device.md) says when each is called.

## Shape

```mermaid
flowchart LR
  P["play and taps"] -->|"writeLink, writePlan"| S[("PlayStore")]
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

await store.writeLink({ avatarID, historyID, lastLinkID }, write); // → 'saved'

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
  readonly readUnsentSummary: (accountID: string) => Promise<LostPlay>; // for the sign-out warning
  readonly readNotices: (accountID: string) => Promise<ReadonlyArray<PlayNotice>>;

  // a link, with the state after it
  readonly writeLink: (from: PlayPoint, write: LinkWrite) => Promise<StoreAnswer>;
  // these two check the history alone, because play goes on while a request is out
  readonly writePlan: (avatarID: string, historyID: string, plan: Plan) => Promise<StoreAnswer>;
  // moves lastStoredID on, or back for a 'resend', and takes in the news and the account's time. Sets
  // endedBy when play is lost
  readonly writeReply: (write: ReplyWrite) => Promise<StoreAnswer>;
  // puts the server's state in place of unsent play, with the notices
  readonly writeBase: (from: PlayPoint | null, write: BaseWrite) => Promise<StoreAnswer>; // null: not saved yet
  // a whole sign-in: the account with its mark off, and a base for each new history
  readonly writeSignIn: (write: SignInWrite) => Promise<StoreAnswer>;
  readonly writePlaying: (accountID: string, avatarID: string) => Promise<StoreAnswer>;
  readonly writeLeaving: (accountID: string) => Promise<StoreAnswer>; // the mark that a sign-out sets
  readonly writeFacts: (
    avatarID: string,
    facts: ReadonlyArray<RevealedNode>,
  ) => Promise<StoreAnswer>;
  readonly writeContent: (contentVersion: string, content: ContentDocument) => Promise<StoreAnswer>;

  readonly removeHistory: (historyID: string, notice: PlayNotice | null) => Promise<StoreAnswer>;
  // the account, its mark and all its avatars. Its notices stay, with those given
  readonly removeAccount: (
    accountID: string,
    notices: ReadonlyArray<PlayNotice>,
  ) => Promise<StoreAnswer>;
  readonly removeSent: (beforeMs: number) => Promise<StoreAnswer>; // stored links saved before then
  readonly removeNotice: (noticeID: string) => Promise<StoreAnswer>;
}

// 'moved': the avatar isn't at that point any more. 'ended': endedBy or isLeaving is set
type StoreAnswer = 'cannot-save' | 'ended' | 'moved' | 'saved';

interface PlayPoint {
  readonly avatarID: string;
  readonly historyID: string;
  readonly lastLinkID: string | null;
}

interface LinkWrite {
  readonly link: Link;
  readonly savedAtMs: number;
  readonly saved: SavedAvatar; // as it is after the link
  readonly puts: Stated['puts']; // node records alone are kept
}

interface ReplyWrite {
  readonly avatarID: string;
  readonly historyID: string;
  readonly reply: DeliverReply;
  readonly repliedAtMs: number;
  readonly undeliveredMs: number; // of the account, after the links that landed
}

interface BaseWrite {
  readonly saved: SavedAvatar;
  readonly account: SavedAccount;
  readonly steps: ReadonlyArray<Step>; // the open stage's
  readonly records: Stated['puts']; // from readRecords
  readonly notices: ReadonlyArray<PlayNotice>;
}

interface SignInWrite {
  readonly account: SavedAccount;
  readonly bases: ReadonlyArray<Omit<BaseWrite, 'account'>>;
}

interface SavedAccount {
  readonly accountID: string;
  readonly signInNumber: number;
  readonly playingAvatarID: string | null; // what the loop plays after a restart
  readonly timeLeftMs: number; // from the last reply, or from takeDevice
  readonly repliedAtMs: number;
  readonly undeliveredMs: number; // playedMs of the entries that no reply has stored, over all avatars
  readonly clockSeenMs: number; // the latest clock reading saved
  readonly isLeaving: boolean; // a sign-out waits for its answer
}

interface SavedAvatar {
  readonly avatarID: string;
  readonly accountID: string;
  readonly mode: AvatarCore['mode'];
  readonly rollID: string;
  readonly mapSeed: number;
  readonly historyID: string;
  readonly historyAfterID: string | null; // the link that this history began from
  readonly lastStoredID: string | null; // the last link that the server holds
  readonly lastLinkID: string | null; // the last link here
  readonly tipEntryID: string | null;
  readonly openEntryID: string | null; // steps hang from it, also after a gear change
  readonly core: Json | null; // null before the first entry
  readonly plan: Plan | null;
  readonly isPlanSent: boolean;
  readonly playedUntilMs: number; // the wall-clock time that play has reached
  readonly endedBy: string | null; // the reason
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

- Every write is one transaction over all it touches. It lands whole or not at all, also when the
  code throws part of the way. IndexedDB commits what was put before a throw, so its adapter aborts,
  as `runAtomicWrites` does today.
- `writeLink` and `writeBase` check the point they were worked out from inside the transaction, with
  `endedBy` and `isLeaving`, because a reply may land while a save is under way.
- While `endedBy` or `isLeaving` is set, only `writeBase`, `writeSignIn`, `writeLeaving` and the
  removals work. `writeBase` ignores `endedBy`, and answers `ended` for `isLeaving`.
- Each write of play or of a reply sets `clockSeenMs` in the same transaction.
- `'saved'` survives the game being killed. A power cut may lose the last writes, and never one from
  the middle.
- `removeSent` never removes an unsent link or a step of an open stage. The delivery loop calls it
  once a day, with the time 3 days ago.
- A content document stays while an open stage or a version that takes entries needs it.
- The device keeps no item records, because no rule reads one until gear. Screens read opened drops
  through `readGrants`.
- The browser's database is a new one, with a name of its own.
- A new app reads the store that any released app wrote.

## Tests

One shared suite holds these promises, and every adapter passes it. It runs on memory in `bun test`,
and on real IndexedDB in Playwright, in Chromium, Firefox and WebKit. It covers:

- a throw after the first put, which undoes the whole write. This one passed in a trial on real
  IndexedDB;
- each answer of each write, with an old point, an ended history and a sign-out under way;
- a reply that lands between the read and the write of a link;
- steps read back after a reopen, sent ones included;
- a full disk, which answers `cannot-save` and changes nothing;
- the browser killed in mid-write, in Playwright alone.

Once a store shape is released, a copy of it becomes a fixture that every later app opens.

## Build steps

1. Write the port, the memory adapter and the suite, with
   [the device's first step](./device.md#build-steps).
2. Write the IndexedDB adapter with its second step.

## Designer's calls and assumptions

- **The port has whole operations, not tables.** IndexedDB ends a transaction at the first other
  wait, so a port that hands one out can't work there.

## Accepted risks

- **A power cut may lose the last saved links.** The fight is played again from the last one kept.

## Builder decides

- The names and keys of the stores, their indexes, and how a link's order is kept.
