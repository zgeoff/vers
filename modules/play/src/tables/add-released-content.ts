import type { Migration } from '@vers/sqlite';

export const addReleasedContent: Migration = {
  number: 15,
  name: 'play-released-content',
  up(all) {
    // one row: the content that the last release carried
    all(
      `CREATE TABLE play_released_content (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      document TEXT NOT NULL) STRICT`,
      [],
    );
  },
};
