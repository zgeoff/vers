import type { WornItems } from '@vers/rules';
import { parseBuildRecord } from '@vers/rules/contract';
import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';

interface SettledPlay {
  readonly avatarID: string;
  readonly worn: WornItems;
  readonly nowMs: number;
}

// what a proof of every entry so far leaves behind
export function seedSettledPlay(tx: Tx, settled: SettledPlay) {
  const avatarID = settled.avatarID;
  const build = { ...parseBuildRecord(undefined), worn: settled.worn };

  tx.all(
    play
      .updateTable('play_entries')
      .set({ settled_at_ms: settled.nowMs })
      .where('avatar_id', '=', avatarID),
  );

  tx.all(play.deleteFrom('play_records').where('avatar_id', '=', avatarID));

  tx.all(
    play.insertInto('play_records').values({
      avatar_id: avatarID,
      kind: 'build',
      id: 'build',
      value_json: JSON.stringify(build),
    }),
  );

  tx.all(
    play
      .updateTable('play_avatars')
      .set((avatar) => ({
        settled_entry_id: avatar.ref('tip_entry_id'),
        settled_open_entry_id: avatar.ref('open_entry_id'),
      }))
      .where('id', '=', avatarID),
  );
}
