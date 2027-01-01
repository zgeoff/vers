import type { Engine } from '@vers/sqlite';
import { z } from 'zod';

const rowSchema = z
  .object({
    tip_id: z.string().nullable(),
    tip_entry_id: z.string().nullable(),
    settled_entry_id: z.string().nullable(),
    open_entry_id: z.string().nullable(),
    held_at_ms: z.int().nullable(),
    device_id: z.string().nullable(),
    history_id: z.string().nullable(),
  })
  .transform((row) => ({
    // the history that still takes play, or null after a sign-out
    historyID: row.history_id,
    lastStoredID: row.tip_id,
    tipEntryID: row.tip_entry_id,
    settledID: row.settled_entry_id,
    openEntryID: row.open_entry_id,
    isHeld: row.held_at_ms !== null,

    // the device that may write, or null after a sign-out
    deviceID: row.device_id,
  }));

// Reads an avatar from the game's own file, because no player's call answers while nobody is signed in.
export function readAvatarRow(engine: Engine, avatarID: string) {
  const [row] = engine.all(
    `SELECT a.tip_id, a.tip_entry_id, a.settled_entry_id, a.open_entry_id, a.held_at_ms, w.device_id,
       (SELECT id FROM play_histories WHERE avatar_id = a.id AND ended_at_ms IS NULL) AS history_id
       FROM play_avatars a LEFT JOIN play_writers w ON w.account_id = a.account_id WHERE a.id = ?`,
    [avatarID],
  );

  return rowSchema.parse(row);
}
