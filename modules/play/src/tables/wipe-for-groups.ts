import type { Migration } from '@vers/sqlite';
import { wipePlay } from './wipe-play';

export const wipeForGroups: Migration = {
  number: 16,
  name: 'wipe-10',
  up(all) {
    wipePlay(all);
    all('DELETE FROM play_rights', []);
    all('UPDATE play_avatars SET settled_open_entry_id = NULL', []);
  },
};
