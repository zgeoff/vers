import type { Migration } from '@vers/sqlite';

export const wipeAvatars: Migration = {
  number: 3,
  name: 'wipe-4',
  up(all) {
    all('DELETE FROM feature_rows', []);
    all('DELETE FROM feature_reports', []);
    all('DELETE FROM feature_numbers', []);
    all('UPDATE feature_cursors SET position = 0', []);
  },
};
