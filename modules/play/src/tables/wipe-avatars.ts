import type { Migration } from '@vers/sqlite';
import { replaceRewardGeneration } from './create-play';

// the rules versions, their files and the content stay, because the next version is made from them
const emptied = [
  'play_histories',
  'play_entries',
  'play_steps',
  'play_records',
  'play_revealed_nodes',
  'ledger_holds',
  'ledger_items',
  'ledger_balances',
  'ledger_batches',
  'ledger_faucets',
  'reports_play',
  'reports_heads',
];

export const wipeAvatars: Migration = {
  number: 8,
  name: 'wipe-4',
  up(all) {
    for (const table of emptied) {
      all(`DELETE FROM ${table}`, []);
    }

    all(
      `UPDATE play_avatars SET xp = 0, level = 1, history_id = NULL, tip_id = NULL,
      tip_entry_id = NULL, open_entry_id = NULL, link_count = 0, settled_entry_id = NULL,
      settled_core_json = NULL, plan_json = NULL, last_link_at_ms = NULL, held_at_ms = NULL,
      hold_started_at_ms = NULL, hold_ended_at_ms = NULL, hold_json = NULL`,
      [],
    );

    all(
      'UPDATE play_writers SET unpaid_bytes = 0, restored_to_ms = NULL, restore_answered = 0',
      [],
    );

    // the reader starts again at 0, and refuses a stream whose first report isn't number 1
    all("DELETE FROM sqlite_sequence WHERE name = 'reports_play'", []);

    // a page of rewards that a device was reading starts again
    replaceRewardGeneration(all);
  },
};
