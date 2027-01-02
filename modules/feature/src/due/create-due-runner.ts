import type { Clock } from '@vers/caller';
import { createQueries } from '@vers/sqlite';
import type { SQLiteFile } from '@vers/sqlite';
import type { FeatureTables } from '../tables/feature.generated';
import { recordDueRow } from './record-due-row';
import type { DueHandler } from './types';

const queries = createQueries<Pick<FeatureTables, 'feature_rows'>>();
const MOST_IN_A_PASS = 100;
const RETRY_MS = 60_000;

interface DueParts {
  readonly file: SQLiteFile;
  readonly clock: Clock;

  // by the feature's name
  readonly handlers: ReadonlyMap<string, DueHandler>;

  // whether a feature can't run yet. Its rows wait
  readonly isWaiting: (feature: string) => boolean;
}

// Hands each row whose time has come to its feature. It first moves the time on, so a row that the
// feature fails on comes back later and holds up no other.
export function createDueRunner(parts: DueParts) {
  const file = parts.file;
  const handlers = parts.handlers;

  // one at a time, because a call can give a row another time while the one before it is handled
  const takeDueRow = (startMs: number) => {
    const features = [...handlers.keys()].filter((feature) => !parts.isWaiting(feature));

    const due = queries
      .selectFrom('feature_rows')
      .select(['feature', 'avatar_id', 'id'])
      .where('feature', 'in', features)
      .where('due_at_ms', '<=', startMs)
      .orderBy('due_at_ms')
      .limit(1);

    // every write is copied to the backup, and a quiet game has no due row for hours
    const [row] = file.read(due);

    if (row) {
      file.run<undefined>((tx) => {
        tx.all(
          queries
            .updateTable('feature_rows')
            .set({ due_at_ms: parts.clock.now() + RETRY_MS })
            .where('feature', '=', row.feature)
            .where('avatar_id', '=', row.avatar_id)
            .where('id', '=', row.id),
        );
      });
    }

    return row;
  };

  return async (): Promise<number> => {
    const faults: Array<unknown> = [];

    // a row that fails slowly comes back in a later pass, so the fault is told after this one
    const startMs = parts.clock.now();

    for (let taken = 0; taken < MOST_IN_A_PASS; taken++) {
      const row = takeDueRow(startMs);

      if (!row) {
        break;
      }

      const feature = row.feature;

      try {
        await handlers.get(feature)?.(row.avatar_id, row.id);

        recordDueRow(feature, 'handled');
      } catch (error) {
        recordDueRow(feature, 'failed');

        faults.push(new Error(`${feature} failed on its row ${row.id}`, { cause: error }));
      }
    }

    if (faults.length > 0) {
      throw new AggregateError(faults, 'A feature failed on a row whose time had come');
    }

    return 1000;
  };
}
