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
    ? ({ kind: 'not-found' } as const)
    : await readServerAvatar(ports, run, avatarID, fights);

  if (answer.kind === 'no-answer') {
    return 'no-answer';
  }

  if (answer.kind !== 'opened') {
    const storedIDs = answer.kind === 'not-your-device' ? answer.storedIDs : [];
    const notice = buildLossNotice(avatar, { fights, storedIDs, reason, nextHistoryID: null });

    const removed = await store.removeHistory(historyID, notice);

    return removed.kind === 'saved' ? 'removed' : removed.kind;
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
