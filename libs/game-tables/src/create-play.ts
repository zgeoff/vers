import type { Engine, Migration } from '@vers/sqlite';

export function replaceRewardGeneration(all: Engine['all']) {
  all('INSERT OR REPLACE INTO play_reward_generation VALUES (1,hex(randomblob(16)))', []);
}

export const createPlay: Migration = {
  number: 3,
  name: 'play-create',
  up(all) {
    all(
      `CREATE TABLE play_versions (
      number INTEGER PRIMARY KEY, file_hash TEXT NOT NULL, source TEXT NOT NULL,
      content_version TEXT NOT NULL, content_json TEXT NOT NULL,
      lowest_app_number INTEGER NOT NULL, good_for_ms INTEGER NOT NULL) STRICT`,
      [],
    );

    all(
      'CREATE TABLE play_reward_generation(singleton INTEGER PRIMARY KEY CHECK(singleton=1),generation TEXT NOT NULL) STRICT',
      [],
    );

    replaceRewardGeneration(all);

    all(
      `CREATE TABLE play_writers (
  account_id TEXT NOT NULL,
  device_id TEXT,
  sign_in_number INTEGER NOT NULL,
  issued_number INTEGER NOT NULL,
  time_left_ms INTEGER,
  time_left_at_ms INTEGER NOT NULL,
  time_rate INTEGER NOT NULL,
  restored_to_ms INTEGER,
  unpaid_bytes INTEGER NOT NULL,
  PRIMARY KEY (account_id)) STRICT`,
      [],
    );

    all(
      `CREATE TABLE play_histories (
  id TEXT NOT NULL,
  avatar_id TEXT NOT NULL,
  started_at_ms INTEGER NOT NULL,
  end_reason TEXT,
  ended_at_ms INTEGER,
  PRIMARY KEY (id)) STRICT`,
      [],
    );

    all(
      `CREATE TABLE play_entries (
  id TEXT NOT NULL,
  avatar_id TEXT NOT NULL,
  history_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  session_id TEXT,
  entry_json TEXT,
  stated_json TEXT,
  paid_xp INTEGER,
  bytes INTEGER NOT NULL DEFAULT 0,
  landed_at_ms INTEGER NOT NULL,
  void_at_ms INTEGER,
  role TEXT NOT NULL,
  version INTEGER NOT NULL,
  PRIMARY KEY (id), UNIQUE(avatar_id,position)) STRICT`,
      [],
    );

    all(
      `CREATE TABLE play_steps (
  history_id TEXT NOT NULL,
  id TEXT NOT NULL,
  open_entry_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  bytes INTEGER NOT NULL DEFAULT 0,
  at_ms INTEGER NOT NULL,
  result TEXT NOT NULL,
  PRIMARY KEY (history_id,id), UNIQUE(history_id,position)) STRICT`,
      [],
    );

    all(
      `CREATE TABLE play_records (
  avatar_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  id TEXT NOT NULL,
  value_json TEXT NOT NULL,
  PRIMARY KEY (avatar_id,kind,id)) STRICT`,
      [],
    );

    all(
      `CREATE TABLE play_revealed_nodes (
  avatar_id TEXT NOT NULL,
  node_id TEXT NOT NULL,
  seed TEXT NOT NULL,
  contents_roll INTEGER NOT NULL,
  PRIMARY KEY (avatar_id,node_id)) STRICT`,
      [],
    );

    all(
      'CREATE UNIQUE INDEX play_names ON play_avatars(lower(name)) WHERE deleted_at_ms IS NULL',
      [],
    );

    all(
      'CREATE INDEX play_rewards ON play_entries(avatar_id,position) WHERE paid_xp IS NOT NULL',
      [],
    );
  },
};
