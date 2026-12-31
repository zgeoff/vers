import type { PlayNotice, SavedAvatar, SignInWrite, UnsentFight } from '../types';
import { buildLossNotice } from './build-loss-notice';
import type { ServerAvatar } from './types';

interface Returning {
  readonly avatar: SavedAvatar;
  readonly fights: ReadonlyArray<UnsentFight>;

  // the device still has every link after the last one that the game has
  readonly canSendOn: boolean;
  readonly answer: Extract<ServerAvatar, { kind: 'not-found' | 'opened' }>;
}

interface Account {
  readonly accountID: string;
  readonly restoredToMs: number | null;

  // a sign-out from here got no answer, and the player stays
  readonly isLeaving: boolean;
}

type Changes = Pick<SignInWrite, 'bases' | 'kept' | 'notices' | 'removed'>;

export function buildSignIn(returning: ReadonlyArray<Returning>, account: Account): Changes {
  const bases: Array<Changes['bases'][number]> = [];
  const kept: Array<Changes['kept'][number]> = [];
  const removed: Array<string> = [];
  const notices: Array<PlayNotice> = [];

  if (account.restoredToMs !== null) {
    notices.push({
      // one restore reaches every account, and two of them can share this browser
      id: `${account.accountID}/${account.restoredToMs}`,
      accountID: account.accountID,
      avatarID: null,
      reason: 'restored',
      lost: null,
    });
  }

  for (const saved of returning) {
    const avatar = saved.avatar;
    const fights = saved.fights;
    const answer = saved.answer;
    const avatarID = avatar.identity.avatarID;
    const historyID = avatar.identity.historyID;

    if (answer.kind === 'not-found') {
      const loss = { fights, storedIDs: [], reason: 'avatar-deleted', nextHistoryID: null };

      removed.push(avatarID);
      notices.push(buildLossNotice(avatar, loss));
      continue;
    }

    const base = answer.base;
    const nextHistoryID = base.identity.historyID;
    const goesOn = nextHistoryID === historyID;
    const endedBy = avatar.sent.endedBy ?? (goesOn && !saved.canSendOn ? 'missing-link' : null);

    if (goesOn && endedBy === null) {
      kept.push({ avatarID, historyID, lastStoredID: base.sent.lastStoredID });
      continue;
    }

    const notice = buildLossNotice(avatar, {
      fights,
      storedIDs: base.storedIDs,
      reason: endedBy ?? (account.isLeaving ? 'signed-out' : 'taken-over'),
      nextHistoryID,
    });

    const isTold = endedBy !== null || notice.lost !== null;

    bases.push({ ...base, notices: isTold ? [notice] : [] });
  }

  return { bases, kept, removed, notices };
}
