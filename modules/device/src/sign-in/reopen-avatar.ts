import type { PlayPorts, Run } from '../types';
import { buildLossNotice } from './build-loss-notice';
import { readServerAvatar } from './read-server-avatar';

export async function reopenAvatar(ports: PlayPorts, run: Run, avatarID: string) {
  const store = run.writer.store;

  const avatar = await store.readAvatar(avatarID);

  if (!avatar || avatar.sent.endedBy === null) {
    return 'saved';
  }

  const reason = avatar.sent.endedBy;
  const historyID = avatar.identity.historyID;

  const fights = await store.readUnsentFights(avatarID);

  const isGone = reason === 'taken-over' || reason === 'avatar-deleted';

  const answer = isGone
    ? ({ kind: 'not-your-device', storedIDs: [] } as const)
    : await readServerAvatar(ports, run, avatarID, fights);

  if (answer.kind === 'no-answer' || answer.kind === 'not-found') {
    return answer.kind;
  }

  if (answer.kind === 'not-your-device') {
    const storedIDs = answer.storedIDs;
    const notice = buildLossNotice(avatar, { fights, storedIDs, reason, nextHistoryID: null });

    const account = await store.readAccount(run.accountID);
    const avatars = await store.readAvatars(run.accountID);

    // a deletion leaves the player signed in here, and a takeover doesn't
    const isLast = account !== undefined && avatars.length === 1 && reason !== 'avatar-deleted';

    const removed = isLast
      ? await store.removeAccount(account, [notice])
      : await store.removeHistory(historyID, notice);

    if (removed.kind !== 'saved') {
      return removed.kind;
    }

    return isLast ? 'signed-out' : 'removed';
  }

  const base = answer.base;

  const notice = buildLossNotice(avatar, {
    fights,
    storedIDs: base.storedIDs,
    reason,
    nextHistoryID: base.identity.historyID,
  });

  const point = {
    avatarID,
    historyID,
    generation: avatar.summary.generation,
    lastLinkID: avatar.play.lastLinkID,
  };

  const saved = await store.writeBase(point, { ...base, notices: [notice] });

  return saved.kind;
}
