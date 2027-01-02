import type { Plan } from '@vers/play/contract';
import type { Run, StoreAnswer } from '../../types';
import { isPlaying } from '../is-playing';

interface RunChoiceWrite {
  readonly run: Run;
  readonly choice: Partial<Pick<Plan, 'afterDefeat' | 'atBreak'>>;
  readonly nowMs: number;
  readonly isCurrent: () => boolean;
  readonly publishChange: (avatarID: string) => void;
}

// what the avatar that plays does after a defeat or at a break, which its run keeps to
export async function writeRunChoice(input: RunChoiceWrite): Promise<StoreAnswer> {
  const store = input.run.writer.store;

  const account = await store.readAccount(input.run.accountID);

  if (!account || account.playingAvatarID === null) {
    return { kind: 'moved' };
  }

  const avatarID = account.playingAvatarID;

  const avatar = await store.readAvatar(avatarID);

  if (!avatar || !input.isCurrent()) {
    return { kind: 'moved' };
  }

  const play = avatar.play;
  const saved = play.plan;

  const plan: Plan = {
    afterDefeat: saved?.afterDefeat ?? 'stop',
    atBreak: saved?.atBreak ?? 'go-on',
    ...input.choice,
    number: Math.max(saved?.number ?? 0, avatar.sent.planNumber) + 1,
    repeats: saved?.repeats ?? null,
  };

  // a run that waited for the player has lost that time, so it goes on from now
  const goesOn = !isPlaying(play) && isPlaying({ ...play, plan });
  const playedUntilMs = goesOn ? Math.max(input.nowMs, play.playedUntilMs) : play.playedUntilMs;

  const answer = await store.writePlan(avatarID, avatar.identity.historyID, plan, playedUntilMs);

  if (answer.kind === 'saved' && input.isCurrent()) {
    input.publishChange(avatarID);
  }

  return answer;
}
