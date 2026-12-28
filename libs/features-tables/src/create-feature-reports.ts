import type { Migration } from '@vers/sqlite';

export const createFeatureReports: Migration = {
  number: 2,
  name: 'feature-reports',
  up(all) {
    all(
      `CREATE TABLE feature_reports (
      position INTEGER PRIMARY KEY AUTOINCREMENT, stream TEXT NOT NULL,
      avatar_id TEXT NOT NULL, number INTEGER NOT NULL, report TEXT NOT NULL,
      saved_at_ms INTEGER NOT NULL, UNIQUE(stream, avatar_id, number)
    ) STRICT`,
      [],
    );

    all(
      `CREATE TABLE feature_numbers (
      stream TEXT NOT NULL, avatar_id TEXT NOT NULL, number INTEGER NOT NULL,
      PRIMARY KEY(stream, avatar_id)
    ) STRICT`,
      [],
    );

    all(
      'CREATE TABLE feature_cursors (reader TEXT PRIMARY KEY, position INTEGER NOT NULL) STRICT',
      [],
    );

    all("INSERT INTO feature_cursors VALUES ('play', 0)", []);
  },
};
