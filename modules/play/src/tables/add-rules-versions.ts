import type { Migration } from '@vers/sqlite';

export const addRulesVersions: Migration = {
  number: 7,
  name: 'play-rules-versions',
  up(all) {
    all('DROP TABLE play_versions', []);
    all('ALTER TABLE play_avatars ADD COLUMN hold_started_at_ms INTEGER', []);
    all('CREATE TABLE play_rules_files (hash TEXT PRIMARY KEY, source TEXT NOT NULL) STRICT', []);
    all('CREATE TABLE play_contents (version TEXT PRIMARY KEY, document TEXT NOT NULL) STRICT', []);

    all(
      `CREATE TABLE play_rules_versions (
      number INTEGER PRIMARY KEY,
      file_hash TEXT NOT NULL REFERENCES play_rules_files(hash),
      content_version TEXT NOT NULL REFERENCES play_contents(version),
      lowest_app_number INTEGER NOT NULL,
      play_format INTEGER NOT NULL,
      created_at_ms INTEGER NOT NULL,
      replaced_at_ms INTEGER) STRICT`,
      [],
    );
  },
};
