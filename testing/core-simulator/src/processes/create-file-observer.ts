import type { Engine } from '@vers/sqlite';
import { z } from 'zod';
import { ledgerChange } from '../observations/create-ledger-reader';
import type { LedgerChange } from '../observations/create-ledger-reader';

const rowSchema = z.looseObject({ rowid: z.int(), kind: z.string() });
const commitSchema = z.object({ value: z.string() });

interface Listeners {
  readonly recordWrites: (rows: ReadonlyArray<unknown>) => void;
  readonly recordLedger: (change: LedgerChange) => void;
}

// Reads the commits that another process recorded in its file since the last look, one at a time.
export function createFileObserver(engine: Pick<Engine, 'all'>, listeners: Listeners) {
  let cursor = 0;

  return () => {
    const found = engine.all('SELECT rowid,* FROM observed WHERE rowid>? ORDER BY rowid', [cursor]);
    let writes = [];

    for (const row of z.array(rowSchema).parse(found)) {
      cursor = row.rowid;

      if (row.kind === 'commit') {
        const commit = commitSchema.parse(row);
        const change: unknown = JSON.parse(commit.value);

        listeners.recordWrites(writes);
        listeners.recordLedger(ledgerChange.parse(change));

        writes = [];
      } else {
        writes.push(row);
      }
    }
  };
}
