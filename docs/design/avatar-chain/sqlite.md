# Open SQLite on both sides

The services and the offline game keep their data in SQLite files, and run the same SQL on them. One
library opens a file, migrates it and runs its transactions. Two small adapters put it on Bun's
SQLite or on [SQLite's own browser build](https://sqlite.org/wasm/doc/trunk/index.md). The offline
game's files make up one save, which one tab plays at a time and a player can download.

## Shape

```mermaid
flowchart LR
  P["offline page: lock, download, load"] -->|"folder"| W["game's worker, features worker"]
  W --> B["adapters/sqlite-browser"]
  S["game, features, accounts"] --> N["adapters/sqlite-bun"]
  B -->|"Engine"| O["libs/sqlite: openFile"]
  N -->|"Engine"| O
  T["tables of one file"] -->|"FileShape"| O
  O -->|"SQLiteFile"| M["the modules' code"]
```

## The packages

| Package                   | Holds                                                            | Outside package           |
| ------------------------- | ---------------------------------------------------------------- | ------------------------- |
| `libs/sqlite`             | `openFile`, `createQueries` and the types below                  | Kysely                    |
| `adapters/sqlite-bun`     | `openBunEngine`                                                  | `bun:sqlite`              |
| `adapters/sqlite-browser` | `openBrowserFiles`                                               | `@sqlite.org/sqlite-wasm` |
| `libs/game-tables`        | The migrations of `game.db`, and the row types made from them    | None                      |
| `libs/features-tables`    | The same for `features.db`                                       | None                      |
| `libs/accounts-tables`    | The same for `accounts.db`                                       | None                      |
| `libs/save-tables`        | The same for `save.db`, which only a completely offline game has | None                      |

- No other package imports the three outside packages.
- Only a start file, or an offline worker, calls an engine or `openFile`. It hands the open
  `SQLiteFile` to the module's create function, as [the services design](./services.md#contracts)
  shows.
- A table's name starts with its owner: `ledger_`, `play_`, `reports_`, `feature_`, `accounts_`. A
  tables package exports each owner's row types from an entry of their own, and only that owner may
  import the entry. [The walls](./walls.md) hold both rules.

## Contracts

### Opening and using a file

```ts
// services/game, in its start file
const opened = openFile(openBunEngine(settings.file), gameShape);
// → { kind: 'opened', file } | { kind: 'newer', version: 14, newest: 12 } | { kind: 'wrong-file' }

// modules/play. Kysely only writes the SQL here. The call itself finishes before the next line
const queries = createQueries<PlayTables>();
const unpaid = file.read(
  queries.selectFrom('play_entries').select('id').where('paid_xp', 'is', null),
);
const answer = file.run((tx) => {
  tx.all(queries.updateTable('play_entries').set({ paid_xp: 195 }).where('id', '=', entryID));
  return 'settled'; // it is on the disk when run returns
});
```

```ts
// libs/sqlite
interface SQLiteFile {
  readonly processNumber: number;
  readonly read: <Row>(query: Compilable<Row>) => ReadonlyArray<Row>; // a select alone
  // one transaction. A throw inside it undoes all of it
  readonly run: <Answer>(work: (tx: Tx) => NotAPromise<Answer>) => Answer;
  readonly close: () => void;
}

interface Tx {
  readonly all: <Row>(query: Compilable<Row>) => ReadonlyArray<Row>; // Compilable is Kysely's
}

type NotAPromise<Answer> = Answer extends PromiseLike<unknown> ? never : Answer;

type OpenedFile =
  | { readonly kind: 'newer'; readonly version: number; readonly newest: number } // a later release wrote it
  | { readonly kind: 'opened'; readonly file: SQLiteFile }
  | { readonly kind: 'wrong-file' }; // another file's ID, or tables that vers didn't make

class ReplacedError extends Error {} // a newer process has opened the file
class StorageError extends Error {} // the disk is full, or refused the write

// Adapters: sqlite-bun, which also opens ':memory:' for tests, and sqlite-browser
interface Engine {
  readonly all: (sql: string, values: ReadonlyArray<SQLValue>) => ReadonlyArray<SQLRow>; // at once
  readonly close: () => void;
}

type SQLValue = Uint8Array | number | string | null;
type SQLRow = Readonly<Record<string, SQLValue>>;
```

### The tables of one file

```ts
// libs/game-tables
export const gameShape: FileShape = {
  name: 'game.db',
  applicationID: 0x76670001,
  migrations: [createLedger, createPlay, createReports],
  onRestore: closeListingsAndMark, // marks each account as not yet told of the restore
};

// libs/sqlite
interface FileShape {
  readonly name: 'accounts.db' | 'features.db' | 'game.db' | 'save.db';
  readonly applicationID: number; // SQLite's application_id. Each file has its own, for good
  readonly migrations: ReadonlyArray<Migration>; // numbered 1, 2, 3, with no gap
  // what a restore changes in a server's file. copiedAtMs is the moment that the copy was made, and
  // lostMs is how far that is behind the loss
  readonly onRestore: ((all: Engine['all'], copiedAtMs: number, lostMs: number) => void) | null;
}

interface Migration {
  readonly number: number; // SQLite's user_version once it has run
  readonly name: string;
  readonly up: (all: Engine['all']) => void; // openFile holds the transaction
}
```

### The browser's files

```ts
// adapters/sqlite-browser, in a worker
const files = await openBrowserFiles('saves/7/game');
const opened = openFile(files.open('game.db'), gameShape);

interface BrowserFiles {
  readonly open: (name: string) => Engine;
  readonly readBytes: (name: string) => Uint8Array; // the whole file, between transactions
  readonly writeBytes: (name: string, bytes: Uint8Array) => void; // before the file is open
  readonly close: () => void;
}
```

### The offline save

A save is three files. The game's worker has `game.db` and `save.db`, and the features worker has
`features.db`. `save.db` holds one row that never changes: the save's account ID and its 32 random
bytes for loot, which [the services design](./services.md#completely-offline) uses.

```ts
// apps/offline, in the page
const started = await openOfflineSave({
  locks: navigator.locks,
  game,
  features,
  onWait: showOtherTab,
});
const answer = await started.save.load(chosenFile); // → { kind: 'loaded' }, then the page reloads

type SaveStart =
  | { readonly kind: 'opened'; readonly save: OfflineSave }
  | {
      readonly kind: 'refused';
      readonly why: 'migration-failed' | 'newer' | 'no-room' | 'no-storage' | 'unreadable';
      readonly download: (() => Promise<Blob>) | null; // null when there are no bytes to give
    };

interface OfflineSave {
  readonly current: CurrentSave;
  readonly storage: 'kept' | 'may-be-deleted'; // what the browser said when asked to keep it
  readonly download: () => Promise<
    { readonly kind: 'ready'; readonly file: Blob } | { readonly kind: 'refused' }
  >;
  readonly load: (file: Blob) => Promise<LoadAnswer>;
}

type LoadAnswer =
  | { readonly kind: 'loaded' }
  | {
      readonly kind: 'refused';
      readonly why: 'damaged' | 'migration-failed' | 'newer' | 'no-room' | 'not-a-save';
    };

// one row in IndexedDB, written with durability 'strict'
interface CurrentSave {
  readonly folder: string; // 'saves/7'. Each worker has a folder in it: 'saves/7/game'
  readonly before: string | null; // the save as it was before the last update or load
  readonly playDatabase: string; // the device's store of unsent play that goes with this save
}

// what each worker answers before it starts its game
interface SaveWorker {
  readonly inspect: (folder: string) => Promise<'new' | 'newer' | 'older' | 'ready' | 'unreadable'>;
  readonly copy: (from: string, to: string) => Promise<void>;
  readonly read: () => Promise<ReadonlyArray<SavedFile>>; // bind the copy's IDs before reading
  readonly write: (folder: string, files: ReadonlyArray<SavedFile>) => Promise<void>;
  readonly migrate: (folder: string) => Promise<void>;
}

type SavedFile = { readonly name: FileShape['name']; readonly bytes: Uint8Array };

// a downloaded save, compressed with gzip: this as one line of JSON, a line feed, then each file's bytes
interface SaveHeader {
  readonly v: 1;
  readonly files: ReadonlyArray<{
    readonly name: FileShape['name'];
    readonly length: number;
    readonly sha256: string; // hex
  }>;
}
```

## Constraints

**A transaction:**

- `run` never waits. If it did, another request's writes would join the same transaction. The type
  refuses a promise, and `run` undoes the work and throws when it gets one anyway.
- `run` throws when it is called inside another `run`, and a `tx` throws once its `run` has ended.
- `run` first reads the process number in the file, and throws `ReplacedError` when it isn't its
  own.
- Every engine turns its own error for a full or failed disk into `StorageError`. Nothing was saved,
  and the next `run` may work.
- `read` throws on anything but a select. It doesn't check the process number.

**Values:**

- An engine takes only the four types of `SQLValue`, and `tx.all` throws on any other. Bun would
  save a `Date` or `undefined` as null and say nothing.
- A whole number stays within 2^53. Save a hash as text, a time as whole milliseconds, a yes or no
  as 0 or 1 with a check, and JSON as text.
- Every table is `STRICT`, so SQLite refuses a value of the wrong type.

**What each engine sets:**

- Both use `journal_mode = wal` and `synchronous = full`, which forces each commit to the disk.
- Bun's also sets `busy_timeout = 5000`, because the program that copies the file locks it for a
  moment.
- The browser's sets `locking_mode = exclusive` before it sets the journal mode. WAL fails without
  it.
- `openFile` turns `foreign_keys` on once the migrations have run.
- The browser's adapter uses the `opfs-sahpool` storage, with `preserveOnInitFailure: true`.
  **Without that option, SQLite deletes the player's save when it fails to open it.**
- When a folder is still locked by a worker that has gone, the browser's adapter tries again for 5
  seconds, with `forceReinitIfPreviouslyFailed`.
- One folder serves one worker at a time, so the two workers never share one.
- `readBytes` runs a full checkpoint first, or it would miss the newest saves.

**Opening a file:**

- In one transaction, `openFile` checks the `application_id`, checks that `user_version` isn't past
  the newest migration, and takes the next process number. A file that it refuses is left as it was.
- It then runs each missing migration in a transaction of its own. An old process is therefore
  refused before the first table changes.
- The number lives in a table named `process`, which `openFile` makes. It is in no migration.
- A release can't open a file that a later one has migrated. To undo a release that has migrated a
  file, deploy a new release, never the old one.

**Migrations:**

- One list serves both sides. No migration asks where it runs.
- Never edit a migration that has reached `main`. When two pull requests take one number, the later
  one to merge takes the next.
- A migration imports nothing but its type from `libs/sqlite`. It uses SQL and functions written in
  its own file, so a change to today's code can't change how an old save is read.
- Use only SQL that Bun's SQLite and the browser build both have. They are different versions.
- `openFile` undoes a migration that leaves a reference to a missing row.
- A script makes the row types from the migrations, and CI fails when they are stale.
- While saves are disposable, a pull request that raises
  [`PLAY_FORMAT`](./rules-versions.md#constraints) adds the migrations that
  [wipe saved avatars](./switch.md#wiping-saved-avatars). No other code wipes a file.
- Once the owner keeps avatars, add no wipe. Apply [skipped wipes](./offline-game.md#old-saves) to a
  copy. In CI, keep a save from each release. Open each with the newest code, compare its schema
  with a new file, play a fight and sell the drop.

**One tab:**

- The page takes the Web Lock `vers-offline-save` before it starts a worker, touches the save or
  starts the device's half. It holds the lock until it closes.
- A second tab calls `onWait`, starts nothing, and waits in line for the lock. It opens the game by
  itself when the first tab closes.

**Work on a copy when loading or migrating a save.**

1. Take a folder number that was never used. Copy the current files there, or write the loaded ones.
2. Migrate each file in the new folder, and run `pragma quick_check` on it.
3. Commit `CurrentSave` with [the previous pair](./offline-game.md#recovering-the-previous-save).
4. Remove only unreferenced folders and stores.

- Follow these steps for a new save, an `older` file or a change to the stored play format.
- After a crash before step 3 commits, reopen the old save.
- Keep `playDatabase` on migration and pair `before` with its snapshot. Load uses a fresh store.
- Before staging a load, check gzip, the v1 header, exactly one of each file name, lengths, hashes
  and no trailing bytes. Return `not-a-save` for unknown formats, `newer` for newer formats or
  schemas, and `damaged` for bad data. Return `no-room` if space runs out at any step.
- For Load, [check the staged set](./offline-game.md#checking-a-download) before `openFile`.
- If upgrading a valid older save fails, return `migration-failed`. Leave the chosen file and
  current save unchanged. [Tell the player](./offline-game.md#loading-the-copy) the upgrade failed.
- Only `apps/offline` loads files. Check for idle play before switching. No service takes a file.

**Keeping the save:**

- Call `navigator.storage.persist()` on each start. Until it succeeds, warn that the browser may
  delete the save and offer Download on the first screen and in settings.
- Return a [download](./offline-game.md#a-portable-download) only after `device.sendAll` returns
  `sent` and settlement on the copy is confirmed. Otherwise show Retry and give no file.
- On a refused start, label any available bytes as recovery files for repair.
- Call `device.finishForUpdate` before an update so the old build finishes the fight.

**The three files agree:**

- Read `features.db` before `game.db`, in a download and in an update. The game may then be ahead,
  and never behind: a feature reads the reports again and sends a payment again under its old key,
  which the ledger answers as before. The other way round, a quest could say "paid" with no gold in
  the game.
- A restore of the services keeps the same rule: `game.db` never comes from an earlier moment than
  `features.db`.

**A restore of a server's file** puts the file in place, then runs its `onRestore` in one
transaction, and only then starts the service. It ends what a player may have withdrawn since the
copy was made:

| File          | `onRestore`                                                                                                                                                                          |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `game.db`     | [Empties the terms of every avatar's open hold](./ledger.md#constraints), and sets `restored_to_ms` for every account, so that [each player is told](./change-device.md#constraints) |
| `accounts.db` | [Ends every session, code and unsent email](./accounts.md#constraints)                                                                                                               |
| `features.db` | Nothing                                                                                                                                                                              |

An offline save has none, because loading a save isn't a restore.

## Tests

One suite runs on Bun, on Bun in memory, and in Chromium, Firefox and WebKit through Playwright. It
covers every constraint on a transaction, a value, opening and migrating. Then, in each browser:

| Case                                                                                 | What must hold                                                |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| The process is killed in the middle of saves, also on the server                     | Every save that was answered is there, and none is half there |
| A second tab opens, then the first closes                                            | It says that the first one plays, then opens the save         |
| A worker is ended and started again at once                                          | The new one opens the same folder                             |
| A folder can't be opened                                                             | Its files are still there afterwards                          |
| The page closes at each step of replacing a save                                     | The old save or the new one opens, never a mix                |
| A migration throws on startup                                                        | The old save is unchanged and can be downloaded               |
| Load fails to upgrade a valid older save                                             | `migration-failed`, a clear message and both originals intact |
| The storage is full, in a save and in a copy                                         | `StorageError` or `no-room`, and the save still opens         |
| A download is taken while a quest pays, then loaded in another browser               | The quest pays once                                           |
| Download after a close reaches the game, before settlement                           | The copy holds its reward once                                |
| Lose a delivery or settlement reply after commit                                     | `refused`, no file, retry gives one reward per close          |
| Load files from different saves before a wipe                                        | `damaged` before any migration                                |
| Download with a fight open, load on the next build offline                           | Progress stays, the copy is idle and the source plays on      |
| Bad header, bad hash, wrong database with a valid hash                               | No staging for the first two, no switch for any               |
| The browser refuses to keep the save                                                 | The first screen says so, and offers the download             |
| A save from a later release, a damaged one, a `features.db` under the name `game.db` | Each is refused, and the current save plays on                |

## Build steps

1. **Open a file on both sides.** Write `libs/sqlite`, the two adapters and the suite, with the
   `process` table alone. This step comes with the services, which open their files with
   `libs/sqlite`. Playwright's WebKit needs its container image in CI.
2. **Finish the [SQLite trials](../../runbooks/sqlite-trials.md) in Safari on Mac and iPhone.** Keep
   step 3 of the build order open until both trials pass. The owner authorized steps 7, 8 and 8a
   before the Safari results arrive. Stop affected work if measurements contradict the design.
3. **Migrate.** Add the tables packages, the script for row types and the check for stale ones.
4. **Keep the offline save.** Add the lock, `CurrentSave`, replacing, download and load, on a plain
   page. In step 9, use [the shared takeover](./change-device.md#build-steps) to load a copy. Check
   that reopening the original save resumes the device's play.

## Designer's calls and assumptions

- **Kysely writes the SQL and never runs it.** Its own way to run a query waits, so requests would
  mix inside one transaction. `@zgeoff/kysely-bun-sqlite` waits in the same way, so vers doesn't use
  it.
- **Each file has one package of tables, apart from the modules.** A file has one numbered list of
  migrations, and several modules keep tables in it.
- **`save.db` stands apart from `game.db`.** A table for the loot key in `game.db` would exist
  online too, where the game must never hold a root.
- **A migration never changes the only copy of an offline save.** Nobody else can repair it. A
  server's file is migrated in place, because its copies can be restored.
- **Assumes the storage holds in real Safari.** The opener, WAL, the lock between two tabs, a copy
  to a second folder and a kill during saves all passed in Playwright's Chromium 159, Firefox 159
  and WebKit 27.2 on Linux. SQLite lists Safari from 16.4. Step 2 checks it. If it fails,
  [the architecture page](./architecture.md) is wrong, and the owner decides.
- **Linux imp only.** After 20 process kills in Bun 1.5.0, all 2,000 acknowledged saves survived
  with no partial saves. Forced writes took 0.632 ms at the median, 1.888 ms at p95 and 28.647 ms at
  most. Two exceeded 20 ms. Playwright simulated the background interval.

### Fly volume

Keep one commit per save. None of the 4,000 forced writes on Fly exceeded 20 ms. If a forced write
on Fly exceeds 20 ms, owners share one commit across waiting requests behind the same `run`.

The [trials](../../runbooks/sqlite-trials.md#fly-volume) ran on 2026-12-28 UTC at `42f2059e` in
Sydney (`syd`) on one shared CPU with 256 MiB of memory and a dedicated 1 GB encrypted volume. Bun
1.5.0 ran SQLite in WAL mode with `synchronous = FULL`.

Each kill interrupted save 101 after the first of two inserts. All 20 process kills used `SIGKILL`.
All 20 subsequent Machine kills returned exit code 137. In all 40 trials, SQLite reopened the
database on the same volume, recovered all 100 acknowledged saves and kept neither row of save 101.
Every database passed `quick_check`.

Each row covers 2,000 writes from transaction start through commit. Percentiles use nearest rank.

| Kill    | Median   | p95      | Maximum   | Above 20 ms |
| ------- | -------- | -------- | --------- | ----------- |
| Process | 0.653 ms | 2.388 ms | 16.030 ms | 0           |
| Machine | 0.639 ms | 2.599 ms | 6.955 ms  | 0           |

## Accepted risks

- **A tab that the phone has put to sleep still holds the lock.** The player sees that another tab
  plays, and closes it.
- **An update needs room for a second copy of the save.** The player sees that there is no room, can
  download the save, and plays on once there is some.
- **A dead disk on a server loses about the last second,** as
  [the architecture page](./architecture.md#accepted-risks) accepts.

## Builder decides

- The names of columns and indexes, the text of errors, the name of the downloaded file, and which
  library makes the row types.

## Out of scope

- Copies of the servers' files and the restore, the offline game's updates, and how a feature stores
  its rows. Each has a design of its own.
