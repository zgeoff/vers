import type { Plan } from '@vers/play/contract';
import type { SavedAvatar } from '../../types';
import { isPlaying } from '../is-playing';

export type RunChoice = Partial<Pick<Plan, 'afterDefeat' | 'atBreak'>>;

// The plan that a choice makes, and the time that play goes on from.
export function pickRunChoice(
  avatar: Pick<SavedAvatar, 'play' | 'sent'>,
  choice: RunChoice,
  nowMs: number,
) {
  const play = avatar.play;
  const saved = play.plan;

  const plan: Plan = {
    afterDefeat: saved?.afterDefeat ?? 'stop',
    atBreak: saved?.atBreak ?? 'go-on',
    ...choice,
    number: Math.max(saved?.number ?? 0, avatar.sent.planNumber) + 1,
    repeats: saved?.repeats ?? null,
  };

  // a run that waited for the player has lost that time, so it goes on from now
  const goesOn = !isPlaying(play) && isPlaying({ ...play, plan });

  return {
    plan,
    playedUntilMs: goesOn ? Math.max(nowMs, play.playedUntilMs) : play.playedUntilMs,
  };
}
