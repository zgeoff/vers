import type { Clock } from '@vers/caller';
import type { LedgerTransaction } from '@vers/ledger';
import type { Tx } from '@vers/sqlite';
import { readDeliveryAvatar } from './create-avatar';
import { readWriter } from './open-avatar';
import { readPaidPosition } from './sign-in/read-paid-position';
import { trimHistory } from './sign-in/trim-history';
import { play } from './storage/play';
import type { Player, PlayerCalls } from './types';

type Input = Parameters<PlayerCalls['deleteAvatar']>[1];

type Answer = Awaited<ReturnType<PlayerCalls['deleteAvatar']>>;

type Ports = Clock & Pick<LedgerTransaction, 'endAvatar'> & { readonly observed: number };

export function deleteAvatar(tx: Tx, player: Player, input: Input, ports: Ports): Answer {
  if ((readWriter(tx, player)?.sign_in_number ?? 0) !== ports.observed) {
    throw new Error('UNAUTHORIZED');
  }

  const avatarID = input.avatarID;
  const avatar = readDeliveryAvatar(tx, player, avatarID);

  if (avatar.deleted_at_ms !== null) {
    return { kind: 'deleted' };
  }

  if (avatar.name !== input.name) {
    return { kind: 'name-differs' };
  }

  const nowMs = ports.now();

  removeUnpaidPlay(tx, player, avatarID, nowMs);

  if (avatar.history_id !== null) {
    tx.all(
      play
        .updateTable('play_histories')
        .set({ end_reason: 'avatar-deleted', ended_at_ms: nowMs })
        .where('id', '=', avatar.history_id),
    );
  }

  tx.all(
    play
      .updateTable('play_avatars')
      .set({ deleted_at_ms: nowMs, history_id: null })
      .where('id', '=', avatarID),
  );

  tx.all(play.deleteFrom('play_rights').where('avatar_id', '=', avatarID));
  ports.endAvatar(avatarID);

  return { kind: 'deleted' };
}

function removeUnpaidPlay(tx: Tx, player: Player, avatarID: string, nowMs: number) {
  const cut = readPaidPosition(tx, avatarID);

  const histories = tx.all(
    play.selectFrom('play_histories').select('id').where('avatar_id', '=', avatarID),
  );

  for (const history of histories) {
    trimHistory(tx, player, { avatarID, historyID: history.id, cut }, nowMs);
  }
}
