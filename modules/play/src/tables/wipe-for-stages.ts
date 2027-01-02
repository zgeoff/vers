import type { Migration } from '@vers/sqlite';
import { wipePlay } from './wipe-play';

export const wipeForStages: Migration = {
  number: 18,
  name: 'wipe-12',
  up(all) {
    wipePlay(all);
    all('DELETE FROM play_rights', []);
    all('UPDATE play_avatars SET settled_open_entry_id = NULL', []);
  },
};
