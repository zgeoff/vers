# What the device saves

The device's half saves everything it plays through one port, `PlayStore`. The port saves to
IndexedDB in a browser, and to `play.db` in the desktop app, however the avatar plays. Find when
each call is made in [The device's half](./device.md).

The store holds play that the game hasn't stored yet, and what the device needs to go on. The game's
own record of an avatar is in its SQLite files, which
[a completely offline save holds too](./offline-game.md).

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

`ChainLink`, `Plan`, `News`, `DeliverReply` and `OpenedAvatar` are in
[Send play to the server](./delivery.md#contracts), and `LostPlay` is in
[Change device](./change-device.md#contracts). `Step` and `Stated` are in
[the exact formats](./formats.md), and the readers and keys in
[the avatar's rules](./avatar-rules.md).

```ts
// modules/device. Adapters: IndexedDB in adapters/device-browser, SQLite through adapters/sqlite-bun
// on the desktop, and memory for the simulator

await store.writeLinks({ avatarID, historyID, lastLinkID }, write); // → { kind: 'saved' }

declare function createMemoryPlayStore(): PlayStore;

interface PlayStore {
  readonly writePaid: (input: PaidWrite) => Promise<StoreAnswer>;
  readonly writeAbsence: (from: PlayPoint, nowMs: number) => Promise<StoreAnswer>;
  readonly writeReturn: (
    from: PlayPoint,
    nowMs: number,
    options?: { readonly cold: true },
  ) => Promise<StoreAnswer>;
  readonly acknowledgeCloses: (
    from: PlayPoint,
    displayedIDs: ReadonlyArray<string>,
  ) => Promise<StoreAnswer>;
  readonly readAccount: (accountID: string) => Promise<SavedAccount | undefined>;
  readonly readAvatar: (avatarID: string) => Promise<SavedAvatar | undefined>;
  readonly readAvatars: (accountID: string) => Promise<ReadonlyArray<SavedAvatar>>;
  readonly readRecords: (avatarID: string, keys: ReadonlyArray<RecordKey>) => Promise<RecordReader>;
  readonly readFacts: (avatarID: string, keys: ReadonlyArray<FactKey>) => Promise<FactReader>;
  readonly readContent: (contentVersion: string) => Promise<ContentDocument | undefined>;
  // the entries at these positions of the history, and none for one that isn't saved here
  readonly readEntries: (
    avatarID: string,
    positions: ReadonlyArray<number>,
  ) => Promise<ReadonlyArray<Entry>>;
  // the open stage's steps in order, sent ones and those from openAvatar included
  readonly readSteps: (avatarID: string, openEntryID: string) => Promise<ReadonlyArray<Step>>;
  readonly hasStored: (target: SavedAvatar) => Promise<boolean>;
  // every link after this one is still saved, so the device can send again from it
  readonly probeLinksAfter: (avatarID: string, linkID: string | null) => Promise<boolean>;
  readonly readUnsent: (avatarID: string) => Promise<ReadonlyArray<ChainLink>>; // the next request's worth
  // each fight that the server hasn't confirmed, in order, an open one included
  readonly readUnsentFights: (
    avatarID: string,
  ) => Promise<ReadonlyArray<{ entryID: string; playedMs: number }>>;
  readonly readUnsentSummary: (accountID: string) => Promise<LostPlay>; // for the sign-out warning, an open fight included
  readonly readNotices: (accountID: string) => Promise<ReadonlyArray<PlayNotice>>;
  readonly readNodes: (avatarID: string) => Promise<ReadonlyArray<SavedNode>>; // each revealed node with its record, for the map

  // one link or more, with the state after the last
  readonly writeLinks: (from: PlayPoint, write: LinksWrite) => Promise<StoreAnswer>;
  readonly writeName: (avatarID: string, name: string) => Promise<StoreAnswer>; // the game has taken it
  // these two check the history alone, because play goes on while a request is out
  // fromMs is set when play goes on from then, and not from where it stopped
  readonly writePlan: (
    avatarID: string,
    historyID: string,
    plan: Plan,
    fromMs?: number,
  ) => Promise<StoreAnswer>;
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
type StoreAnswer = { readonly kind: 'cannot-save' | 'ended' | 'moved' | 'saved' };

interface PlayPoint {
  readonly generation?: number;
  readonly avatarID: string;
  readonly historyID: string;
  readonly lastLinkID: string | null;
}

interface LinksWrite {
  readonly links: ReadonlyArray<ChainLink>; // in order. Several when a start closes a fight, or in a catch-up
  readonly nowMs: number;
  readonly play: SavedPlay; // as it is after the last link
  readonly puts: Stated['puts']; // node records and the build record are kept
  readonly skippedMs?: number; // time before the first link that the account doesn't cover
}

interface ReplyWrite {
  readonly generation?: number;
  readonly avatarID: string;
  readonly historyID: string;
  readonly reply: DeliverReply;
  readonly nowMs: number;
}

interface BaseWrite {
  readonly identity: SavedIdentity;
  readonly play: SavedPlay;
  readonly sent: SavedSent;
  readonly timeLeftMs: number | null;
  readonly nowMs: number;
  readonly steps: ReadonlyArray<Step>; // the open stage's
  readonly records: Stated['puts']; // from readRecords
  readonly notices: ReadonlyArray<PlayNotice>;
  readonly storedIDs?: ReadonlyArray<string>; // from openAvatar. The other unsent closes are lost
}

interface SignInWrite {
  readonly accountID: string;
  readonly signInNumber: number;
  readonly timeLeftMs: number | null; // from takeDevice. Null: no limit
  readonly nowMs: number;
  readonly bases: ReadonlyArray<Omit<BaseWrite, 'nowMs' | 'timeLeftMs'>>;
  readonly kept: ReadonlyArray<{
    avatarID: string;
    historyID: string;
    lastStoredID: string | null;
  }>;
  readonly notices: ReadonlyArray<PlayNotice>; // about the account, such as a restore
  readonly removed?: ReadonlyArray<string>; // the avatars that the server answered not-found for
}

interface SavedAccount {
  readonly accountID: string;
  readonly signInNumber: number;
  readonly playingAvatarID: string | null; // what the loop plays after a restart
  readonly timeLeftMs: number | null; // from the last answer that gave it. Null: no limit
  readonly repliedAtMs: number; // when that answer came
  readonly undeliveredMs: number; // playedMs of every entry after its avatar's lastStoredID
  readonly clockSeenMs: number; // the latest clock reading saved
  readonly isLeaving: boolean; // a sign-out waits for its answer
}

interface PaidWrite {
  readonly accountID: string;
  readonly avatarID: string;
  readonly historyID: string;
  readonly generation: number;
  readonly paidEntryIDs: ReadonlyArray<string>;
}

interface SavedSummary {
  readonly absence: {
    readonly id: string;
    readonly fromMs: number; // when the last tab hid, or where play had reached if the game just closed
    readonly cutoffMs: number | null;
    readonly skippedMs: number; // the part of it that the account doesn't cover, so nothing played in it
  } | null;
  readonly generation: number;
  readonly closes: ReadonlyArray<SavedClose>;
}

interface SavedClose {
  readonly entryID: string;
  readonly historyID: string;
  readonly position: number;
  readonly absenceID: string | null;
  readonly xp: number;
  readonly kills: number;
  readonly seen: boolean;
  readonly state: 'unsent' | 'stored' | 'paid' | 'lost';
}

interface SavedAvatar {
  readonly summary: SavedSummary;
  readonly identity: SavedIdentity;
  readonly play: SavedPlay;
  readonly sent: SavedSent;
}

interface SavedIdentity {
  readonly avatarID: string;
  readonly accountID: string;
  readonly name: string; // with way, for the list of avatars when there is no connection
  readonly way: OpenedAvatar['way'];
  readonly mapSeed: number;
  readonly historyID: string;
  readonly historyAfterID: string | null; // the link that this history began from
}

interface SavedPlay {
  readonly lastLinkID: string | null; // the last link here
  readonly tipEntryID: string | null;
  // steps hang from entryID, also after a gear change. The version stays usable after its days are up
  readonly openStage: {
    readonly entryID: string;
    readonly stageID?: string;
    readonly version: RulesVersion;
  } | null;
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
  // the ended history's ID, or the first lost link's when the history goes on. For a restore, the
  // account's ID and the restore's moment. Saving it twice keeps one
  readonly id: string;
  readonly accountID: string;
  readonly avatarID: string | null; // null when it's about the whole account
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
| `identity`                   | `writeBase`, `writeSignIn`. `writeName` changes the name alone                                                                                                                           |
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

- `writeBase` replaces one avatar's three parts, and `writeSignIn` replaces those of each avatar in
  `bases`. For each avatar in `kept`, preserve the local history. In the same transaction,
  `writeSignIn` saves the restored `lastStoredID`, reconciles every retained close against that
  prefix and invalidates stale payment reads.
- A write whose `nowMs` is before `clockSeenMs` answers `moved` and saves nothing. The device then
  calls `writeClock`, which moves `playedUntilMs`, `newsAtMs`, `repliedAtMs` and `clockSeenMs` back
  by the same amount, and works the write out again.

## Constraints

One device writer records when the player leaves, returns and acknowledges a summary. The page
[reports whether it is visible](./device.md#the-interface). Count only attached visible tabs. On
reopening without a visibility signal, use the saved play point. For every unresolved close,
including watched play, retain its ID, history, position in that history and delivery state through
compaction. Keep the mapping needed to locate the stored prefix independently of removed links. IDs
alone carry no order. Mark a close lost only when reconciliation explicitly discards its play. A
missing reward never proves loss.

```text
last visible tab hides → save absence start
first tab returns → save cutoff once → catch up through cutoff
acknowledge displayed IDs → mark those IDs seen in one transaction
seen and resolved → discard membership
```

In `writeAbsence` and `writeReturn`, check the saved play point. On a cold start, open a new absence
only after play reaches the previous cutoff. In `acknowledgeCloses`, check the writer's account,
avatar and history, and mark a displayed fight of an older history too. Once every fight of the last
time away is seen, forget how much it skipped. Ignore `lastLinkID` here so a later fight or a second
absence can't prevent acknowledgement of displayed closes. Keep acknowledgement separate from
`dismissNotice`.

Bind the writer to the account and a fresh token. Check both again just before committing each
write. Replace the scan generation on sign-in, resend, a new base or a change of writer. Never reuse
a generation, even after removing the account. Keep it when play advances.

Read the generation before the first page. After the last page, call `writePaid` with the IDs that
matched stored closes. Check account, avatar, history and generation in that write. Update only
retained stored closes. Read paid amounts from the game.

- When the last visible tab hides, the writer starts an absence for the saved avatar. Repeated hide
  signals keep the same group. Save the first return time as the cutoff before catch-up. Include
  closes through that cutoff. Keep the same group and cutoff on retry or after a crash.
- Read retained groups with the avatar. Mark only displayed close IDs seen, even if another absence
  has started. Make acknowledgement safe to retry. Keep loss notices independent.
- Save a new close as unsent. When delivery advances the stored prefix, mark included closes stored
  and awaiting proof in the same transaction. On resend or restore, reconcile the prefix before
  showing status. Move retained closes beyond it back to unsent if their links can be resent. If the
  required links are gone, follow the existing missing-link reconciliation and loss notices. Never
  claim redelivery of discarded links.
- Compact a stored watched close and an away close. Restore an earlier prefix and test both retained
  and missing links. Check the status before resend, after storage and after proof.
- During play, apply delivery and loss with `writeReply` or `writeBase`. Stop the browser just
  before and just after the restore sign-in commits. Reopen disconnected. Verify that the prefix and
  close states agree on both sides of the commit. After it, resendable closes beyond the prefix must
  show as unsent, including watched closes.
- Acknowledge a compacted close before payment, then restore and pay it. Verify that it stays out of
  the next summary and that the store drops its membership after payment.

Include [summary membership](./web-app.md#coming-back-after-time-away) in the same write as each
close during an absence. Preserve it through delivery and compaction until seen and resolved. Store
membership with the active save and clear it when that save is wiped. Test a crash on both sides of
the write and a second opening before settlement.

- Every write is one transaction over all it touches. It lands whole or not at all, even when the
  code throws partway through. IndexedDB commits what was put before a throw, so its adapter aborts
  the transaction, as `runAtomicWrites` does today.
- A reply may land while a save is under way, so `writeLinks` and `writeBase` check inside the
  transaction that the avatar is still at the point they were worked out from. If it isn't, they
  answer `moved`.
- While an avatar's `endedBy` is set, every write to that avatar answers `ended`, except
  `writeBase`.
- While the account's `isLeaving` is set, every write to the account or its avatars answers `ended`,
  `writeBase` included.
- Neither mark stops `writeSignIn`, `writeLeaving`, `writeClock` or a removal.
- A write that answered `saved` survives the game being killed. A power cut may lose the last
  writes, and never one from the middle.
- `removeSent` never removes an unsent link or a step of an open stage. The delivery loop calls it
  once a day, with the time 3 days ago.
- A content document stays while an open stage or a version that takes entries needs it.
- The store holds no item and no count. Screens read both from the game. The saved `news` names the
  avatar's marks, so a start with no connection can name them too.
- The browser may clear the store and leave an offline save, or the reverse. The device then signs
  in again, and goes on from what the game holds.
- The adapter is given the name of the database to open. A signed-in account has one name. A
  completely offline game takes `playDatabase` from [its save](./offline-game.md#the-save), because
  a loaded save needs a fresh one.

### Opening saved play

- Keep `PLAY_FORMAT` with the stored play. Under the [writer lock](./device.md#the-ports), check
  that number before reading play. Resume a matching store. Never downgrade a newer one.
- Apply [wipes](./switch.md#wiping-saved-avatars) in release order. Remove play only for a wipe due
  since this store's saved format. Keep sign-in and one reset notice.
- Commit the new number with the removal and the notice in one transaction. On failure, keep the old
  number and play. Retry before playing on the next start.
- An update to the app keeps the store. The new build finishes an open fight
  [under its own version](./rules-versions.md#constraints), and goes on with the plan. Only
  [loading a download](./offline-game.md#download-and-load) starts with a fresh store and idle
  avatars.

## Tests

Run the same suite against every adapter. Use `bun test` for the in-memory and `sqlite-bun`
adapters, and Playwright with real IndexedDB in Chromium, Firefox and WebKit. Cover the cases below.

- a throw after the first put, which undoes the whole write;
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

Open a populated store and check each case:

- With the same format, reopen mid-fight. Resume the chosen avatar's stage from the saved steps and
  continue the plan from the saved time.
- Across a deliberate wipe, check that the store drops play, keeps sign-in and keeps one notice
  after a restart. Dismiss the notice and reopen. Check that it stays dismissed.
- Across an update with new rules, resume the same avatar and history without a notice. Check that
  the open fight ends under its old rules and pays once, and the next starts under the new ones.
- Abort each change before commit, then restart. Check the original data and number before retrying.
  Kill the browser just after commit and check that the change runs only once.

## Designer's calls and assumptions

- **The port has whole operations, not tables.** IndexedDB ends a transaction at the first wait for
  anything else, so a port that hands out a transaction can't work there.

## Accepted risks

- **A power cut may lose the last saved links.** The fight is played again from the last one kept.

## Builder decides

- The names and keys of the stores, their indexes, and how a link's order is kept.
