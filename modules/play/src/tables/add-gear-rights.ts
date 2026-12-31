import type { Migration } from '@vers/sqlite';

export const addGearRights: Migration = {
  number: 9,
  name: 'play-gear-rights',
  up(all) {
    all('ALTER TABLE play_avatars ADD COLUMN settled_open_entry_id TEXT', []);

    all(
      `CREATE TABLE play_rights (
  avatar_id TEXT NOT NULL,
  right_id TEXT NOT NULL,
  history_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  hash TEXT,
  fact_json TEXT,
  returned_at_ms INTEGER,
  PRIMARY KEY (avatar_id,right_id)) STRICT`,
      [],
    );

    all('CREATE INDEX play_item_rights ON play_rights(item_id)', []);
    all('CREATE INDEX play_right_facts ON play_rights(avatar_id,hash)', []);
  },
};
