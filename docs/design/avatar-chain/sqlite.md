# Open SQLite on both sides

The services and [a completely offline game](./offline-game.md) keep their data in SQLite files, and
run the same SQL on them. `modules/sqlite` opens a file, migrates it and runs its transactions. Two
small adapters put it on Bun's SQLite or on
[SQLite's own browser build](https://sqlite.org/wasm/doc/trunk/index.md). The desktop app's Bun
program uses Bun's, so its saves are plain files on the disk.

## Shape

```mermaid
flowchart LR
  W["local game in a browser"] --> B["adapters/sqlite-browser"]
  S["game, features, accounts, desktop"] --> N["adapters/sqlite-bun"]
  B -->|"Engine"| O["modules/sqlite: openFile"]
  N -->|"Engine"| O
  T["tables of one file"] -->|"FileShape"| O
  O -->|"SQLiteFile"| M["the modules' code"]
```

## The packages

| Package                           | Holds                                                               | Outside package           |
| --------------------------------- | ------------------------------------------------------------------- | ------------------------- |
| `modules/sqlite`                  | `openFile`, `openRestoredFile`, `createQueries` and the types below | Kysely                    |
| `adapters/sqlite-bun`             | `openBunEngine`                                                     | `bun:sqlite`              |
| `adapters/sqlite-browser`         | `openBrowserFiles`                                                  | `@sqlite.org/sqlite-wasm` |
| `adapters/file-copies-litestream` | `runServerFile`, the program `server-file`                          | Litestream                |

- No other package imports the three outside packages, or runs Litestream.
- Only a start file, a worker's or `server-file` calls an engine or `openFile`. It hands the open
  `SQLiteFile` to the module's create function, as [the services design](./services.md#contracts)
  shows.
- Each module that owns tables holds their migrations and row types. `play` puts the ledger's and
  its own together for `game.db`. A wipe works the same way: the ledger exports the SQL that empties
  its tables, and `play` runs it in its migration:

  | File          | Tables start with              | Held by                               |
  | ------------- | ------------------------------ | ------------------------------------- |
  | `game.db`     | `ledger_`, `play_`, `reports_` | `modules/ledger`, then `modules/play` |
  | `features.db` | `feature_`                     | `modules/feature`                     |
  | `accounts.db` | `accounts_`                    | `services/accounts`                   |
  | `save.db`     | `save_`                        | `modules/local-game`                  |
  | `play.db`     | `device_`                      | `adapters/device-desktop`             |

- Refer to ledger tables only in `modules/ledger`, as
  [the repository check](./walls.md#the-checks-that-vers-keeps) enforces.

## Contracts

### Opening and using a file

```ts
// services/game, in its start file
const opened = openFile(openBunEngine(settings.file), gameShape);
// → { kind: 'opened', file } | { kind: 'newer', version: 14, newest: 12 } | { kind: 'wrong-file' }

// modules/play. Kysely only writes the SQL here. The call itself finishes before the next line
const queries = createQueries<PlayTables>();
const unpaid = file.read(
  queries.selectFrom('play_entries').select('id').where('settled_at_ms', 'is', null),
);
const answer = file.run((tx) => {
  tx.all(
    queries
      .updateTable('play_entries')
      .set({ paid_xp: 195, settled_at_ms: 1_767_000_000_000 })
      .where('id', '=', entryID),
  );
  return 'settled'; // it is on the disk when run returns
});
```

```ts
// modules/sqlite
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
// modules/play
export const gameShape: FileShape = {
  name: 'game.db',
  applicationID: 0x76670001,
  migrations: [createLedger, createPlay, createReports],
  onRestore: closeListingsAndMark, // marks each account as not yet told of the restore
};

// modules/sqlite
interface FileShape {
  readonly name: 'accounts.db' | 'features.db' | 'game.db' | 'play.db' | 'save.db';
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
const files = await openBrowserFiles('saves/7/game'); // a folder of one worker
const opened = openFile(files.open('game.db'), gameShape);

interface BrowserFiles {
  readonly open: (name: string) => Engine;
  readonly readBytes: (name: string) => Uint8Array; // the whole file, between transactions
  readonly writeBytes: (name: string, bytes: Uint8Array) => void; // before the file is open
  readonly close: () => void;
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
- A migration imports nothing but its type from `modules/sqlite`. It uses SQL and functions written
  in its own file, so a change to today's code can't change how an old file is read. The exception
  is the function that empties the tables, which every wipe shares. Never change that function:
  empty a later table in the migration that calls it.
- Use only SQL that Bun's SQLite and the browser build both have. They are different versions.
- `openFile` undoes a migration that leaves a reference to a missing row.
- A script makes the row types from the migrations, and CI fails when they are stale.
- A pull request that raises [`PLAY_FORMAT`](./rules-versions.md#constraints) adds the migrations
  that [wipe saved avatars](./switch.md#wiping-saved-avatars). No other code wipes a file.

Restore `game.db` from the same time as `features.db` or later. If the game is ahead, a feature
rereads the reports and retries the payment under its original key. The ledger returns the recorded
answer. An older `game.db` could leave a quest marked paid with no gold in the game.

**Copies of a server's file:**

- `server-file start` runs each service that has a file. It runs Litestream beside the service, and
  Litestream sends each change to the service's own R2 bucket.
- A service that starts with no file first fetches the newest copy. When it can't read the bucket,
  it exits with code 1, so that an empty file never takes the place of the real one.
- `server-file restore` fetches a copy beside the live file and checks it.

[The runbook](../../runbooks/server-files.md) has each command.

**A restore of a server's file** migrates the copy, then runs its `onRestore` in one transaction. It
then stops the service, puts the copy in place and starts the service again. `onRestore` ends what a
player may have withdrawn since the copy was made:

| File          | `onRestore`                                                                                                                                                                          |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `game.db`     | [Empties the terms of every avatar's open hold](./ledger.md#constraints), and sets `restored_to_ms` for every account, so that [each player is told](./change-device.md#constraints) |
| `accounts.db` | [Ends every session, code and unsent email](./accounts.md#constraints)                                                                                                               |
| `features.db` | Nothing                                                                                                                                                                              |

When the restored `game.db` lacks the newest version, run the release again to add its rules file,
and publish its content again.

The files on a device have no `onRestore`, because loading a save isn't a restore.

## Tests

One suite runs on Bun, on Bun in memory, and in Chromium, Firefox and WebKit through Playwright. It
covers every constraint on a transaction, a value, opening and migrating. Then, in each browser:

| Case                                                             | What must hold                                                |
| ---------------------------------------------------------------- | ------------------------------------------------------------- |
| The process is killed in the middle of saves, also on the server | Every save that was answered is there, and none is half there |
| A worker is ended and started again at once                      | The new one opens the same folder                             |
| A folder can't be opened                                         | Its files are still there afterwards                          |
| A migration throws on startup                                    | The file is as it was before that migration                   |
| The storage is full                                              | `StorageError`, and the file still opens                      |

## Designer's calls and assumptions

- Kysely only writes SQL. Its executor and `@zgeoff/kysely-bun-sqlite` wait and could mix requests.
- Every file migrates in place. Each migration is one transaction, so a failed one leaves the file
  as it was.
- SQLite lists Safari from 16.4.
- Linux Playwright simulated backgrounding. Chromium 159, Firefox 159 and WebKit 27.2 passed
  opening, WAL, two-tab locking, folder copy and recovery after a kill during saves.
- On Linux, 20 process kills left all 2,000 acknowledged saves intact with no partial saves. Bun
  1.5.0 writes took 0.632 ms median, 1.888 ms p95 and 28.647 ms maximum. Two exceeded 20 ms.

### Fly volume

Keep one commit per save unless a forced write exceeds 20 ms on Fly. Then owners share one commit
across waiting requests behind the same `run`.

The [trials](../../runbooks/sqlite-trials.md#fly-volume) used 40 distinct IDs on 2026-12-28 UTC at
`42f2059e` in Sydney (`syd`). Bun 1.5.0 used WAL and FULL sync on one shared CPU, 256 MiB RAM and a
dedicated encrypted 1 GB volume. All kills interrupted save 101 after one insert. Each database
reopened on that volume with 100 acknowledged saves, neither row of save 101 and a passing
`quick_check`. Each row covers 2,000 forced writes through commit (nearest-rank percentiles).

| Kill                        | Median   | p95      | Maximum   | Above 20 ms |
| --------------------------- | -------- | -------- | --------- | ----------- |
| 20 processes (`SIGKILL`)    | 0.653 ms | 2.388 ms | 16.030 ms | 0           |
| 20 Machine kills (exit 137) | 0.639 ms | 2.599 ms | 6.955 ms  | 0           |

## Accepted risks

- A [server disk failure](./architecture.md#accepted-risks) loses about a second of writes.

## Builder decides

- The names of columns and indexes, the text of errors, and which library makes the row types.

## Out of scope

- [A completely offline save](./offline-game.md#the-save), and
  [how features store rows](./features.md#rows).
