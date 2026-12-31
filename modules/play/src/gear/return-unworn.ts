import { parseBuildRecord } from '@vers/rules/contract';
import type { Tx } from '@vers/sqlite';
import { readTipRecords } from '../delivery/read-tip-records';
import { play } from '../storage/play';

// Takes back each right of a device that leaves, but keeps those to what the avatar still wears, so
// that the next device can fight in it at once.
export function returnUnworn(tx: Tx, avatarID: string, nowMs: number) {
  const records = [...readTipRecords(tx, avatarID).values()];
  const record = records.find((stored) => stored.key.kind === 'build');
  const build = parseBuildRecord(record?.value);
  const worn = [build.weapon, build['body-armour']].filter((itemID) => itemID !== null);

  tx.all(
    play
      .updateTable('play_rights')
      .set({ returned_at_ms: nowMs })
      .where('avatar_id', '=', avatarID)
      .where('returned_at_ms', 'is', null)
      .where('item_id', 'not in', worn),
  );
}
