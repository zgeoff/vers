import type { Migration } from '@vers/sqlite';

export const wipeAvatars: Migration = {
  number: 3,
  name: 'wipe-4',
  up(all) {
    all('DELETE FROM feature_rows', []);
    all('DELETE FROM feature_reports', []);
    all('DELETE FROM feature_numbers', []);
    all('DELETE FROM feature_cursors', []);
    all("INSERT INTO feature_cursors VALUES ('play', 0)", []);
  },
};
