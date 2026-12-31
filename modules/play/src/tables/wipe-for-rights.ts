import type { Migration } from '@vers/sqlite';
import { wipePlay } from './wipe-play';

// a device keeps rights beside its play from this format on
export const wipeForRights: Migration = {
  number: 11,
  name: 'wipe-6',
  up(all) {
    wipePlay(all);
    all('DELETE FROM play_rights', []);
    all('UPDATE play_avatars SET settled_open_entry_id = NULL', []);
  },
};
