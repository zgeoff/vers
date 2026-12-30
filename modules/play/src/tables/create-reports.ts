import type { Migration } from '@vers/sqlite';

export const createReports: Migration = {
  number: 4,
  name: 'reports-create',
  up(all) {
    all(
      `CREATE TABLE reports_play (position INTEGER PRIMARY KEY AUTOINCREMENT,
    avatar_id TEXT NOT NULL, number INTEGER NOT NULL, report TEXT NOT NULL,
    saved_at_ms INTEGER NOT NULL, UNIQUE (avatar_id, number)) STRICT`,
      [],
    );

    all(
      `CREATE TABLE reports_heads (avatar_id TEXT PRIMARY KEY,
    number INTEGER NOT NULL, played_at_ms INTEGER NOT NULL) STRICT`,
      [],
    );
  },
};
