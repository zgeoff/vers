import type { Plan } from '@vers/play/contract';
import type { PlayPorts, SavedAvatar, TapAnswer } from '../types';

interface RepeatEnd {
  readonly store: Pick<PlayPorts['store'], 'writePlan'>;
  readonly publishChange: PlayPorts['screens']['publishChange'];
  readonly avatar: SavedAvatar;
  readonly plan: Plan;
}

// The player leaves between two fights, when no stage is open, so there is nothing to close.
export async function stopRepeat(input: RepeatEnd): Promise<TapAnswer | { kind: 'moved' }> {
  const identity = input.avatar.identity;

  const saved = await input.store.writePlan(identity.avatarID, identity.historyID, {
    number: Math.max(input.plan.number, input.avatar.sent.planNumber) + 1,
    afterDefeat: input.plan.afterDefeat,
    repeats: null,
  });

  if (saved.kind === 'cannot-save') {
    return { kind: 'stopped', reason: 'cannot-save' };
  }

  if (saved.kind !== 'saved') {
    return { kind: 'moved' };
  }

  input.publishChange(identity.avatarID);

  return { kind: 'written' };
}
