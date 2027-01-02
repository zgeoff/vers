import type { Migration } from '@vers/sqlite';

export const addSetTimes: Migration = {
  number: 12,
  name: 'set-times',
  up(all) {
    all('ALTER TABLE feature_rows ADD COLUMN due_at_ms INTEGER', []);

    all(
      'CREATE INDEX feature_rows_due ON feature_rows (due_at_ms) WHERE due_at_ms IS NOT NULL',
      [],
    );

    // the removals whose holds the kit has released
    all('ALTER TABLE feature_removals ADD COLUMN released INTEGER NOT NULL DEFAULT 0', []);
  },
};
