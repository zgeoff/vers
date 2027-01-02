# Tell features what an avatar did

When the game pays for a stage, it records what happened, when the avatar played and what it wore.
Quests count kills from these reports. The kit commits each report's effects once per reader, in
play order for each avatar, even when it retries a handler.

## Shape

```mermaid
flowchart LR
  S["settled stage"] -->|"one transaction"| G[("game.db: play's reports")]
  G -->|"every second"| K["the kit's copy, in features.db"]
  K --> Q["quest: onReport"]
  Q -->|"sendReport"| K
```

## Contracts

### Reading one

```ts
// modules/quests. Kills count when the report is from after the player took the quest
const goals: Readonly<Record<string, number>> = { 'five-wolves': 5, 'ten-wolves': 10 };
const onReport = (
  report: Report,
  { rows, sendReport }: ReportedAvatar<QuestRow, 'quests'>,
): undefined => {
  rows.updateAll((row, questID) => {
    if (report.stream !== 'play' || report.playedAtMs <= row.takenAtMs) return row;
    const kills = row.kills + sumFigures(report, 'fight/kills', 'wolf');
    const goal = goals[questID] ?? 0;
    if (row.kills < goal && kills >= goal) {
      sendReport([{ name: 'quests/finished', subject: questID, amount: 1 }]);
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
  readonly figures: ReadonlyArray<NamedFigure<string>>; // 1 to 200. The feature of one can be gone
  readonly worn: ReadonlyArray<Worn>; // what the stage was opened with
}

interface NamedFigure<Name extends string> {
  readonly name: Name; // from the generated `FigureName`, so a misspelt one won't compile
  readonly subject: string; // what was counted, such as the kind of enemy. '' when there is one thing
  readonly amount: number; // a whole number from 0 up
}

// what a fight counts. A play report ends with the XP that it settled, as 'play/xp'
type Figure = NamedFigure<Extract<FigureName, `fight/${string}`>>;

interface Worn {
  readonly itemID: ItemID;
  readonly class: ItemClass;
}

// libs/report. A figure that a feature may send, under its own name alone
type OwnFigure<ID extends string> = NamedFigure<Exclude<FigureName, 'play/xp'>> & {
  readonly name: `${ID}/${string}`;
};
```

A figure records one number. A quest adds kills across reports.

### Writing one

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
- Save worn IDs and classes at verified stage open. The starter weapon has no item ID, so it is left
  out. Read them from the settled open stage before the close clears it. Never query current
  holdings to interpret an old report.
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

### Delivery and retention

**Copying from the game:**

- One loop in the kit calls [`readReports`](./service-calls.md#calls-between-services) with the
  position in the row `play`, for 500 at a time. It calls again at once after a full page, and 1
  second after any other.
- One transaction saves the page and moves `play`. A page that comes twice is therefore saved once.
- On `unknown`, the kit waits 1 second, then twice as long each time, up to 1 minute.

**Committing each report once**

- The kit hands a feature up to 100 reports in one transaction, in order of position. That
  transaction saves the feature's rows, the reports that it sent and its cursor. A feature that has
  read them all looks again after 250 ms.
- When `onReport` throws, the kit undoes the transaction. It then hands over the same reports one at
  a time, each in a transaction of its own, up to the one that throws.
- The kit tries that report again after 1 second, then waits twice as long each time, up to 5
  minutes. The feature reads nothing past it, so no count is ever wrong. Other features keep
  reading.
- Between two transactions, the kit lets waiting calls run.
- A new feature starts after the last report that exists.
- A feature gets every stream but its own. [A lint rule](./walls.md#import-rules) keeps it from
  using another feature's, unless its folder is named for both.

**Keeping:**

- The kit removes a report from `feature_reports` once every feature's cursor has passed it.
- If a feature pauses `onReport`, its cursor keeps unread reports until the handler returns. Remove
  the cursor only when [the feature is removed](./features.md#remove-a-feature).
- The game removes a report that is over 30 days old, once a call to `readReports` in the same run
  has asked for what comes after it.
- Before [a restore](./sqlite.md#constraints), check that `game.db` covers every play report after
  the copy's `play` cursor through the game's last report. If pruning left a gap, stop the restore
  and choose a compatible pair of copies. Never restore `features.db` ahead of `game.db`.
- A wipe empties these tables on both sides in one release.

Reports are apart from the product events that analytics reads. In a product event, `activityID` is
the ID of the entry that opened the stage. The game client hands each event to its host through one
port, an adapter sends it to Tinybird, and a lib owns the list of events.

**Metrics:** gauge how many reports each feature is behind and the age of the oldest one. Count each
throw by feature.

## Tests

| Case                                                               | What must hold                                                              |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| 199 proof figures and a settled total of zero                      | All 199 in order, then one zero XP figure. The proof is unchanged           |
| 200 proof figures or a proof containing `play/xp`                  | Hold before payment. After repair, retry pays once. Keep the proof intact   |
| No proof figures                                                   | The report contains only the settled XP figure                              |
| The features service is killed at each save of a pass              | Each report counts once                                                     |
| A page's reply is lost, and the page comes again                   | Each report counts once                                                     |
| `onReport` throws on the third of 100 reports                      | The first two count, the third waits, and other features go on              |
| The game restarts with its clock behind after pruning              | Landing and report times stay in order. Report numbers continue             |
| A quest finishes in the same batch as five more fights             | One `quests/finished`, with the time and gear of the fight that finished it |
| A device's clock is a day ahead, then a day behind                 | Times never go back, and none is after the fight landed                     |
| A fight is stored, then the quest is taken in the same millisecond | The fight never counts                                                      |
| `features.db` is restored from an hour earlier than `game.db`      | Every quest reaches the same state as without the restore                   |
| The first report needed after a restore has been pruned            | The restore stops before replacing either file                              |
| Two test features and a joint fixture read one fight               | The joint one sees play's report before the feature's                       |
| The same examples run online and completely offline                | The reports and rows are equal                                              |

## Designer's calls and assumptions

- **The kit keeps its own copy of the reports.** One loop then asks the game, however many features
  there are, and play's reports and the features' own come in one order.
- **A cursor and the rows are saved together,** so a feature needs no code for a report that comes
  twice.
- **A report that throws stops its feature for every avatar.** Turned down: skipping the avatar,
  which needs a cursor for each avatar and feature. Nothing is lost, and the feature catches up once
  it is fixed.
- **A feature reports only from `onReport`.** A feature that needs to report something that no play
  caused must first settle the time and gear of such a report.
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
- Leaderboards. `play/xp` in each report has the total that one would rank.
