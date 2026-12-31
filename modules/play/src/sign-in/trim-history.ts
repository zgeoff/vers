import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';
import type { Player } from '../types';

interface Trim {
  readonly avatarID: string;
  readonly historyID: string;

  // the position of the last link that may stay
  readonly cut: number;
}

export function trimHistory(tx: Tx, player: Player, trim: Trim, nowMs: number) {
  const avatarID = trim.avatarID;

  const entries = tx.all(
    play
      .selectFrom('play_entries')
      .select(['id', 'bytes'])
      .where('avatar_id', '=', avatarID)
      .where('history_id', '=', trim.historyID)
      .where('position', '>', trim.cut)
      .where('void_at_ms', 'is', null),
  );

  const steps = tx.all(
    play
      .selectFrom('play_steps')
      .select('bytes')
      .where('history_id', '=', trim.historyID)
      .where('position', '>', trim.cut),
  );

  if (entries.length === 0 && steps.length === 0) {
    return;
  }

  const [lowest] = tx.all(
    play
      .selectFrom('play_entries')
      .select('position')
      .where('avatar_id', '=', avatarID)
      .orderBy('position')
      .limit(1),
  );

  let position = Math.min(0, lowest?.position ?? 0);

  for (const entry of entries) {
    // the avatar's next play takes the positions again, and each one is unique
    position -= 1;

    tx.all(
      play
        .updateTable('play_entries')
        .set({ void_at_ms: nowMs, entry_json: null, stated_json: null, bytes: 0, position })
        .where('id', '=', entry.id),
    );
  }

  tx.all(
    play
      .deleteFrom('play_steps')
      .where('history_id', '=', trim.historyID)
      .where('position', '>', trim.cut),
  );

  const bytes = [...entries, ...steps].reduce((sum, row) => sum + row.bytes, 0);

  tx.all(
    play
      .updateTable('play_writers')
      .set((expression) => ({ unpaid_bytes: expression('unpaid_bytes', '-', bytes) }))
      .where('account_id', '=', player.accountID),
  );

  writeTip(tx, avatarID);

  endHold(
    tx,
    avatarID,
    entries.map((entry) => entry.id),
    nowMs,
  );
}

function writeTip(tx: Tx, avatarID: string) {
  const kept = play
    .selectFrom('play_entries')
    .select(['id', 'position', 'role'])
    .where('avatar_id', '=', avatarID)
    .where('void_at_ms', 'is', null)
    .orderBy('position', 'desc')
    .limit(1);

  const [entry] = tx.all(kept);
  const [stage] = tx.all(kept.where('role', 'in', ['opens', 'closes']));
  const openEntryID = stage?.role === 'opens' ? stage.id : null;

  const [step] =
    openEntryID === null
      ? []
      : tx.all(
          play
            .selectFrom('play_steps')
            .select(['id', 'position'])
            .where('open_entry_id', '=', openEntryID)
            .orderBy('position', 'desc')
            .limit(1),
        );

  // a choice can come after the last step
  const tip = step && step.position > (entry?.position ?? 0) ? step : entry;

  tx.all(
    play
      .updateTable('play_avatars')
      .set({
        tip_id: tip?.id ?? null,
        tip_entry_id: entry?.id ?? null,
        open_entry_id: openEntryID,
        link_count: tip?.position ?? 0,
      })
      .where('id', '=', avatarID),
  );
}

function endHold(tx: Tx, avatarID: string, voidIDs: ReadonlyArray<string>, nowMs: number) {
  const [avatar] = tx.all(
    play
      .selectFrom('play_avatars')
      .select(['held_at_ms', 'hold_json'])
      .where('id', '=', avatarID)
      .where('held_at_ms', 'is not', null),
  );

  const hold: unknown = JSON.parse(avatar?.hold_json ?? 'null');

  if (
    avatar &&
    typeof hold === 'object' &&
    hold !== null &&
    'entryID' in hold &&
    voidIDs.some((id) => id === hold.entryID)
  ) {
    tx.all(
      play
        .updateTable('play_avatars')
        .set({
          held_at_ms: null,
          hold_started_at_ms: avatar.held_at_ms,
          hold_ended_at_ms: nowMs,
        })
        .where('id', '=', avatarID),
    );
  }
}
