import { stringifyCanonical } from '@vers/canonical-json';
import type { Tx } from '@vers/sqlite';
import { isRecord } from '@zgeoff/std';
import { readPlan } from '../open-avatar';
import { play } from '../storage/play';

// Leaves every avatar of the file between runs, with nothing that repeats. The start of a fight
// that was open stays in the history, because the next start would otherwise open the same fight.
export function leaveIdle(tx: Tx): void {
  for (const avatar of tx.all(play.selectFrom('play_avatars').selectAll())) {
    const plan = readPlan(avatar.plan_json);

    const [tip] =
      avatar.tip_entry_id === null
        ? []
        : tx.all(
            play
              .selectFrom('play_entries')
              .select('position')
              .where('id', '=', avatar.tip_entry_id),
          );

    tx.all(
      play
        .updateTable('play_avatars')
        .set({
          tip_id: avatar.tip_entry_id,
          link_count: tip?.position ?? 0,
          open_entry_id: null,
          settled_open_entry_id: null,
          settled_core_json: endRun(avatar.settled_core_json),
          plan_json: plan && stringifyCanonical({ ...plan, repeats: null }),
        })
        .where('id', '=', avatar.id),
    );

    const bytes = tx
      .all(
        play
          .selectFrom('play_steps as s')
          .innerJoin('play_entries as e', 'e.id', 's.open_entry_id')
          .select('s.bytes')
          .where('e.avatar_id', '=', avatar.id),
      )
      .reduce((sum, step) => sum + step.bytes, 0);

    tx.all(
      play
        .updateTable('play_writers')
        .set((expression) => ({ unpaid_bytes: expression('unpaid_bytes', '-', bytes) }))
        .where('account_id', '=', avatar.account_id),
    );
  }

  tx.all(play.deleteFrom('play_steps'));
}

// every version of the rules keeps an open stage and a break under these names, and takes null for none
function endRun(core: string | null): string | null {
  const value: unknown = JSON.parse(core ?? 'null');

  return isRecord(value) ? JSON.stringify({ ...value, openStage: null, runBreak: null }) : core;
}
