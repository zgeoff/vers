import type { Migration } from '@vers/sqlite';

export const createRemovals: Migration = {
  number: 6,
  name: 'feature-removals',
  up(all) {
    all(
      'CREATE TABLE feature_removals (feature TEXT PRIMARY KEY, removals INTEGER NOT NULL) STRICT',
      [],
    );
  },
};
