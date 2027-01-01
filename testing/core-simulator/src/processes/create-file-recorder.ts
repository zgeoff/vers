import type { Engine } from '@vers/sqlite';
import { createLedgerReader } from '../observations/create-ledger-reader';
import { writeTriggers } from '../observations/write-triggers';

// Keeps what each transaction of the game changed in the game's own file. A commit and its record then
// land together or not at all, whenever the process dies.
export function createFileRecorder(engine: Engine) {
  let read: ReturnType<typeof createLedgerReader> | undefined;

  const start = () => {
    if (!read) {
      writeTriggers(engine, 'kept');

      read = createLedgerReader(engine);
    }
  };

  const [table] = engine.all("SELECT name FROM sqlite_master WHERE name = 'observed'", []);

  // a game that starts again on its file is watched from its first write
  if (table) {
    start();
  }

  return {
    start,

    // called inside the transaction, as its last write
    endCommit: () => {
      if (read) {
        engine.all("INSERT INTO observed(kind, value) VALUES ('commit', ?)", [
          JSON.stringify(read()),
        ]);
      }
    },
  };
}
