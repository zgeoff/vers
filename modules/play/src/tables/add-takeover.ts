import type { Migration } from '@vers/sqlite';

export const addTakeover: Migration = {
  number: 5,
  name: 'takeover-add',
  up(all) {
    all('ALTER TABLE play_histories ADD COLUMN after_id TEXT', []);
    all('ALTER TABLE play_writers ADD COLUMN restore_answered INTEGER NOT NULL DEFAULT 0', []);
    all('CREATE INDEX play_stage_steps ON play_steps(open_entry_id,id)', []);
  },
};
