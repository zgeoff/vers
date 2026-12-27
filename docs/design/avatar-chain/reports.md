# Tell features what an avatar did

When the game pays for a stage, it records what happened, when the avatar played and what it wore.
Quests count kills from these reports. One online XP board ranks avatars from settled reports alone.
The kit commits each report's effects once per reader, in play order for each avatar, even when it
retries a handler.

## Shape

```mermaid
flowchart LR
  S["settled stage"] -->|"one transaction"| G[("game.db: play's reports")]
  G -->|"every second"| K["the kit's copy, in features.db"]
  K --> Q["quest: onReport"]
  K --> L["XP board: onReport"]
  Q -->|"sendReport"| K
```

## Contracts

### Reading one

```ts
// solo/quest. Kills count when the report is from after the player took the quest
const goals: Readonly<Record<string, number>> = { 'five-wolves': 5, 'ten-wolves': 10 };
const onReport = (
  report: Report,
  { rows, sendReport }: ReportedAvatar<QuestRow, 'quest'>,
): undefined => {
  rows.updateAll((row, questID) => {
    if (report.stream !== 'play' || report.playedAtMs <= row.takenAtMs) return row;
    const kills = row.kills + sumFigures(report, 'fight/kills', 'wolf');
    const goal = goals[questID] ?? 0;
    if (row.kills < goal && kills >= goal) {
      sendReport([{ name: 'quest/finished', subject: questID, amount: 1 }]);
    }
    return { ...row, kills };
  });
};

// libs/report
declare function sumFigures(report: Report, name: FigureName, subject: string): number;

interface Report {
  readonly stream: string; // 'play', or the folder of the feature that sent it
  readonly avatarID: AvatarID;
  readonly number: number; // 1, 2, 3… for each stream and avatar, with no gap
  readonly playedAtMs: number;
  readonly figures: ReadonlyArray<Figure>; // 1 to 200, including settled XP on play reports
  readonly worn: ReadonlyArray<Worn>; // what the stage was opened with
}

interface Figure {
  readonly name: FigureName; // 'fight/kills'. A generated list, so a misspelt one won't compile
  readonly subject: string; // what was counted, such as the kind of enemy. '' when there is one thing
  readonly amount: number; // a whole number from 0 up
}

interface Worn {
  readonly itemID: ItemID;
  readonly class: ItemClass;
  readonly lentBy: Lender | null; // always null in the examples
}

// libs/report. A figure that a feature may send, under its own name alone
type OwnFigure<ID extends string> = Figure & { readonly name: `${ID}/${string}` };
```

A figure records one number. A quest adds kills across reports. The XP board keeps the latest total.

### Writing one

```ts
// modules/play. Used in the transaction that settles the entry that closed a stage
interface ReportsTransaction {
  readonly add: (settled: {
    readonly entry: PlayedEntry;
    readonly figures: ReadonlyArray<Figure>; // 0 to 199 from the proof, already grouped
    readonly worn: ReadonlyArray<Worn>; // from the last settled state before the close
  }) => void;
}
```

A feature sends one with `sendReport`, inside `onReport`. The kit gives it the feature's folder as
its `stream` and the next `number`, and copies `avatarID`, `playedAtMs` and `worn` from the report
in hand. A feature can't state any of them.

### The tables

```sql
-- game.db. The position is the `after` of readReports
CREATE TABLE reports_play (position INTEGER PRIMARY KEY AUTOINCREMENT, avatar_id TEXT NOT NULL,
  number INTEGER NOT NULL, report TEXT NOT NULL, saved_at_ms INTEGER NOT NULL,
  UNIQUE (avatar_id, number)) STRICT;

-- features.db. Play's reports and the features' own, in one order
CREATE TABLE feature_reports (position INTEGER PRIMARY KEY AUTOINCREMENT, stream TEXT NOT NULL,
  avatar_id TEXT NOT NULL, number INTEGER NOT NULL, report TEXT NOT NULL) STRICT;
-- the last number given in each stream, because a report that everyone has read is removed
CREATE TABLE feature_numbers (stream TEXT NOT NULL, avatar_id TEXT NOT NULL,
  number INTEGER NOT NULL, PRIMARY KEY (stream, avatar_id)) STRICT;
-- how far each feature has read in feature_reports. The row 'play' says how far the kit has copied
CREATE TABLE feature_cursors (reader TEXT PRIMARY KEY, position INTEGER NOT NULL) STRICT;
```

