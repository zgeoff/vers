import type { Run, TapAnswer } from '../types';
import type { BoundTap, PlayTap } from './types';

export async function submitTap(
  run: Run,
  action: PlayTap,
  enqueue: <T>(task: () => Promise<T>) => Promise<T>,
  play: (run: Run, action: BoundTap) => Promise<TapAnswer | { kind: 'idle' | 'step-differs' }>,
): Promise<TapAnswer> {
  const tap = { ...action };
  const store = run.writer.store;
  const origin = Promise.all([store.readAccount(run.accountID), store.readAvatar(tap.avatarID)]);

  const result = await enqueue(async (): Promise<TapAnswer | { kind: 'idle' | 'step-differs' }> => {
    const [account, avatar] = await origin;

    if (!account || account.playingAvatarID === null) {
      return { kind: 'refused', reason: 'no-avatar-chosen' };
    }

    if (account.playingAvatarID !== tap.avatarID) {
      return { kind: 'refused', reason: 'another-avatar-is-playing' };
    }

    return play(run, {
      ...tap,
      generation: avatar?.summary.generation,
      entryID: avatar?.play.openStage?.entryID,
      historyID: avatar?.identity.historyID,
      signInNumber: account.signInNumber,
    });
  });

  if (result.kind === 'written' && !run.signal.aborted && run.writer.current()) {
    run.notify();
  }

  if (result.kind === 'refused' || result.kind === 'stopped' || result.kind === 'written') {
    return result;
  }

  return { kind: 'refused', reason: 'needs-connection' };
}
