import type { Draft, PlayRows } from '../types';
import { pickRows } from './pick-rows';
import { removeAvatar } from './remove-avatar';
import { writeAccount } from './write-account';
import { writeNotices } from './write-notices';

// Drops the play of every account that an older format saved. Each account stays signed in, and the
// player gets one notice, however many wipes they missed.
export function removePlay(draft: Draft, rows: PlayRows, playFormat: number) {
  for (const row of pickRows(rows, 'avatar')) {
    removeAvatar(draft, row.id[0]);
  }

  for (const row of pickRows(rows, 'account')) {
    const account = row.value;
    const accountID = account.accountID;

    writeAccount(draft, { ...account, playingAvatarID: null, undeliveredMs: 0 });

    writeNotices(draft, [
      {
        id: `game-changed-${accountID}`,
        accountID,
        avatarID: null,
        reason: 'game-changed',
        lost: null,
      },
    ]);
  }

  draft.meta = { ...draft.meta, playFormat };
}
