import { getLogger } from '@logtape/logtape';
import type { Clock } from '@vers/caller';
import { createQueries } from '@vers/sqlite';
import type { SQLiteFile } from '@vers/sqlite';
import type { FeatureTables } from '../tables/feature.generated';
import { recordDueRow } from './record-due-row';
import type { DueHandler } from './types';

const queries = createQueries<Pick<FeatureTables, 'feature_rows'>>();
const PAGE = 100;
const RETRY_MS = 60_000;

interface DueParts {
  readonly file: SQLiteFile;
  readonly clock: Clock;

  // by the feature's name
  readonly handlers: ReadonlyMap<string, DueHandler>;
}

// Hands each row whose time has come to its feature. It first moves the time on, so a row that the
// feature fails on comes back later and holds up no other.
export function createDueRunner(parts: DueParts) {
  const file = parts.file;
  const handlers = parts.handlers;

  const takeDueRows = () => {
    const nowMs = parts.clock.now();

    const due = queries
      .selectFrom('feature_rows')
      .select(['feature', 'avatar_id', 'id'])
      .where('feature', 'in', [...handlers.keys()])
      .where('due_at_ms', '<=', nowMs)
      .orderBy('due_at_ms')
      .limit(PAGE);

    // every write is copied to the backup, and a quiet game has no due row for hours
    if (file.read(due).length === 0) {
      return [];
    }

    return file.run((tx) => {
      const rows = tx.all(due);

      for (const row of rows) {
        tx.all(
          queries
            .updateTable('feature_rows')
            .set({ due_at_ms: nowMs + RETRY_MS })
            .where('feature', '=', row.feature)
            .where('avatar_id', '=', row.avatar_id)
            .where('id', '=', row.id),
        );
      }

      return rows;
    });
  };

  return async (): Promise<number> => {
    const rows = takeDueRows();
    const faults: Array<unknown> = [];

    for (const row of rows) {
      const feature = row.feature;

      try {
        await handlers.get(feature)?.(row.avatar_id, row.id);

        recordDueRow(feature, 'handled');
      } catch (error) {
        getLogger(['vers', 'features']).error('Due row failed', { feature, row: row.id, error });
        recordDueRow(feature, 'failed');

        faults.push(error);
      }
    }

    if (faults.length > 0) {
      throw new AggregateError(faults, 'A feature failed on a row whose time had come');
    }

    return rows.length === PAGE ? 0 : 1000;
  };
}
