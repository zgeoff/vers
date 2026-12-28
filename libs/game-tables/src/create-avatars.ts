import type { Migration } from '@vers/sqlite';

export const createAvatars: Migration = {
  number: 2,
  name: 'play-avatars',
  up(all) {
    all(
      `CREATE TABLE play_avatars (
  id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  name TEXT NOT NULL,
  way TEXT NOT NULL,
  request_id TEXT NOT NULL,
  map_seed INTEGER NOT NULL,
  created_at_ms INTEGER NOT NULL,
  deleted_at_ms INTEGER,
  xp INTEGER NOT NULL,
  level INTEGER NOT NULL,
  history_id TEXT,
  tip_id TEXT,
  tip_entry_id TEXT,
  open_entry_id TEXT,
  link_count INTEGER NOT NULL,
  settled_entry_id TEXT,
  settled_core_json TEXT,
  plan_json TEXT,
  last_link_at_ms INTEGER,
  held_at_ms INTEGER,
  hold_ended_at_ms INTEGER,
  hold_json TEXT,
  PRIMARY KEY (id), UNIQUE(account_id, request_id)) STRICT`,
      [],
    );
  },
};
