import type { Engine } from '@vers/sqlite';

// released migrations run this, so a table added later is emptied beside the call
export function wipeRows(all: Engine['all']) {
  all('DELETE FROM feature_rows', []);
  all('DELETE FROM feature_reports', []);
  all('DELETE FROM feature_numbers', []);
  all('DELETE FROM feature_cursors', []);
  all("INSERT INTO feature_cursors VALUES ('play', 0)", []);
}
