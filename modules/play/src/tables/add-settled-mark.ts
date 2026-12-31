import type { Migration } from '@vers/sqlite';

export const addSettledMark: Migration = {
  number: 6,
  name: 'settled-mark-add',
  up(all) {
    all('ALTER TABLE play_entries ADD COLUMN settled_at_ms INTEGER', []);
    all('DROP INDEX play_rewards', []);

    all(
      'CREATE INDEX play_rewards ON play_entries(avatar_id,position) WHERE settled_at_ms IS NOT NULL',
      [],
    );
  },
};