## Constraints

**When a report is written:**

- Settling an entry that closes a stage adds one report. No other entry adds one.
- Record landing times in order per avatar, even across restarts. If the clock moves back, reuse the
  last landing time until it catches up. Clamp `deviceAtMs` between the previous play report's time
  and this entry's landing time to get `playedAtMs`. Keep the last play report's number and time
  after pruning.
- Leave [marks and drops](./drops.md) out of reports.
- A quest counts a report only when `playedAtMs` is later than the time that it was taken. A fight
  that the server had stored before then never counts, because its time is no later than when it
  landed.
- Until step 29, `worn` is empty. The starter weapon has no item ID. In step 29, save worn IDs and
  classes at verified stage open. Read them from the settled open stage before the close clears it.
  Never query current holdings to interpret an old report.
- Reserve one of the 200 places in each play report for `play/xp`. Register that name in the
  generated `FigureName` list. Allow up to 199 [stage figures](./engine.md#the-stage) after grouping
  by name and subject. The content check rejects stages that exceed this limit or supply `play/xp`.
- In the settlement transaction, copy all proof figures in order into a new array. Append one
  `play/xp` figure with the avatar's settled XP total as `amount` and its immutable economy from the
  ledger account as `subject`. Leave the proof unchanged.
- Check a proof only while its entry is still next. If it exceeds the limit or includes `play/xp`,
  [hold the entry](./proving.md#held-avatars) before paying or writing a report. Never truncate the
  figures. Record the figure fault and alert the operator. After repair, `bun holds retry` rechecks
  the entry. Keep the unpaid entry on a failed retry.

### The XP trial

- Before step 37, specify the board's feature ID, route and screen in `ladders-and-seasons.md`. Show
  the order returned by `listScores()`. In the board's
  [shared rows](./features.md#shared-rows-online), save one score per reporting avatar, keyed by ID.
  Use only `play/xp` from the `play` stream. Keep the economy and total from the highest report
  number, even after a loss or a fall to zero. Never sum the totals. A missing or duplicate XP
  figure in a play report is a fault. Throw before advancing the cursor.
- For the trial, `listScores()` returns all `{ avatarID, xp }` pairs in the calling avatar's ledger
  economy, highest XP first, then avatar ID in ascending byte order. Include every reporting ID,
  even after deletion. Neither arrival time nor current profile data affects ties or membership. A
  self-found avatar sees only its own score. Use the [two-economy fixture](./avatars.md#its-economy)
  in step 38.
- Start the board before the first test fight. Capture its input reports in the test before pruning.
  Replay them into an empty board and compare the order and scores, including a dormant avatar, a
  tie, a defeat and late play. Leave production retention unchanged.

### Delivery and retention

**Copying from the game:**

- One loop in the kit calls [`readReports`](./service-calls.md#calls-between-services) with the
  position in the row `play`, for 500 at a time. It calls again at once after a full page, and 1
  second after any other.
- One transaction saves the page and moves `play`. A page that comes twice is therefore saved once.
- On `unknown`, the kit waits 1 second, then twice as long each time, up to 1 minute.

**Committing each report once**

- The kit hands a feature up to 100 reports in one transaction, in order of position. That
  transaction saves the feature's rows, the reports that it sent and its cursor.
- When `onReport` throws, the kit undoes the transaction. It then hands over the same reports one at
  a time, each in a transaction of its own, up to the one that throws.
- The kit tries that report again after 1 second, then waits twice as long each time, up to 5
  minutes. The feature reads nothing past it, so no count is ever wrong. Other features keep
  reading.
- Between two transactions, the kit lets waiting calls run.
- A new feature starts after the last report that exists.
- A feature gets every stream but its own. [A lint rule](./walls.md#lint-rules) keeps it from using
  another feature's, unless its folder is named for both.

**Keeping:**

- The kit removes a report from `feature_reports` once every feature's cursor has passed it.
- The game removes a report that is over 30 days old, once a call to `readReports` in the same run
  has asked for what comes after it.
- Restart the board from its saved rows and cursor. Like any new feature, a fresh board starts at
  the end of the stream. Rebuilding from captured inputs belongs to the test.
- Before [a restore](./sqlite.md#constraints), check that `game.db` covers every play report after
  the copy's `play` cursor through the game's last report. If pruning left a gap, stop the restore
  and choose a compatible pair of copies. Never restore `features.db` ahead of `game.db`.
- A wipe empties these tables on both sides in one release.

**Metrics and alerts:** gauge how many reports each feature is behind and the age of the oldest one.
Count each throw by feature. Alert an agent when a feature is more than 10 minutes behind.

## Tests

| Case                                                               | What must hold                                                             |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| 199 proof figures and a settled total of zero                      | All 199 in order, then one zero XP figure. The proof is unchanged          |
| 200 proof figures or a proof containing `play/xp`                  | Hold before payment. After repair, retry pays once. Keep the proof intact  |
| No proof figures                                                   | The report contains only the settled XP figure                             |
| Reports 1, 2 and 3 have equal times and XP totals of 8, 5 and 0    | The score falls to 5, then 0. Rebuilding gives the same result             |
| The features service is killed at each save of a pass              | Each report counts once                                                    |
| A page's reply is lost, and the page comes again                   | Each report counts once                                                    |
| `onReport` throws on the third of 100 reports                      | The first two count, the third waits, and other features go on             |
| The game restarts with its clock behind after pruning              | Landing and report times stay in order. Report numbers continue            |
| A quest finishes in the same batch as five more fights             | One `quest/finished`, with the time and gear of the fight that finished it |
| A device's clock is a day ahead, then a day behind                 | Times never go back, and none is after the fight landed                    |
| A fight is stored, then the quest is taken in the same millisecond | The fight never counts                                                     |
| `features.db` is restored from an hour earlier than `game.db`      | Every quest reaches the same state as without the restore                  |
| The first report needed after a restore has been pruned            | The restore stops before replacing either file                             |
| Two test features and a joint fixture read one fight               | The joint one sees play's report before the feature's                      |
| The same solo examples run online and offline                      | The reports and rows are equal                                             |

## Build steps

1. From the first settlement in step 8, write `play/xp` in every play report. Serve `readReports`.
2. Copy and deliver reports through the kit. Use a test feature that counts kills.
3. Add feature reports with the first quest and a joint folder used only in tests.

Build the reader in step 8 alongside the first shop sale.

## Designer's calls and assumptions

- **The kit keeps its own copy of the reports.** One loop then asks the game, however many features
  there are, and play's reports and the features' own come in one order.
- **A cursor and the rows are saved together,** so a feature needs no code for a report that comes
  twice.
- **A report that throws stops its feature for every avatar.** Turned down: skipping the avatar,
  which needs a cursor for each avatar and feature. Nothing is lost, and the feature catches up once
  it is fixed.
- **A feature reports only from `onReport`.** No feature yet reports something that no play caused.
  The first feature that does must settle the time and gear of such a report.
- **Assumes that asking every second is soon enough.** A quest's count then shows about a second
  after the fight is paid.

## Accepted risks

- **A fight from just before a quest was taken can count,** when the server hadn't stored it yet.
  The fight was real.
- **A device whose clock runs behind can miss kills for a new quest.** The player sees the count
  stand still, and it moves again once the device's time passes the time that the quest was taken.

## Builder decides

- Column names beyond these, page sizes in tests, and how the loop is woken in a test.

## Out of scope

- The meaning of each fight figure belongs to [the engine](./engine.md).
- Ranking rules belong to the XP board. Defer seasons and rollovers until after the owner audit.
